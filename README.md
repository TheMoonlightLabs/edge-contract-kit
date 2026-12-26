# edge-contract-kit

Zero-dependency JSON Schema & API contract validator for Node.js and Cloudflare Workers, with a live `/validate` & `/batch` Worker and interactive GitHub Pages playground.

## Features
- **Zero dependencies**: Pure ES-module JavaScript (`src/validator.mjs`).
- **Supported keywords**: `type`, `required`, `properties`, `additionalProperties`, `items`, `minItems`, `maxItems`, `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `enum`, `const`, `oneOf`, `anyOf`, `allOf`, and `format` (`email`, `uri`, `uuid`, `date-time`).
- **Cloudflare Worker (`src/worker.mjs`)**:
  - `GET /health` — liveness check
  - `POST /validate` — `{ schema, data }` -> `{ valid, errors, duration_ms }`
  - `POST /batch` — `{ schema, items }` (up to 50 items)
- **Interactive Playground**: `docs/index.html`

## Run Tests
```bash
node --test
```
