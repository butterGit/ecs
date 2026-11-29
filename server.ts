import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import swaggerUi from 'swagger-ui-express';

type Item = { id: string; name: string };

export const app = express();
const port = Number(process.env.PORT) || 3000;
const tableName = process.env.TABLE_NAME || 'docker-node-learning-items';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');
const openApiSpec = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'openapi.json'), 'utf8'),
);

// --- DynamoDB (default data source) ---
const endpoint = process.env.DYNAMODB_ENDPOINT;
const client = new DynamoDBClient(endpoint ? { endpoint } : {});
export const docClient = DynamoDBDocumentClient.from(client);

// --- SQLite (alternative data source, for comparing SQL vs NoSQL) ---
const sqlitePath = process.env.SQLITE_PATH || './data/items.db';
if (sqlitePath !== ':memory:') {
  mkdirSync(path.dirname(sqlitePath), { recursive: true });
}
export const sqliteDb = new DatabaseSync(sqlitePath);
sqliteDb.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  )
`);

app.use(express.json());

app.get('/openapi.json', (_req, res) => res.json(openApiSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.get('/items', async (req, res) => {
  if (req.query.source === 'sql') {
    try {
      const rows = sqliteDb
        .prepare('SELECT id, name FROM items ORDER BY name')
        .all() as Item[];
      res.json(rows.map(({ id, name }) => ({ id, name })));
    } catch (err) {
      console.error('Failed to list items (sqlite):', err);
      res.status(500).json({ error: 'failed to list items' });
    }
    return;
  }

  try {
    const result = await docClient.send(new ScanCommand({ TableName: tableName }));
    res.json(result.Items || []);
  } catch (err) {
    console.error('Failed to list items:', err);
    res.status(500).json({ error: 'failed to list items' });
  }
});

app.post('/items', async (req, res) => {
  const name = req.body?.name;
  if (typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: 'name is required' });
  }

  const item: Item = { id: randomUUID(), name: name.trim() };

  if (req.query.source === 'sql') {
    try {
      sqliteDb
        .prepare('INSERT INTO items (id, name) VALUES (?, ?)')
        .run(item.id, item.name);
      res.status(201).json(item);
    } catch (err) {
      console.error('Failed to create item (sqlite):', err);
      res.status(500).json({ error: 'failed to create item' });
    }
    return;
  }

  try {
    await docClient.send(new PutCommand({ TableName: tableName, Item: item }));
    res.status(201).json(item);
  } catch (err) {
    console.error('Failed to create item:', err);
    res.status(500).json({ error: 'failed to create item' });
  }
});

app.use(express.static(publicDir));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}
