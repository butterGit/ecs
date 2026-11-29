<div align="center">

# Docker · Node · AWS Learning App

A full-stack sample application for learning **Docker** and deploying to
**AWS ECS Fargate** with **AWS CDK**.

[![Node](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)](https://angular.dev)
[![Express](https://img.shields.io/badge/Express-4.21-000000?logo=express&logoColor=white)](https://expressjs.com)
[![AWS ECS Fargate](https://img.shields.io/badge/AWS-ECS%20Fargate-FF9900?logo=amazonaws&logoColor=white)](https://aws.amazon.com/ecs/)
[![AWS CDK](https://img.shields.io/badge/AWS%20CDK-TypeScript-7B1FA2)](https://aws.amazon.com/cdk/)

</div>

---

A small, self-contained **"items" app** — an Angular UI, an Express API, and
**two interchangeable databases** (Amazon DynamoDB and SQLite) — designed to
teach three things in one project:

1. How to build a **multi-stage Docker image** and run it locally with Compose.
2. How to define and deploy the **entire AWS infrastructure as code** with CDK.
3. How to **compare NoSQL and SQL** against the same API and data model.

The same code runs three ways: locally, in Docker, and in the cloud.

## Architecture

```mermaid
flowchart LR
    B[Browser] -->|HTTP :3000| T[Express API]
    T --> S[Angular UI]
    T --> D[(Amazon DynamoDB)]
    T -.-> L[CloudWatch Logs]
    ECR[(Amazon ECR)] --> T

    subgraph AWS["AWS — eu-central-1"]
        T
        D
        L
        ECR
    end
```

| Layer    | Technology                          | Role                              |
| -------- | ----------------------------------- | --------------------------------- |
| Frontend | Angular 21 (standalone components)  | List + add items UI               |
| Backend  | Express 4 (Node 24)                 | REST API + static UI serving      |
| Database | Amazon DynamoDB (on-demand)         | Persistent item storage           |
| Runtime  | Docker + Amazon ECS Fargate         | Container image + serverless host |
| IaC      | AWS CDK (TypeScript)                | Declares all cloud resources      |

## Quick start

Run the API in one terminal:

```bash
npm install
npm start
```

Run the Angular frontend in a second terminal:

```bash
cd frontend
npm install
npm start
```

Open <http://localhost:4200>. The Angular dev server proxies `/items` and
`/health` to the API at `localhost:3000`.

- `/health` works with **no AWS credentials**.
- `/items` needs DynamoDB — either real AWS (via `cdk deploy`) or the local
  emulator that Docker Compose starts for you (see below).

## Run in Docker

The `Dockerfile` is a **multi-stage build**: it compiles Angular, installs
backend dependencies, and copies only the runtime artifacts into a slim
`node:24-alpine` image. A single container then serves both the UI and the API
on port `3000`.

```bash
docker build -t docker-node-learning-app .
docker run -p 3000:3000 --rm docker-node-learning-app
```

Or with Compose:

```bash
docker compose up --build
```

Open <http://localhost:3000>. Compose also starts a local DynamoDB emulator, so
`/items` works without AWS.

## API

| Method | Path      | Description                                          |
| ------ | --------- | ---------------------------------------------------- |
| GET    | `/`       | Angular UI (with a DynamoDB / SQLite source toggle) |
| GET    | `/health` | Health check used by Docker and ECS                  |
| GET    | `/items`  | List items (`?source=dynamo\|sql`, default `dynamo`) |
| POST   | `/items`  | Add an item (`{"name":"..."}`, same `source` param) |

Each item has a generated UUID `id` and a `name`. The `source` query parameter
selects the backend: `dynamo` (Amazon DynamoDB, default) or `sql` (SQLite).
Interactive Swagger UI is served at `/api-docs`, with the raw spec at
`/openapi.json`. See [docs/api.md](docs/api.md) for the full reference and
[docs/databases.md](docs/databases.md) for the backend comparison.

## Project structure

```text
.
├── Dockerfile                         # multi-stage image (Angular + Express)
├── docker-compose.yml                 # local container run config
├── .dockerignore                      # files excluded from the build context
├── server.ts                          # Express API + static Angular serving
├── openapi.json                       # OpenAPI 3.0 spec (served at /api-docs)
├── frontend/                          # Angular app
│   ├── src/app/app.ts                 # items UI (list + add form)
│   ├── proxy.conf.json                # dev-server proxy to :3000
│   └── package.json
├── infra/                             # AWS CDK TypeScript app (IaC)
│   ├── bin/infra.ts                   # CDK entry point
│   ├── lib/ecs-app-stack.ts           # VPC, ECS, ECR, IAM, DynamoDB
│   └── cdk.json
├── .github/workflows/
│   ├── deploy.yml                     # cdk deploy on push to main
│   └── cleanup.yml                    # cdk destroy (manual trigger)
└── docs/
    ├── architecture.md                # deep-dive architecture + data flow
    ├── api.md                         # API reference
    └── aws-deployment.md              # full CDK + ECS Fargate + DynamoDB guide
```

## AWS deployment

The infrastructure in `infra/` is declared with AWS CDK and includes a VPC
(public subnets only), ECR, ECS Fargate, IAM roles, security groups, and a
DynamoDB table — deliberately minimal to keep costs low (no load balancer, no
NAT gateway).

```bash
cd infra
npm install
npx cdk deploy
```

Push to `main` and GitHub Actions deploys automatically; the **Cleanup AWS
resources** workflow tears it down. See
[docs/aws-deployment.md](docs/aws-deployment.md) for the full walkthrough and
[docs/architecture.md](docs/architecture.md) for the resource-by-resource
breakdown.

## Documentation

| Doc                          | Covers                                                        |
| ---------------------------- | ------------------------------------------------------------- |
| [running-the-app.md](docs/running-the-app.md) | How to start each part: backend, frontend, Docker, Compose, CDK |
| [architecture.md](docs/architecture.md) | System design, data flow, container build, AWS resources, cost model |
| [databases.md](docs/databases.md) | DynamoDB vs SQLite backends, the `source` param, schema, persistence, cost |
| [api.md](docs/api.md)                | Endpoints, request/response examples, error handling          |
| [aws-deployment.md](docs/aws-deployment.md) | Bootstrap, deploy, test, logs, and cleanup               |
