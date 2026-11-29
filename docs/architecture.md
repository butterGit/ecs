# Architecture

This document describes how the application is put together — the components,
the data flow, the container build, and the AWS resources behind it.

## High-level view

```mermaid
flowchart LR
    B[Browser] -->|GET / · GET /items · POST /items| E[Express API]

    subgraph App["Single container · port 3000"]
        E --> UI[Angular build · served statically]
    end

    E -->|Scan / Put| D[(DynamoDB<br/>docker-node-learning-items)]
    E -.->|stdout| L[CloudWatch Logs]
```

The app is deliberately simple: **one container** runs the Express server,
which both serves the compiled Angular app and exposes the JSON API. There is
no load balancer and no separate web server — Fargate gives the task a public
IP and traffic reaches it directly.

## Components

### 1. Angular frontend (`frontend/`)

- **Standalone component** `App` in `src/app/app.ts` — no modules.
- Renders an items list and an "add item" form using Angular **signals**.
- Calls `/items` with Angular's `HttpClient`; no external state management.
- In development, `proxy.conf.json` forwards `/items` and `/health` to
  `localhost:3000` so the UI and API run in separate processes.

### 2. Express backend (`server.ts`)

- Serves the compiled Angular app from `public/` via `express.static`.
- Exposes `GET /health` (no AWS dependency) and `GET/POST /items`. Each
  `/items` request takes a `?source=dynamo|sql` parameter (default `dynamo`)
  that selects the backend — DynamoDB or SQLite. See
  [databases.md](databases.md).
- Uses the AWS SDK v3 (`@aws-sdk/lib-dynamodb`) with a document client, so it
  works with plain JavaScript objects.
- Reads configuration from environment variables: `PORT` (default `3000`),
  `TABLE_NAME` (default `docker-node-learning-items`), and
  `SQLITE_PATH` (default `./data/items.db`).

### 3. DynamoDB (`docker-node-learning-items`)

- Partition key `id` (string), one attribute `name`.
- Billing mode `PAY_PER_REQUEST` (on-demand) — no provisioned capacity to
  manage and effectively free at light traffic.

> A second backend, **SQLite** (`source=sql`), is an in-process relational
> database for comparing SQL vs NoSQL. Same `{ id, name }` model, persisted to
> a local file. It adds no AWS resources or cost. See
> [databases.md](databases.md).

## Request lifecycle

```mermaid
sequenceDiagram
    participant U as Browser
    participant E as Express API
    participant D as DynamoDB

    U->>E: GET /items
    E->>D: ScanCommand
    D-->>E: Items[]
    E-->>U: 200 JSON array

    U->>E: POST /items {"name":"Learn CDK"}
    E->>E: validate name, generate UUID
    E->>D: PutCommand {id, name}
    D-->>E: success
    E-->>U: 201 {id, name}
```

`GET /health` is the only endpoint that returns without touching AWS, which is
why it is used by both the Docker `HEALTHCHECK` and ECS task health.

## Container build

```mermaid
flowchart LR
    subgraph Stage1["Stage 1 · frontend-build"]
        A[Angular source] --> A1[npm ci + ng build]
    end

    subgraph Stage2["Stage 2 · backend-build"]
        B[package.json] --> B1[npm ci]
    end

    subgraph Stage3["Stage 3 · runtime"]
        C[node:24-alpine]
    end

    A1 -->|dist/frontend/browser → public| C
    B1 -->|node_modules| C
    C --> D[Slim production image]
```

The multi-stage `Dockerfile` keeps the final image small:

1. **frontend-build** compiles the Angular app.
2. **backend-build** installs only production dependencies.
3. **runtime** copies `node_modules`, the built UI, and `server.ts`, then runs
   as the non-root `node` user.

The `HEALTHCHECK` polls `http://127.0.0.1:3000/health` every 30 seconds.

## AWS resources

The CDK stack in `infra/lib/ecs-app-stack.ts` creates the following:

```mermaid
flowchart TB
    subgraph VPC["VPC · 2 AZs · public subnets only"]
        SG[Security group<br/>ingress TCP 3000]
        SVC[ECS Fargate service<br/>1 task · public IP]
    end

    IMG[DockerImageAsset] -->|push| ECR[(Amazon ECR)]
    ECR --> SVC
    SVC -->|task role| D[(DynamoDB)]
    SVC -.->|execution role| L[CloudWatch Logs]
```

| Resource | Configuration | Purpose |
| -------- | ------------- | ------- |
| VPC | 2 AZs, public subnets, no NAT gateway | Network isolation at zero fixed cost |
| ECR repository | Managed by `DockerImageAsset` | Stores the built container image |
| ECS cluster | `docker-node-learning-cluster` | Logical grouping for the service |
| Task definition | 0.25 vCPU / 512 MB, port 3000 | Describes how to run the container |
| Fargate service | 1 desired task, public IP, circuit breaker | Keeps the app running |
| Security group | Inbound TCP 3000 from anywhere | Allows browser traffic |
| Task execution role | `AmazonECSTaskExecutionRolePolicy` | Pulls image + writes CloudWatch logs |
| Task role | Read/write on the items table | Least-privilege DynamoDB access |
| CloudWatch log group | `/ecs/docker-node-learning-app`, 1-week retention | Captures app output |

## Security model

- The container runs as the non-root `node` user.
- Two IAM roles keep permissions split: **execution role** for ECR/CloudWatch,
  **task role** for DynamoDB (`grantReadWriteData` on the items table only).
- CDK synthesizes **minimized policies** (`@aws-cdk/aws-iam:minimizePolicies`),
  so the task role gets exactly the actions it needs, not wildcards.
- No load balancer and no public-facing side services; only port 3000 is open.

## Cost model

Designed to be nearly free for a learning account:

| Item | Cost |
| ---- | ---- |
| VPC, cluster, task definition, IAM, security group | Free |
| Fargate task | Pay per vCPU/memory while running |
| ECR + CloudWatch | Negligible at this scale |
| DynamoDB on-demand | Free-tier covers light use |

The two deliberate savings decisions: **no NAT gateway** (Fargate uses a public
IP) and **no Application Load Balancer** (traffic hits the task directly).
