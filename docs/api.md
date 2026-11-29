# API Reference

The Express server exposes a small JSON API. In the deployed Docker/ECS setup,
the same origin serves both the Angular UI and the API. Interactive docs are
available at `/api-docs` (Swagger UI), with the raw OpenAPI 3.0 spec served at
`/openapi.json`.

| Base URL | Notes |
| -------- | ----- |
| `http://localhost:3000` | Local API (`npm start`) or Docker container |
| `http://localhost:4200` | Angular dev server (proxies `/items`, `/health`) |
| `http://<public-ip>:3000` | Deployed ECS Fargate task |

## Data source

Every `/items` request accepts an optional `source` query parameter that
selects the backend:

| `?source=` | Backend | Default |
| ---------- | ------- | ------- |
| `dynamo` | Amazon DynamoDB | yes |
| `sql` | SQLite | |

Both backends use the same `{ id, name }` data model, so request and response
shapes are identical regardless of `source`. The two stores are independent —
an item added to one does not appear in the other. See
[databases.md](databases.md) for the full comparison.

## Data model

An **item** is a plain object with two fields:

```json
{
  "id": "6f0d5a9e-3f1b-4c2d-9a7e-1b2c3d4e5f6a",
  "name": "Learn CDK"
}
```

- `id` — string, generated server-side with `crypto.randomUUID()`.
- `name` — string, trimmed and required.

## Endpoints

### `GET /health`

Liveness/health check. Does **not** touch AWS, so it works everywhere.

**Response** — `200 OK`

```json
{
  "status": "ok",
  "uptime": 12.34
}
```

### `GET /items`

Lists every item from the selected data source (`?source=dynamo|sql`, default
`dynamo`). With DynamoDB this is a full `Scan`; with SQLite it is a
`SELECT id, name FROM items ORDER BY name`.

**Query parameters**

| Name | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `source` | `dynamo` \| `sql` | `dynamo` | Data source to read from |

**Response** — `200 OK`

```json
[
  { "id": "6f0d5a9e-3f1b-4c2d-9a7e-1b2c3d4e5f6a", "name": "Learn CDK" },
  { "id": "7a1e6b0f-4c2e-5d3b-a8f6-2c3d4e5f6a7b", "name": "Run Docker" }
]
```

Returns an empty array when there are no items.

### `POST /items`

Creates a new item in the selected data source (`?source=dynamo|sql`, default
`dynamo`).

**Query parameters**

| Name | Type | Default | Description |
| ---- | ---- | ------- | ----------- |
| `source` | `dynamo` \| `sql` | `dynamo` | Data source to write to |

**Request body** — `application/json`

```json
{ "name": "Learn CDK" }
```

**Response** — `201 Created`

```json
{ "id": "6f0d5a9e-3f1b-4c2d-9a7e-1b2c3d4e5f6a", "name": "Learn CDK" }
```

## Error responses

| Scenario | Status | Body |
| -------- | ------ | ---- |
| Missing or blank `name` | `400 Bad Request` | `{"error":"name is required"}` |
| DynamoDB read failure | `500 Internal Server Error` | `{"error":"failed to list items"}` |
| DynamoDB write failure | `500 Internal Server Error` | `{"error":"failed to create item"}` |
| SQLite read failure | `500 Internal Server Error` | `{"error":"failed to list items"}` |
| SQLite write failure | `500 Internal Server Error` | `{"error":"failed to create item"}` |

## Examples

```bash
# Health check
curl http://localhost:3000/health

# List items (DynamoDB)
curl http://localhost:3000/items

# List items (SQLite)
curl http://localhost:3000/items?source=sql

# Add an item (DynamoDB)
curl -X POST http://localhost:3000/items \
  -H "Content-Type: application/json" \
  -d '{"name":"Learn CDK"}'

# Add an item (SQLite)
curl -X POST http://localhost:3000/items?source=sql \
  -H "Content-Type: application/json" \
  -d '{"name":"Learn SQL"}'

# Add an item (invalid — missing name)
curl -X POST http://localhost:3000/items \
  -H "Content-Type: application/json" \
  -d '{}'
```
