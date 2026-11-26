# Deploying with AWS CDK (ECR + ECS Fargate + DynamoDB)

This guide covers the full deployment using **AWS CDK (TypeScript)**. The
infrastructure is defined in code, versioned in the repo, and deployed with
`cdk deploy`.

## Architecture

```text
Docker image (Angular UI + Express API)
        |
        v
Amazon ECR --> ECS Fargate task --> CloudWatch Logs
                 |
           public IP (direct access)
                 |
           Amazon DynamoDB (items)
```

- **Amazon ECR** stores the container image (managed by CDK via a Docker image asset).
- **VPC** provides networking with public subnets.
- **Security group** allows inbound TCP 3000 from the internet.
- **ECS cluster** is a logical grouping for the task.
- **Task definition** describes how to run the container (CPU, memory, port).
- **Fargate service** keeps one task running with a public IP.
- **Amazon DynamoDB** stores the items (on-demand, serverless).
- **Express** serves the built Angular UI at `/` and the API at `/health` and `/items`.

This is the cost-minimal setup: no Application Load Balancer, no NAT gateway,
and an on-demand DynamoDB table. You hit the task's public IP directly.

## API

| Method | Path      | Description                          |
| ------ | --------- | ------------------------------------ |
| GET    | `/`       | Angular UI                           |
| GET    | `/health` | Health check used by Docker/ECS      |
| GET    | `/items`  | List items from DynamoDB             |
| POST   | `/items`  | Add an item (`{"name":"..."}`) to DynamoDB |

Items have a generated UUID `id` and a `name`.

## Prerequisites

- Docker installed and running
- Node.js 24
- AWS CLI installed and configured (`aws configure`)
- AWS CDK CLI (installed as a dev dependency in `infra/`)

## What CDK defines

The stack in `infra/lib/ecs-app-stack.ts` creates:

| Resource | Details |
| -------- | ------- |
| VPC | 2 AZs, public subnets only |
| ECS cluster | `docker-node-learning-cluster` |
| ECR repository | managed by CDK's Docker image asset |
| DynamoDB table | `docker-node-learning-items`, on-demand capacity |
| Task execution role | pulls the image and writes CloudWatch logs |
| Task role | grants the app read/write access to DynamoDB |
| Task definition | `docker-node-learning-app`, 0.25 vCPU / 512 MB |
| Fargate service | 1 desired task, public IP, port 3000 |
| Security group | allows inbound TCP 3000 from anywhere |

## One-time setup

From the project root:

```bash
cd infra
npm install
npx cdk bootstrap aws://$(aws sts get-caller-identity --query Account --output text)/eu-central-1
```

`cdk bootstrap` only needs to run once per account/region. It creates the
S3/ECR/IAM resources CDK uses to deploy stacks.

> Note: `cdk deploy` needs broader permissions than the earlier ECR/ECS-only
> policies — CloudFormation, S3, ECR, DynamoDB, and SSM. For a learning
> account, attaching `AdministratorAccess` to the deploy user is the simplest
> option.

## Deploy locally

```bash
cd infra
npx cdk deploy
```

`cdk deploy` builds the Docker image (which builds the Angular frontend and
installs the Express dependencies), pushes it to ECR, and creates/updates all
the AWS resources in one command.

## Deploy with GitHub Actions

Push to `main`. The workflow `.github/workflows/deploy.yml`:

1. Checks out the repo
2. Authenticates to AWS using `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` secrets
3. Runs `npm ci` in `infra/`
4. Runs `cdk deploy --require-approval never`

## Test the running task

Get the task's public IP:

```bash
aws ecs list-tasks --cluster docker-node-learning-cluster --region eu-central-1
aws ecs describe-tasks --cluster docker-node-learning-cluster --tasks <task-id> --region eu-central-1
```

Open the UI in your browser at `http://<public-ip>:3000`, or test the API:

```bash
curl http://<public-ip>:3000/health
```

Expected response:

```json
{"status":"ok","uptime":1.23}
```

Add and list items:

```bash
curl -X POST http://<public-ip>:3000/items -H "Content-Type: application/json" -d "{\"name\":\"Learn CDK\"}"
curl http://<public-ip>:3000/items
```

## View logs

The task writes to CloudWatch Logs under `/ecs/docker-node-learning-app`.

```bash
aws logs tail /ecs/docker-node-learning-app --region eu-central-1 --follow
```

## Cleanup

Remove everything CDK created (including the DynamoDB table and its data):

```bash
cd infra
npx cdk destroy --force
```

Or use the manual GitHub Actions workflow **Cleanup AWS resources**, which runs
`cdk destroy` for you.

## Cost notes

- The VPC, cluster, task definition, IAM roles, and security groups are free.
- You pay only for the running Fargate task (vCPU/memory) and negligible
  ECR/CloudWatch usage.
- DynamoDB on-demand costs ~$0 for light use (free tier: 25 GB storage plus
  generous read/write capacity).
- No ALB and no NAT gateway means no fixed monthly networking costs.
