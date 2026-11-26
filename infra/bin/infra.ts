#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { EcsAppStack } from '../lib/ecs-app-stack';

const app = new cdk.App();

new EcsAppStack(app, 'DockerNodeLearningAppStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION || 'eu-central-1',
  },
});
