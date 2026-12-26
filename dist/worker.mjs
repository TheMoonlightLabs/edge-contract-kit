export const SUPPORTED_KEYWORDS = Object.freeze([
  "type",
  "required",
  "properties",
  "additionalProperties",
  "items",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "pattern",
  "enum",
  "const",
  "oneOf",
  "anyOf",
  "allOf",
  "format"
]);

export const SUPPORTED_FORMATS = Object.freeze([
  "email",
  "uri",
  "uuid",
  "date-time"
]);

export class SchemaError extends TypeError {
  constructor(message) {
    super(message);
    this.name = "SchemaError";
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/;
const EMAIL_LOCAL_REGEX = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const DOMAIN_TLD_REGEX = /^(?:[A-Za-z]{2,}|xn--[A-Za-z0-9]{2,})$/;
const URI_SCHEME_REGEX = /^[A-Za-z][A-Za-z0-9+.-]*:/;

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year, month) {
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeapYear(year) ? 29 : 28;
    default:
      return 0;
  }
}

function isValidEmail(value) {
  if (typeof value !== "string" || value.length < 3 || value.length > 254) {
    return false;
  }
  const atIndex = value.indexOf("@");
  if (atIndex <= 0 || atIndex !== value.lastIndexOf("@")) {
    return false;
  }
  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);
  if (local.length > 64 || domain.length < 3 || domain.length > 253) {
    return false;
  }
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) {
    return false;
  }
  if (!EMAIL_LOCAL_REGEX.test(local)) {
    return false;
  }
  if (domain.startsWith(".") || domain.endsWith(".") || domain.includes("..")) {
    return false;
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    return false;
  }
  for (const label of labels) {
    if (!DOMAIN_LABEL_REGEX.test(label)) {
      return false;
    }
  }
  return DOMAIN_TLD_REGEX.test(labels[labels.length - 1]);
}

function isValidUri(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return false;
  }
  if (/\s/.test(value) || !URI_SCHEME_REGEX.test(value)) {
    return false;
  }
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function isValidUuid(value) {
  return typeof value === "string" && UUID_REGEX.test(value);
}

function isValidDateTime(value) {
  if (typeof value !== "string") {
    return false;
  }
  const match = DATE_TIME_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (month < 1 || month > 12) {
    return false;
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return false;
  }
  if (hour > 23 || minute > 59 || second > 60) {
    return false;
  }
  if (match[8] !== undefined) {
    const tzHour = Number(match[9]);
    const tzMinute = Number(match[10]);
    if (tzHour > 23 || tzMinute > 59) {
      return false;
    }
  }
  return true;
}

const FORMAT_VALIDATORS = Object.freeze({
  email: isValidEmail,
  uri: isValidUri,
  uuid: isValidUuid,
  "date-time": isValidDateTime
});

function getJsonType(value) {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? "number" : "invalid-number";
  }
  return typeof value;
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function matchesType(value, expectedType) {
  if (expectedType === "integer") {
    return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
  }
  if (expectedType === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  return getJsonType(value) === expectedType;
}

function deepEqual(a, b) {
  if (a === b) {
    return true;
  }
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
    return false;
  }
  const isArrA = Array.isArray(a);
  const isArrB = Array.isArray(b);
  if (isArrA !== isArrB) {
    return false;
  }
  if (isArrA) {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqual(a[i], b[i])) {
        return false;
      }
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) {
    return false;
  }
  for (const key of keysA) {
    if (!Object.hasOwn(b, key) || !deepEqual(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function escapePointerSegment(segment) {
  return String(segment).replace(/~/g, "~0").replace(/\//g, "~1");
}

function joinPath(basePath, segment) {
  const escaped = escapePointerSegment(segment);
  return basePath === "/" ? `/${escaped}` : `${basePath}/${escaped}`;
}

function assertValidSchemaNode(schema) {
  if (typeof schema === "boolean") {
    return;
  }
  if (!isPlainObject(schema)) {
    throw new SchemaError("Schema must be a plain object or boolean");
  }
}

function validateNode(schema, data, path, errors, depth, maxDepth) {
  if (depth > maxDepth) {
    errors.push({
      path,
      keyword: "maxDepth",
      message: `Maximum validation depth (${maxDepth}) exceeded`
    });
    return;
  }

  assertValidSchemaNode(schema);

  if (schema === true) {
    return;
  }
  if (schema === false) {
    errors.push({
      path,
      keyword: "false",
      message: "Schema rejects all values"
    });
    return;
  }

  if (Object.hasOwn(schema, "type")) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (allowed.length === 0 || allowed.some((t) => typeof t !== "string")) {
      throw new SchemaError("Keyword 'type' must be a string or non-empty array of strings");
    }
    const matched = allowed.some((expected) => matchesType(data, expected));
    if (!matched) {
      errors.push({
        path,
        keyword: "type",
        message: `Expected type ${allowed.join(" | ")}, got ${getJsonType(data)}`
      });
    }
  }

  if (Object.hasOwn(schema, "const")) {
    if (!deepEqual(data, schema.const)) {
      errors.push({
        path,
        keyword: "const",
        message: `Value must equal ${JSON.stringify(schema.const)}`
      });
    }
  }

  if (Object.hasOwn(schema, "enum")) {
    if (!Array.isArray(schema.enum)) {
      throw new SchemaError("Keyword 'enum' must be an array");
    }
    const matched = schema.enum.some((candidate) => deepEqual(data, candidate));
    if (!matched) {
      errors.push({
        path,
        keyword: "enum",
        message: `Value must be one of: ${schema.enum.map((v) => JSON.stringify(v)).join(", ")}`
      });
    }
  }

  if (typeof data === "number" && Number.isFinite(data)) {
    if (Object.hasOwn(schema, "minimum")) {
      if (typeof schema.minimum !== "number" || !Number.isFinite(schema.minimum)) {
        throw new SchemaError("Keyword 'minimum' must be a finite number");
      }
      if (data < schema.minimum) {
        errors.push({
          path,
          keyword: "minimum",
          message: `Value ${data} is less than minimum ${schema.minimum}`
        });
      }
    }

    if (Object.hasOwn(schema, "maximum")) {
      if (typeof schema.maximum !== "number" || !Number.isFinite(schema.maximum)) {
        throw new SchemaError("Keyword 'maximum' must be a finite number");
      }
      if (data > schema.maximum) {
        errors.push({
          path,
          keyword: "maximum",
          message: `Value ${data} is greater than maximum ${schema.maximum}`
        });
      }
    }
  }

  if (typeof data === "string") {
    const codePointLength = [...data].length;

    if (Object.hasOwn(schema, "minLength")) {
      if (!Number.isInteger(schema.minLength) || schema.minLength < 0) {
        throw new SchemaError("Keyword 'minLength' must be a non-negative integer");
      }
      if (codePointLength < schema.minLength) {
        errors.push({
          path,
          keyword: "minLength",
          message: `String length ${codePointLength} is less than minLength ${schema.minLength}`
        });
      }
    }

    if (Object.hasOwn(schema, "maxLength")) {
      if (!Number.isInteger(schema.maxLength) || schema.maxLength < 0) {
        throw new SchemaError("Keyword 'maxLength' must be a non-negative integer");
      }
      if (codePointLength > schema.maxLength) {
        errors.push({
          path,
          keyword: "maxLength",
          message: `String length ${codePointLength} is greater than maxLength ${schema.maxLength}`
        });
      }
    }

    if (Object.hasOwn(schema, "pattern")) {
      let regex;
      if (schema.pattern instanceof RegExp) {
        regex = schema.pattern;
      } else if (typeof schema.pattern === "string") {
        try {
          regex = new RegExp(schema.pattern);
        } catch (err) {
          throw new SchemaError(`Invalid pattern regex: ${err.message}`);
        }
      } else {
        throw new SchemaError("Keyword 'pattern' must be a regex string or RegExp");
      }
      if (!regex.test(data)) {
        errors.push({
          path,
          keyword: "pattern",
          message: `String does not match pattern ${String(schema.pattern)}`
        });
      }
    }

    if (Object.hasOwn(schema, "format")) {
      if (typeof schema.format !== "string") {
        throw new SchemaError("Keyword 'format' must be a string");
      }
      const validator = Object.hasOwn(FORMAT_VALIDATORS, schema.format)
        ? FORMAT_VALIDATORS[schema.format]
        : null;
      if (validator && !validator(data)) {
        errors.push({
          path,
          keyword: "format",
          message: `String does not match format "${schema.format}"`
        });
      }
    }
  }

  if (Array.isArray(data)) {
    if (Object.hasOwn(schema, "minItems")) {
      if (!Number.isInteger(schema.minItems) || schema.minItems < 0) {
        throw new SchemaError("Keyword 'minItems' must be a non-negative integer");
      }
      if (data.length < schema.minItems) {
        errors.push({
          path,
          keyword: "minItems",
          message: `Array length ${data.length} is less than minItems ${schema.minItems}`
        });
      }
    }

    if (Object.hasOwn(schema, "maxItems")) {
      if (!Number.isInteger(schema.maxItems) || schema.maxItems < 0) {
        throw new SchemaError("Keyword 'maxItems' must be a non-negative integer");
      }
      if (data.length > schema.maxItems) {
        errors.push({
          path,
          keyword: "maxItems",
          message: `Array length ${data.length} is greater than maxItems ${schema.maxItems}`
        });
      }
    }

    if (Object.hasOwn(schema, "items")) {
      if (Array.isArray(schema.items)) {
        const limit = Math.min(data.length, schema.items.length);
        for (let i = 0; i < limit; i += 1) {
          validateNode(schema.items[i], data[i], joinPath(path, i), errors, depth + 1, maxDepth);
        }
      } else {
        for (let i = 0; i < data.length; i += 1) {
          validateNode(schema.items, data[i], joinPath(path, i), errors, depth + 1, maxDepth);
        }
      }
    }
  }

  if (isPlainObject(data)) {
    if (Object.hasOwn(schema, "required")) {
      if (!Array.isArray(schema.required) || schema.required.some((k) => typeof k !== "string")) {
        throw new SchemaError("Keyword 'required' must be an array of strings");
      }
      for (const key of schema.required) {
        if (!Object.hasOwn(data, key)) {
          errors.push({
            path: joinPath(path, key),
            keyword: "required",
            message: `Missing required property "${key}"`
          });
        }
      }
    }

    let declaredProps = null;
    if (Object.hasOwn(schema, "properties")) {
      if (!isPlainObject(schema.properties)) {
        throw new SchemaError("Keyword 'properties' must be a plain object");
      }
      declaredProps = schema.properties;
      for (const key of Object.keys(declaredProps)) {
        if (Object.hasOwn(data, key)) {
          validateNode(
            declaredProps[key],
            data[key],
            joinPath(path, key),
            errors,
            depth + 1,
            maxDepth
          );
        }
      }
    }

    if (Object.hasOwn(schema, "additionalProperties") && schema.additionalProperties !== true) {
      if (
        typeof schema.additionalProperties !== "boolean" &&
        !isPlainObject(schema.additionalProperties)
      ) {
        throw new SchemaError("Keyword 'additionalProperties' must be a boolean or schema object");
      }
      for (const key of Object.keys(data)) {
        if (declaredProps && Object.hasOwn(declaredProps, key)) {
          continue;
        }
        if (schema.additionalProperties === false) {
          errors.push({
            path: joinPath(path, key),
            keyword: "additionalProperties",
            message: `Additional property "${key}" is not allowed`
          });
        } else {
          validateNode(
            schema.additionalProperties,
            data[key],
            joinPath(path, key),
            errors,
            depth + 1,
            maxDepth
          );
        }
      }
    }
  }

  if (Object.hasOwn(schema, "allOf")) {
    if (!Array.isArray(schema.allOf)) {
      throw new SchemaError("Keyword 'allOf' must be an array of schemas");
    }
    for (const subschema of schema.allOf) {
      validateNode(subschema, data, path, errors, depth + 1, maxDepth);
    }
  }

  if (Object.hasOwn(schema, "anyOf")) {
    if (!Array.isArray(schema.anyOf)) {
      throw new SchemaError("Keyword 'anyOf' must be an array of schemas");
    }
    let matches = 0;
    for (const subschema of schema.anyOf) {
      const branchErrors = [];
      validateNode(subschema, data, path, branchErrors, depth + 1, maxDepth);
      if (branchErrors.length === 0) {
        matches += 1;
      }
    }
    if (matches === 0) {
      errors.push({
        path,
        keyword: "anyOf",
        message: "Value must match at least one schema in anyOf"
      });
    }
  }

  if (Object.hasOwn(schema, "oneOf")) {
    if (!Array.isArray(schema.oneOf)) {
      throw new SchemaError("Keyword 'oneOf' must be an array of schemas");
    }
    let matches = 0;
    for (const subschema of schema.oneOf) {
      const branchErrors = [];
      validateNode(subschema, data, path, branchErrors, depth + 1, maxDepth);
      if (branchErrors.length === 0) {
        matches += 1;
      }
    }
    if (matches !== 1) {
      errors.push({
        path,
        keyword: "oneOf",
        message:
          matches === 0
            ? "Value must match exactly one schema in oneOf (matched 0)"
            : `Value must match exactly one schema in oneOf (matched ${matches})`
      });
    }
  }
}

/**
 * Validate `data` against a JSON Schema.
 * @param {object|boolean} schema
 * @param {unknown} data
 * @param {{ maxDepth?: number }} [options]
 * @returns {{ valid: boolean, errors: Array<{ path: string, keyword: string, message: string }> }}
 */
export function validate(schema, data, options = {}) {
  const maxDepth = Number.isInteger(options.maxDepth) && options.maxDepth > 0 ? options.maxDepth : 64;
  const errors = [];
  validateNode(schema, data, "/", errors, 0, maxDepth);
  return {
    valid: errors.length === 0,
    errors
  };
}

/**
 * Create a reusable validator function bound to a schema.
 * @param {object|boolean} schema
 * @param {{ maxDepth?: number }} [options]
 */
export function compile(schema, options = {}) {
  assertValidSchemaNode(schema);
  return (data) => validate(schema, data, options);
}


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

function isWorkerPlainObject(value) {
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

  if (!isWorkerPlainObject(parsed)) {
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
