import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3n from 'aws-cdk-lib/aws-s3-notifications';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as glue from 'aws-cdk-lib/aws-glue';
import * as athena from 'aws-cdk-lib/aws-athena';
import * as path from 'node:path';

export class AwsProjStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Stack description
    this.templateOptions.description = 'AWS ETL Pipeline POC Stack - Provisions S3 buckets, Lambda transform, Glue Catalog, and Athena workgroup.';

    // 1. S3 Raw Bucket
    // Used for ingesting raw JSON files. Auto-delete is enabled for easy POC cleanup.
    const rawBucket = new s3.Bucket(this, 'RawBucket', {
      bucketName: `etl-raw-data-${this.account}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // 2. S3 Processed Bucket
    // Stores the output Parquet files transformed by Lambda.
    const processedBucket = new s3.Bucket(this, 'ProcessedBucket', {
      bucketName: `etl-processed-data-${this.account}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // 3. S3 Athena Results Bucket
    // Dedicated bucket for Athena query results to isolate output from source data.
    const athenaResultsBucket = new s3.Bucket(this, 'AthenaResultsBucket', {
      bucketName: `etl-athena-results-${this.account}`,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // 4. Lambda Function (Container Image)
    // Uses Docker container image to package pandas/pyarrow (exceeds 250MB zip limit).
    // CDK automatically builds the image and pushes to ECR.
    // This also demonstrates containerization skills (relevant for ECS Fargate knowledge).
    const transformLambda = new lambda.DockerImageFunction(this, 'TransformLambda', {
      code: lambda.DockerImageCode.fromImageAsset(path.join(__dirname, '../lambda/transform')),
      architecture: lambda.Architecture.ARM_64, // Match Docker image built on Apple Silicon; also 20% cheaper
      timeout: cdk.Duration.minutes(5), // Increased timeout for data processing
      memorySize: 1024, // Increased to 1024MB to provide more CPU and fix the 10s init timeout
      environment: {
        RAW_BUCKET_NAME: rawBucket.bucketName,
        PROCESSED_BUCKET_NAME: processedBucket.bucketName,
      },
    });

    // Grant Lambda read access to raw bucket and write access to processed bucket
    rawBucket.grantRead(transformLambda);
    processedBucket.grantWrite(transformLambda);

    // Trigger Lambda on new JSON file uploads to the raw bucket
    rawBucket.addEventNotification(
      s3.EventType.OBJECT_CREATED,
      new s3n.LambdaDestination(transformLambda),
      { suffix: '.json' }
    );

    // 5. Glue Database
    // Logical grouping for our data catalog, allowing Athena to query the underlying S3 data.
    const glueDatabase = new glue.CfnDatabase(this, 'EtlDatabase', {
      catalogId: this.account,
      databaseInput: {
        name: 'etl_database',
        description: 'Database for ETL POC',
      },
    });

    // 6. Glue Table
    // Defines the schema for our processed Parquet data in S3.
    const glueTable = new glue.CfnTable(this, 'OrdersTable', {
      catalogId: this.account,
      databaseName: glueDatabase.ref,
      tableInput: {
        name: 'orders',
        description: 'Processed orders data in Parquet format',
        tableType: 'EXTERNAL_TABLE',
        parameters: {
          'classification': 'parquet',
        },
        storageDescriptor: {
          location: `s3://${processedBucket.bucketName}/orders/`,
          inputFormat: 'org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat',
          outputFormat: 'org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat',
          serdeInfo: {
            serializationLibrary: 'org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe',
          },
          columns: [
            { name: 'order_id', type: 'string' },
            { name: 'customer_id', type: 'string' },
            { name: 'customer_name', type: 'string' },
            { name: 'product', type: 'string' },
            { name: 'amount', type: 'double' },
            { name: 'quantity', type: 'int' },
            { name: 'order_date', type: 'string' },
            { name: 'status', type: 'string' },
          ],
        },
      },
    });
    // Ensure table is created after the database
    glueTable.addResourceDependency(glueDatabase);

    // 7. Athena Workgroup
    // Configures where Athena queries write their results and enforces this configuration.
    const athenaWorkgroup = new athena.CfnWorkGroup(this, 'EtlWorkgroup', {
      name: 'etl-workgroup',
      description: 'Workgroup for ETL POC queries',
      workGroupConfiguration: {
        enforceWorkGroupConfiguration: true,
        resultConfiguration: {
          outputLocation: `s3://${athenaResultsBucket.bucketName}/`,
        },
      },
      state: 'ENABLED',
    });

    // 8. CfnOutputs
    // Export important resource identifiers for easy access after deployment.
    new cdk.CfnOutput(this, 'RawBucketName', { value: rawBucket.bucketName });
    new cdk.CfnOutput(this, 'ProcessedBucketName', { value: processedBucket.bucketName });
    new cdk.CfnOutput(this, 'AthenaResultsBucketName', { value: athenaResultsBucket.bucketName });
    new cdk.CfnOutput(this, 'LambdaArn', { value: transformLambda.functionArn });
    new cdk.CfnOutput(this, 'GlueDatabaseName', { value: glueDatabase.ref });
    new cdk.CfnOutput(this, 'AthenaWorkgroupName', { value: athenaWorkgroup.name });
  }
}
