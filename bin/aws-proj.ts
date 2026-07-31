#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { AwsProjStack } from '../lib/aws-proj-stack';

const app = new cdk.App();
new AwsProjStack(app, 'AwsProjStack', {
  // Use the current CLI configuration's account and region.
  // This is required because our S3 bucket names include the account ID.
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION,
  },
  description: 'AWS ETL Pipeline POC - S3, Lambda, Glue, Athena',
});
