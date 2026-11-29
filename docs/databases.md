# Databases: DynamoDB and SQLite

This app stores its **items** in two different databases at once, so you can
compare a NoSQL datastore and a relational SQL engine against the same data
model and the same API. Both backends live behind the single `/items` endpoint
and are selected with a `source` query parameter.

| `?source=` | Database | Driver |
| ---------- | -------- | ------ |
| `dynamo` (default) | Amazon DynamoDB | `@aws-sdk/lib-dynamodb` (document client) |
| `sql` | SQLite (file or in-memory) | Node.js built-in `node:sqlite` |

The Angular UI has a **DynamoDB / SQLite** toggle that sets this parameter on
every request, so you can flip backends in the browser and watch the same list
come from either store.

## Data model (identical in both)

```json
{ "id": "6f0d5a9e-3f1b-4c2d-9a7e-1b2c3d4e5f6a", "name": "Learn CDK" }
```

- `id` — string, a server-generated UUID (`crypto.randomUUID()`).
- `name` — string, trimmed, required.

Keeping the shape identical makes the comparison about **storage and query
mechanics**, not schema differences.

## DynamoDB (`source=dynamo`)

- **Table**: `docker-node-learning-items` (configurable via `TABLE_NAME`).
- **Key schema**: partition key `id` (string). No sort key.
- **Billing**: `PAY_PER_REQUEST` (on-demand) — no capacity to provision, free
  at light traffic.
- **Access pattern**: `ScanCommand` for list (reads the whole table),
  `PutCommand` for create. The document client maps to plain JS objects.

### Running DynamoDB locally

Docker Compose starts `amazon/dynamodb-local` (in-memory) and a one-shot
`dynamodb-init` container that creates the table via the AWS CLI. The app
points at it through `DYNAMODB_ENDPOINT=http://dynamodb-local:8000`.

```bash
docker compose up --build
# /items?source=dynamo now works with no AWS account
```

Without Compose, `GET/POST /items?source=dynamo` needs real AWS credentials
and a deployed table (see [aws-deployment.md](aws-deployment.md)). `GET /health`
never touches DynamoDB.

## SQLite (`source=sql`)

- **Engine**: Node.js built-in `node:sqlite` (`DatabaseSync`). No npm
  dependency, no native compilation — it ships with Node 24.
- **Schema**: one table, declared on startup:

  ```sql
  CREATE TABLE IF NOT EXISTS items (
    id   TEXT PRIMARY KEY,
    name TEXT NOT NULL
  )
  ```

- **Access pattern**: `SELECT id, name FROM items ORDER BY name` for list,
  parameterised `INSERT INTO items (id, name) VALUES (?, ?)` for create.
  Reads are synchronous, which fits Express's request model directly.

> `node:sqlite` is currently an **experimental** Node feature. Node prints a
> one-line `ExperimentalWarning` to stderr at startup. It is stable enough for
> learning; for production SQL you would reach for a managed database.

### Configuration

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `SQLITE_PATH` | `./data/items.db` | Path to the SQLite database file. Use `:memory:` for an ephemeral in-memory database. |

### Persistence

| Environment | Behaviour |
| ----------- | --------- |
| `npm start` (local) | File at `./data/items.db`, persists across restarts. |
| `docker compose up` | File at `/app/data/items.db`, bind-mounted to `./data` on the host — survives `compose down`. |
| `docker run` (no volume) | File inside the container — **ephemeral**, lost when the container is removed. |
| AWS ECS Fargate | File on the task's ephemeral storage — **lost on every redeploy**. This is itself a teaching point: container storage is not durable. For durable SQL in AWS you would attach EFS (adds cost/complexity) or use a managed DB. |

## How to switch backends

In the UI, click **DynamoDB** or **SQLite** at the top of the page. The list
reloads from the chosen store.

With the API directly:

```bash
# DynamoDB (default)
curl http://localhost:3000/items
curl -X POST http://localhost:3000/items \
  -H "Content-Type: application/json" -d '{"name":"Learn CDK"}'

# SQLite
curl http://localhost:3000/items?source=sql
curl -X POST http://localhost:3000/items?source=sql \
  -H "Content-Type: application/json" -d '{"name":"Learn SQL"}'
```

The two stores are **independent** — adding an item in one does not appear in
the other. That is intentional: each backend has its own data, so you can see
how the same operations look against each engine.

## What you can learn by comparing them

| Concept | DynamoDB (`source=dynamo`) | SQLite (`source=sql`) |
| ------- | -------------------------- | --------------------- |
| Data model | Key-value / document (one table, partition key) | Relational (table with columns, primary key) |
| Query language | SDK calls (`Scan`, `Put`) — no SQL | SQL (`SELECT`, `INSERT`) |
| Schema | Flexible, defined at write time | Rigid, declared up front with `CREATE TABLE` |
| Read model | `Scan` returns the whole table | `SELECT` with `ORDER BY`, filterable |
| Provisioning | Managed table, on-demand billing | A file on disk, opened in-process |
| Scaling | Horizontally, serverless | Single-writer, single file |
| Cost at rest | Free tier covers light use | Free (it is a local file) |
| Local dev | DynamoDB Local emulator in Docker | Just a file, no extra service |

## Why not RDS / Aurora?

A managed relational database (Amazon RDS or Aurora) would be the "real
production SQL" option, but it conflicts with this app's deliberate
cost-minimal design:

- A provisioned `db.t4g.micro` RDS instance costs roughly **€13–15/month**
  while it runs, before storage.
- Aurora Serverless v2 bills a **~0.5 ACU baseline** continuously — about
  **€30–40+/month** at idle.
- Both need private subnets (the stack has no NAT gateway today) and expand
  the task role's IAM permissions.

DynamoDB on-demand and SQLite are both **€0 at zero traffic**, which is why
they are the two backends here. See [architecture.md](architecture.md) for the
full cost model.
