# Running the App

This guide shows how to start each part of the application: the Express backend,
the Angular frontend, the single Docker container, Docker Compose, and the AWS
infrastructure.

## Prerequisites

| Requirement | Needed for |
| ----------- | ---------- |
| Node.js 24  | Backend, frontend, CDK |
| npm         | All parts |
| Docker      | Container and Compose parts |
| AWS CLI + credentials | CDK deploy (local `/items` uses DynamoDB Local instead) |

## Quick reference

| Part | Command | URL |
| ---- | ------- | --- |
| Backend | `npm start` | <http://localhost:3000> |
| Backend (watch) | `npm run dev` | <http://localhost:3000> |
| Frontend | `cd frontend && npm start` | <http://localhost:4200> |
| Docker | `docker run -p 3000:3000 --rm docker-node-learning-app` | <http://localhost:3000> |
| Compose | `docker compose up --build` | <http://localhost:3000> |
| AWS CDK | `cd infra && npx cdk deploy` | `http://<public-ip>:3000` |

---

## 1. Backend (Express API)

Run from the project root:

```bash
npm install
npm start
```

The API listens on `PORT` (default `3000`). `GET /health` works without AWS.
`GET/POST /items?source=dynamo` needs DynamoDB — either real AWS (with
credentials) or a local emulator pointed to by `DYNAMODB_ENDPOINT` (see Docker
Compose below). `GET/POST /items?source=sql` uses SQLite and needs no AWS at
all — see [databases.md](databases.md).

For auto-reload during development:

```bash
npm run dev
```

Environment variables:

| Variable | Default | Purpose |
| -------- | ------- | ------- |
| `PORT` | `3000` | HTTP port |
| `TABLE_NAME` | `docker-node-learning-items` | DynamoDB table name |
| `DYNAMODB_ENDPOINT` | *(empty → real AWS)* | DynamoDB endpoint for a local emulator |
| `SQLITE_PATH` | `./data/items.db` | SQLite database file (`:memory:` for in-memory) |

---

## 2. Frontend (Angular dev server)

In a second terminal:

```bash
cd frontend
npm install
npm start
```

Angular serves the UI at <http://localhost:4200>. `proxy.conf.json` forwards
`/items` and `/health` to `http://localhost:3000`, so the backend must also be
running.

---

## 3. Docker (single container)

Build the image first. The multi-stage build compiles the Angular app and
installs backend dependencies:

```bash
docker build -t docker-node-learning-app .
```

Then run it:

```bash
docker run -p 3000:3000 --rm docker-node-learning-app
```

Open <http://localhost:3000>. One container serves both the UI and the API.

---

## 4. Docker Compose

```bash
docker compose up --build
```

Compose runs the app **plus a local DynamoDB emulator**, so `/items` works with
no AWS account. It also runs a one-time init step to create the items table.
The SQLite file is bind-mounted to `./data` on the host, so `?source=sql` data
persists across `compose down`. See [databases.md](databases.md) for details.

| Service | Port | Purpose |
| ------- | ---- | ------- |
| `app` | 3000 | Express API + Angular UI |
| `dynamodb-local` | 8000 | Local DynamoDB emulator |

Stop it with `Ctrl+C`, then:

```bash
docker compose down
```

---

## 5. AWS infrastructure (CDK)

The infrastructure is declared in `infra/` and deployed with AWS CDK. See
[docs/aws-deployment.md](aws-deployment.md) for the full walkthrough. The short
version:

```bash
cd infra
npm install

# One-time per account/region
npx cdk bootstrap aws://<account-id>/eu-central-1

# Create/update all resources
npx cdk deploy
```

The stack outputs the cluster and service names; the running Fargate task gets
a public IP reachable at `http://<public-ip>:3000`.

---

## Ports

| Port | Service |
| ---- | ------- |
| `3000` | Express API (backend, Docker, Compose) |
| `4200` | Angular dev server |

## What each command actually runs

| Command | Runs |
| ------- | ---- |
| root `npm start` | `node server.ts` |
| root `npm run dev` | `node --watch server.ts` |
| frontend `npm start` | `ng serve` (uses `proxy.conf.json`) |
| Docker `CMD` | `node server.ts` |
| infra `npm run deploy` | `cdk deploy` |
