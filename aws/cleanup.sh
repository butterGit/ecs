#!/usr/bin/env bash
set -euo pipefail

# --- Configuration: override these via environment variables ---
AWS_REGION="${AWS_REGION:-eu-central-1}"
ECR_REPOSITORY="${ECR_REPOSITORY:-docker-node-learning-app}"
ECS_CLUSTER="${ECS_CLUSTER:-docker-node-learning-cluster}"
ECS_SERVICE="${ECS_SERVICE:-docker-node-learning-service}"
TASK_FAMILY="${TASK_FAMILY:-docker-node-learning-app}"

log()  { printf '\n==> %s\n' "$1"; }

delete_service() {
  log "Deleting ECS service (${ECS_SERVICE})"

  if ! aws ecs describe-services \
    --cluster "${ECS_CLUSTER}" \
    --services "${ECS_SERVICE}" \
    --region "${AWS_REGION}" \
    --query "services[0].status" \
    --output text 2>/dev/null | grep -qE 'ACTIVE|DRAINING'; then
    echo "Service not found or already inactive; skipping."
    return 0
  fi

  aws ecs delete-service \
    --cluster "${ECS_CLUSTER}" \
    --service "${ECS_SERVICE}" \
    --force \
    --region "${AWS_REGION}" >/dev/null

  aws ecs wait services-inactive \
    --cluster "${ECS_CLUSTER}" \
    --services "${ECS_SERVICE}" \
    --region "${AWS_REGION}"
}

deregister_task_definitions() {
  log "Deregistering task definitions (${TASK_FAMILY})"

  local arns
  arns="$(aws ecs list-task-definitions \
    --family-prefix "${TASK_FAMILY}" \
    --status ACTIVE \
    --region "${AWS_REGION}" \
    --query "taskDefinitionArns" \
    --output text)"

  if [[ -z "${arns}" ]]; then
    echo "No task definitions found; skipping."
    return 0
  fi

  for arn in ${arns}; do
    aws ecs deregister-task-definition \
      --task-definition "${arn}" \
      --region "${AWS_REGION}" >/dev/null
  done
}

delete_cluster() {
  log "Deleting ECS cluster (${ECS_CLUSTER})"

  if ! aws ecs describe-clusters \
    --clusters "${ECS_CLUSTER}" \
    --region "${AWS_REGION}" \
    --query "clusters[0].status" \
    --output text 2>/dev/null | grep -q '^ACTIVE$'; then
    echo "Cluster not found or already inactive; skipping."
    return 0
  fi

  aws ecs delete-cluster \
    --cluster "${ECS_CLUSTER}" \
    --region "${AWS_REGION}" >/dev/null
}

delete_repository() {
  log "Deleting ECR repository (${ECR_REPOSITORY})"

  if ! aws ecr describe-repositories \
    --repository-names "${ECR_REPOSITORY}" \
    --region "${AWS_REGION}" \
    --query "repositories[0].repositoryName" \
    --output text 2>/dev/null | grep -q "^${ECR_REPOSITORY}$"; then
    echo "Repository not found; skipping."
    return 0
  fi

  aws ecr delete-repository \
    --repository-name "${ECR_REPOSITORY}" \
    --force \
    --region "${AWS_REGION}" >/dev/null
}

delete_service
deregister_task_definitions
delete_cluster
delete_repository

log "Cleanup complete."
