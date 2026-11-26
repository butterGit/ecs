import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  ScanCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import swaggerUi from 'swagger-ui-express';

export const app = express();
const port = Number(process.env.PORT) || 3000;
const tableName = process.env.TABLE_NAME || 'docker-node-learning-items';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, 'public');
const openApiSpec = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'openapi.json'), 'utf8'),
);

const endpoint = process.env.DYNAMODB_ENDPOINT;
const client = new DynamoDBClient(endpoint ? { endpoint } : {});
export const docClient = DynamoDBDocumentClient.from(client);

app.use(express.json());

app.get('/openapi.json', (_req, res) => res.json(openApiSpec));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() });
});

app.get('/items', async (_req, res) => {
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

  const item = { id: randomUUID(), name: name.trim() };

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
