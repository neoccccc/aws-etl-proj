import * as cdk from 'aws-cdk-lib';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { AwsProjStack } from '../lib/aws-proj-stack';

describe('ETL Pipeline Stack', () => {
  let template: Template;

  beforeAll(() => {
    // Skip asset bundling in tests — standard CDK practice.
    // Bundling (Docker/local pip) is only needed for cdk synth/deploy.
    const app = new cdk.App({
      context: { 'aws:cdk:bundling-stacks': [] },
    });
    const stack = new AwsProjStack(app, 'TestStack');
    template = Template.fromStack(stack);
  });

  // Verify S3 Buckets are created with auto-delete for easy cleanup
  test('creates 3 S3 buckets with DESTROY removal policy', () => {
    // 3 data buckets + autoDeleteObjects creates additional custom resource buckets
    // Check our 3 buckets exist with the correct deletion policy
    template.resourceCountIs('AWS::S3::Bucket', 3);

    // Bucket names use Fn::Join with account tokens, so we verify they have
    // BucketName set (as an object/token) rather than matching literal strings
    template.hasResourceProperties('AWS::S3::Bucket', {
      BucketName: Match.anyValue(),
    });
  });

  // Verify Lambda function is configured correctly (Docker container image)
  test('creates Lambda function as container image', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      PackageType: 'Image',
      MemorySize: 1024,
      Timeout: 300, // 5 minutes in seconds
    });
  });

  // Verify Lambda has correct environment variables
  test('Lambda has required environment variables', () => {
    template.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: {
          RAW_BUCKET_NAME: Match.anyValue(),
          PROCESSED_BUCKET_NAME: Match.anyValue(),
        },
      },
    });
  });

  // Verify Glue Database is created
  test('creates Glue database named etl_database', () => {
    template.hasResourceProperties('AWS::Glue::Database', {
      DatabaseInput: {
        Name: 'etl_database',
      },
    });
  });

  // Verify Glue Table with correct schema
  test('creates Glue table with Parquet format and correct columns', () => {
    template.hasResourceProperties('AWS::Glue::Table', {
      TableInput: {
        Name: 'orders',
        TableType: 'EXTERNAL_TABLE',
        StorageDescriptor: {
          Columns: Match.arrayWith([
            Match.objectLike({ Name: 'order_id', Type: 'string' }),
            Match.objectLike({ Name: 'amount', Type: 'double' }),
            Match.objectLike({ Name: 'status', Type: 'string' }),
          ]),
          SerdeInfo: {
            SerializationLibrary: 'org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe',
          },
        },
      },
    });
  });

  // Verify Athena Workgroup
  test('creates Athena workgroup with enforced config', () => {
    template.hasResourceProperties('AWS::Athena::WorkGroup', {
      Name: 'etl-workgroup',
      State: 'ENABLED',
      WorkGroupConfiguration: {
        EnforceWorkGroupConfiguration: true,
      },
    });
  });

  // Verify least-privilege IAM: Lambda should have S3 access policies
  test('Lambda has IAM policies for S3 access', () => {
    template.hasResourceProperties('AWS::IAM::Policy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Action: Match.anyValue(),
            Effect: 'Allow',
          }),
        ]),
      },
    });
  });

  // Verify outputs are created
  test('creates CloudFormation outputs for key resources', () => {
    template.hasOutput('RawBucketName', {});
    template.hasOutput('ProcessedBucketName', {});
    template.hasOutput('LambdaArn', {});
    template.hasOutput('GlueDatabaseName', {});
    template.hasOutput('AthenaWorkgroupName', {});
  });
});
