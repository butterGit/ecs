import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { app, docClient } from '../server.js';
import { ScanCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

let server;
let baseUrl;
let mockItems;

before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

beforeEach(() => {
  mockItems = [];
  docClient.send = async (command) => {
    if (command instanceof ScanCommand) return { Items: mockItems };
    if (command instanceof PutCommand) {
      mockItems.push(command.input.Item);
      return {};
    }
    throw new Error(`Unexpected command: ${command.constructor.name}`);
  };
});

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(typeof body.uptime, 'number');
  });
});

describe('GET /items', () => {
  it('returns 200 and an array', async () => {
    const res = await fetch(`${baseUrl}/items`);
    assert.equal(res.status, 200);
    const items = await res.json();
    assert.ok(Array.isArray(items));
  });
});

describe('POST /items', () => {
  it('rejects missing name with 400', async () => {
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.error, /name/);
  });

  it('rejects a blank name with 400', async () => {
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '   ' }),
    });
    assert.equal(res.status, 400);
  });

  it('creates an item with 201 and a generated uuid', async () => {
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Widget' }),
    });
    assert.equal(res.status, 201);
    const item = await res.json();
    assert.equal(item.name, 'Widget');
    assert.match(
      item.id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});

describe('item lifecycle', () => {
  it('reflects a posted item on the next list call', async () => {
    await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Gadget' }),
    });
    const res = await fetch(`${baseUrl}/items`);
    const items = await res.json();
    assert.ok(items.some((i) => i.name === 'Gadget'));
  });
});

describe('API docs', () => {
  it('serves the OpenAPI spec at /openapi.json', async () => {
    const res = await fetch(`${baseUrl}/openapi.json`);
    assert.equal(res.status, 200);
    const spec = await res.json();
    assert.match(spec.openapi, /^3\./);
  });

  it('serves Swagger UI at /api-docs', async () => {
    const res = await fetch(`${baseUrl}/api-docs`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /swagger/i);
  });
});
