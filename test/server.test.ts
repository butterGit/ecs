import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Server, AddressInfo } from 'node:net';
import { app, docClient, sqliteDb } from '../server.ts';
import { ScanCommand, PutCommand } from '@aws-sdk/lib-dynamodb';

let server: Server;
let baseUrl: string;
let mockItems: unknown[];

const json = async (res: Response): Promise<any> => (await res.json()) as any;

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const address = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${address.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  mockItems = [];
  docClient.send = (async (command: ScanCommand | PutCommand) => {
    if (command instanceof ScanCommand) return { Items: mockItems };
    if (command instanceof PutCommand) {
      mockItems.push(command.input.Item);
      return {};
    }
    throw new Error(
      `Unexpected command: ${(command as { constructor: { name: string } }).constructor.name}`,
    );
  }) as unknown as typeof docClient.send;
});

describe('GET /health', () => {
  it('returns 200 with status ok', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await json(res);
    assert.equal(body.status, 'ok');
    assert.equal(typeof body.uptime, 'number');
  });
});

describe('GET /items', () => {
  it('returns 200 and an array', async () => {
    const res = await fetch(`${baseUrl}/items`);
    assert.equal(res.status, 200);
    const items = await json(res);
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
    const body = await json(res);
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
    const item = await json(res);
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
    const items = await json(res);
    assert.ok(items.some((i: { name: string }) => i.name === 'Gadget'));
  });
});

describe('API docs', () => {
  it('serves the OpenAPI spec at /openapi.json', async () => {
    const res = await fetch(`${baseUrl}/openapi.json`);
    assert.equal(res.status, 200);
    const spec = await json(res);
    assert.match(spec.openapi, /^3\./);
  });

  it('serves Swagger UI at /api-docs', async () => {
    const res = await fetch(`${baseUrl}/api-docs`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /swagger/i);
  });
});

describe('GET /items — data and errors', () => {
  it('returns the items returned by DynamoDB', async () => {
    mockItems = [{ id: 'abc', name: 'Seeded' }];
    const res = await fetch(`${baseUrl}/items`);
    assert.equal(res.status, 200);
    const items = await json(res);
    assert.deepEqual(items, [{ id: 'abc', name: 'Seeded' }]);
  });

  it('returns 500 when the scan fails', async () => {
    docClient.send = (async () => {
      throw new Error('boom');
    }) as unknown as typeof docClient.send;
    const res = await fetch(`${baseUrl}/items`);
    assert.equal(res.status, 500);
    const body = await json(res);
    assert.equal(body.error, 'failed to list items');
  });
});

describe('POST /items — validation and errors', () => {
  it('trims surrounding whitespace from the name', async () => {
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '  Spaced  ' }),
    });
    assert.equal(res.status, 201);
    const item = await json(res);
    assert.equal(item.name, 'Spaced');
  });

  it('rejects a non-string name with 400', async () => {
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 42 }),
    });
    assert.equal(res.status, 400);
  });

  it('returns 500 when the put fails', async () => {
    docClient.send = (async () => {
      throw new Error('boom');
    }) as unknown as typeof docClient.send;
    const res = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Fail' }),
    });
    assert.equal(res.status, 500);
    const body = await json(res);
    assert.equal(body.error, 'failed to create item');
  });

  it('generates unique ids for successive posts', async () => {
    const a = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A' }),
    });
    const b = await fetch(`${baseUrl}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'B' }),
    });
    const itemA = await json(a);
    const itemB = await json(b);
    assert.notEqual(itemA.id, itemB.id);
  });
});

describe('GET /items?source=sql', () => {
  beforeEach(() => {
    sqliteDb.prepare('DELETE FROM items').run();
  });

  it('returns 200 and an array', async () => {
    const res = await fetch(`${baseUrl}/items?source=sql`);
    assert.equal(res.status, 200);
    const items = await json(res);
    assert.ok(Array.isArray(items));
  });

  it('returns persisted items', async () => {
    sqliteDb
      .prepare('INSERT INTO items (id, name) VALUES (?, ?)')
      .run('x', 'Seeded SQL');
    const res = await fetch(`${baseUrl}/items?source=sql`);
    const items = await json(res);
    assert.deepEqual(items, [{ id: 'x', name: 'Seeded SQL' }]);
  });
});

describe('POST /items?source=sql', () => {
  beforeEach(() => {
    sqliteDb.prepare('DELETE FROM items').run();
  });

  it('rejects missing name with 400', async () => {
    const res = await fetch(`${baseUrl}/items?source=sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    const body = await json(res);
    assert.match(body.error, /name/);
  });

  it('creates an item with 201 and a generated uuid', async () => {
    const res = await fetch(`${baseUrl}/items?source=sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'SQL Widget' }),
    });
    assert.equal(res.status, 201);
    const item = await json(res);
    assert.equal(item.name, 'SQL Widget');
    assert.match(
      item.id,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});

describe('SQL item lifecycle', () => {
  beforeEach(() => {
    sqliteDb.prepare('DELETE FROM items').run();
  });

  it('reflects a posted item on the next list call', async () => {
    await fetch(`${baseUrl}/items?source=sql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'SQL Gadget' }),
    });
    const res = await fetch(`${baseUrl}/items?source=sql`);
    const items = await json(res);
    assert.ok(items.some((i: { name: string }) => i.name === 'SQL Gadget'));
  });
});
