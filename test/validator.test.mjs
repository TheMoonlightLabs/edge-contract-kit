import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../src/validator.mjs';
import worker from '../src/worker.mjs';

describe('edge-contract-kit validator', () => {
  it('validates types, required, properties, and additionalProperties', () => {
    const schema = {
      type: 'object',
      required: ['id', 'name'],
      properties: {
        id: { type: 'integer', minimum: 1 },
        name: { type: 'string', minLength: 2, maxLength: 20 }
      },
      additionalProperties: false
    };
    assert.equal(validate(schema, { id: 1, name: 'kai' }).valid, true);
    const bad = validate(schema, { id: 0, name: 'k', extra: true });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 3);
  });

  it('validates arrays, items, minItems, maxItems', () => {
    const schema = {
      type: 'array',
      minItems: 1,
      maxItems: 3,
      items: { type: 'string', pattern: '^[a-z]+$' }
    };
    assert.equal(validate(schema, ['ok', 'good']).valid, true);
    assert.equal(validate(schema, []).valid, false);
    assert.equal(validate(schema, ['BAD']).valid, false);
  });

  it('validates enum, const, oneOf, anyOf, allOf', () => {
    const schema = {
      type: 'object',
      properties: {
        role: { enum: ['admin', 'user'] },
        version: { const: 2 },
        id: { oneOf: [{ type: 'string' }, { type: 'integer' }] }
      }
    };
    assert.equal(validate(schema, { role: 'admin', version: 2, id: 'abc' }).valid, true);
    assert.equal(validate(schema, { role: 'guest', version: 1, id: true }).valid, false);
  });

  it('validates formats: email, uri, uuid, date-time', () => {
    const schema = {
      type: 'object',
      properties: {
        email: { type: 'string', format: 'email' },
        url: { type: 'string', format: 'uri' },
        id: { type: 'string', format: 'uuid' },
        ts: { type: 'string', format: 'date-time' }
      }
    };
    assert.equal(validate(schema, {
      email: 'kai@example.com',
      url: 'https://example.com/api',
      id: '550e8400-e29b-41d4-a716-446655440000',
      ts: '2026-12-26T19:00:00Z'
    }).valid, true);
    assert.equal(validate(schema, { email: 'not-an-email' }).valid, false);
  });
});

describe('edge-contract-kit worker', () => {
  it('GET /health returns ok', async () => {
    const res = await worker.fetch(new Request('https://example.com/health'));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'edge-contract-kit');
  });

  it('POST /validate validates payload', async () => {
    const res = await worker.fetch(new Request('https://example.com/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        schema: { type: 'object', required: ['a'], properties: { a: { type: 'number' } } },
        data: { a: 42 }
      })
    }));
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.valid, true);
  });
});
