import { SchemaError, compile, validate } from "./validator.mjs";

export const MAX_BODY_BYTES = 65536; // 64 KiB
export const MAX_BATCH_ITEMS = 50;

export const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400"
});

class PayloadTooLargeError extends Error {
  constructor() {
    super(`Request body exceeds ${MAX_BODY_BYTES} byte limit`);
    this.name = "PayloadTooLargeError";
  }
}

class BadRequestError extends Error {
  constructor(message) {
    super(message);
    this.name = "BadRequestError";
  }
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readJsonBodyWithLimit(request, maxBytes = MAX_BODY_BYTES) {
  const contentLengthHeader = request.headers.get("Content-Length");
  if (contentLengthHeader !== null) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new PayloadTooLargeError();
    }
  }

  if (!request.body) {
    throw new BadRequestError("Request body is required");
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (value && value.byteLength > 0) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel();
          throw new PayloadTooLargeError();
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    throw new BadRequestError("Request body must not be empty");
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(merged);
  } catch {
    throw new BadRequestError("Request body must be valid UTF-8");
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BadRequestError("Malformed JSON in request body");
  }

  if (!isPlainObject(parsed)) {
    throw new BadRequestError("Request body must be a JSON object");
  }

  return parsed;
}

export default {
  async fetch(request) {
    const method = request.method.toUpperCase();

    if (method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { ...CORS_HEADERS }
      });
    }

    let pathname;
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      return jsonResponse({ error: "Invalid request URL" }, 400);
    }

    if (pathname === "/health") {
      if (method !== "GET") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "GET, OPTIONS" });
      }
      return jsonResponse({ status: "ok", service: "edge-contract-kit" }, 200);
    }

    if (pathname === "/validate") {
      if (method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "POST, OPTIONS" });
      }

      try {
        const body = await readJsonBodyWithLimit(request);
        if (!Object.hasOwn(body, "schema")) {
          throw new BadRequestError("Missing required field 'schema'");
        }
        if (!Object.hasOwn(body, "data")) {
          throw new BadRequestError("Missing required field 'data'");
        }
        const result = validate(body.schema, body.data);
        return jsonResponse(result, 200);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          return jsonResponse({ error: err.message }, 413);
        }
        if (err instanceof BadRequestError || err instanceof SchemaError) {
          return jsonResponse({ error: err.message }, 400);
        }
        return jsonResponse({ error: "Internal server error" }, 500);
      }
    }

    if (pathname === "/batch") {
      if (method !== "POST") {
        return jsonResponse({ error: "Method not allowed" }, 405, { Allow: "POST, OPTIONS" });
      }

      try {
        const body = await readJsonBodyWithLimit(request);
        if (!Object.hasOwn(body, "schema")) {
          throw new BadRequestError("Missing required field 'schema'");
        }
        if (!Object.hasOwn(body, "items")) {
          throw new BadRequestError("Missing required field 'items'");
        }
        if (!Array.isArray(body.items)) {
          throw new BadRequestError("Field 'items' must be an array");
        }
        if (body.items.length > MAX_BATCH_ITEMS) {
          throw new BadRequestError(
            `Batch size ${body.items.length} exceeds maximum limit of ${MAX_BATCH_ITEMS}`
          );
        }

        const run = compile(body.schema);
        const results = new Array(body.items.length);
        let passed = 0;

        for (let i = 0; i < body.items.length; i += 1) {
          const outcome = run(body.items[i]);
          if (outcome.valid) {
            passed += 1;
          }
          results[i] = {
            index: i,
            valid: outcome.valid,
            errors: outcome.errors
          };
        }

        const failed = results.length - passed;
        return jsonResponse(
          {
            valid: failed === 0,
            total: results.length,
            passed,
            failed,
            results
          },
          200
        );
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          return jsonResponse({ error: err.message }, 413);
        }
        if (err instanceof BadRequestError || err instanceof SchemaError) {
          return jsonResponse({ error: err.message }, 400);
        }
        return jsonResponse({ error: "Internal server error" }, 500);
      }
    }

    return jsonResponse({ error: "Not found" }, 404);
  }
};
