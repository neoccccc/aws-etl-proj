# AWS ETL Pipeline POC

A serverless ETL pipeline built with **AWS CDK (TypeScript)** that demonstrates cloud-native data processing on AWS.

## Architecture

```
S3 Raw Bucket (JSON) → S3 Event → Lambda (Python) → S3 Processed (Parquet) → Athena (SQL)
```

```
┌─────────────┐     ┌──────────────┐     ┌──────────────────┐     ┌─────────────┐
│  S3 Raw     │────▶│  Lambda      │────▶│  S3 Processed    │────▶│  Athena     │
│  (JSON)     │     │  (Python)    │     │  (Parquet)       │     │  (SQL)      │
│             │     │              │     │                  │     │             │
│  Event      │     │  • Clean     │     │  • Partitioned   │     │  • Ad-hoc   │
│  Trigger    │     │  • Transform │     │  • Columnar      │     │  • Reports  │
│             │     │  • Validate  │     │  • Cataloged     │     │  • DQ Check │
└─────────────┘     └──────────────┘     └──────────────────┘     └─────────────┘
                                              │
                                    ┌─────────┴──────────┐
                                    │  Glue Data Catalog  │
                                    │  (Schema Registry)  │
                                    └────────────────────┘
```

## Tech Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **IaC** | AWS CDK (TypeScript) | Infrastructure as Code |
| **Ingestion** | S3 + Event Notifications | Raw data landing zone |
| **Processing** | Lambda (Python + pandas) | Data cleaning & transformation |
| **Storage** | S3 (Parquet format) | Columnar storage for analytics |
| **Catalog** | AWS Glue Data Catalog | Schema management |
| **Query** | Amazon Athena | SQL analytics |
| **Data Gen** | Node.js script | Test data generation |

## Prerequisites

- Node.js 18+ and npm
- Python 3.9+
- AWS CLI configured (`aws configure`)
- Docker (for Lambda bundling with pandas/pyarrow)

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Deploy the Stack

```bash
# Bootstrap CDK (first time only)
npx cdk bootstrap

# Synthesize CloudFormation template (validate)
npx cdk synth

# Deploy to AWS
npx cdk deploy
```

### 3. Upload Test Data

```bash
# Upload sample data (bucket name from CDK output)
node scripts/generate-data.js <raw-bucket-name>
```

### 4. Query with Athena

Open the Athena console, select the `etl-workgroup` workgroup, and run queries from `athena-queries/queries.sql`:

```sql
-- Check processed data
SELECT * FROM etl_database.orders LIMIT 10;

-- Revenue by product
SELECT product, SUM(amount) as revenue
FROM etl_database.orders
WHERE status = 'completed'
GROUP BY product ORDER BY revenue DESC;
```

## Data Processing Pipeline

The Lambda function performs these transformations:

1. **Extract**: Read JSON from S3 raw bucket (triggered by upload event)
2. **Transform**:
   - Remove duplicate orders (by `order_id`)
   - Drop rows with null `order_id` or invalid `amount`
   - Standardize `status` field (e.g., 'COMPLETED' → 'completed')
   - Normalize date formats to `YYYY-MM-DD`
   - Calculate a `data_quality_score` per row
3. **Load**: Write partitioned Parquet to processed bucket (`orders/year=YYYY/month=MM/`)

## Project Structure

```
aws-proj/
├── bin/app.ts                      # CDK app entry point
├── lib/aws-proj-stack.ts           # CDK stack definition
├── lambda/transform/
│   ├── handler.py                  # Python ETL Lambda
│   └── requirements.txt           # pandas, pyarrow
├── scripts/generate-data.js        # Node.js test data uploader
├── sample-data/orders.json         # Sample data with dirty records
├── athena-queries/queries.sql      # Pre-built Athena queries
└── test/aws-proj.test.ts           # CDK unit tests
```

## Testing

```bash
# Run CDK unit tests
npm test

# Synthesize to validate template
npx cdk synth
```

## Cleanup

```bash
npx cdk destroy
```

> **Note**: All buckets are configured with `RemovalPolicy.DESTROY` and `autoDeleteObjects: true` for easy cleanup.

## Cost

This POC runs almost entirely within AWS Free Tier:

| Service | Estimated Cost |
|---------|---------------|
| S3 | < $0.01 |
| Lambda | Free Tier |
| Glue Catalog | Free Tier |
| Athena | ~$0.005 per query |
| **Total** | **< $1/month** |
