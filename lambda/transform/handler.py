import json
import os
import logging
from datetime import datetime
import boto3
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from io import BytesIO
import urllib.parse

# Set up logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize boto3 client
s3_client = boto3.client('s3')

def clean_status(status):
    """Standardize status to lowercase and map variations."""
    if not isinstance(status, str):
        return 'unknown'
    status = status.lower().strip()
    if status in ['completed', 'done', 'complete']:
        return 'completed'
    return status

def parse_date(date_str):
    """Attempt to parse different date formats into YYYY-MM-DD."""
    if pd.isna(date_str):
        return None
    try:
        # pandas to_datetime is pretty robust at handling various formats
        parsed = pd.to_datetime(date_str)
        return parsed.strftime('%Y-%m-%d')
    except Exception:
        return None

def process_data(df):
    """
    Clean the data according to business rules:
    - Drop rows with null/missing order_id or amount
    - Remove duplicates based on order_id
    - Standardize status
    - Convert amount to float
    - Standardize date format
    - Add processed_at timestamp
    - Calculate data quality score
    """
    initial_count = len(df)

    # Track rows that needed fixing for data quality score
    df['dq_issues'] = 0

    # Clean order_id
    df = df.dropna(subset=['order_id'])

    # Ensure amount can be converted to float
    def clean_amount(val):
        try:
            return float(val)
        except (ValueError, TypeError):
            return None

    df['amount_clean'] = df['amount'].apply(clean_amount)

    # Mark rows that had invalid amounts before dropping
    invalid_amounts = df['amount_clean'].isna() | (df['amount_clean'] < 0)
    df.loc[invalid_amounts, 'dq_issues'] += 1

    df = df.dropna(subset=['amount_clean'])
    df = df[df['amount_clean'] >= 0]

    df['amount'] = df['amount_clean']
    df = df.drop(columns=['amount_clean'])

    # Remove duplicates
    df = df.drop_duplicates(subset=['order_id'], keep='first')

    # Standardize status
    df['original_status'] = df['status']
    df['status'] = df['status'].apply(clean_status)
    df.loc[df['original_status'].str.lower() != df['status'], 'dq_issues'] += 1
    df = df.drop(columns=['original_status'])

    # Standardize date
    df['order_date_clean'] = df['order_date'].apply(parse_date)
    df.loc[df['order_date_clean'] != df['order_date'], 'dq_issues'] += 1
    df['order_date'] = df['order_date_clean']
    df = df.drop(columns=['order_date_clean'])

    # Calculate Data Quality Score (1.0 = perfect, subtract 0.2 for each issue)
    df['data_quality_score'] = (1.0 - (df['dq_issues'] * 0.2)).clip(lower=0.0)
    df = df.drop(columns=['dq_issues'])

    # Add metadata
    df['processed_at'] = datetime.utcnow().isoformat()

    final_count = len(df)
    logger.info(f"Processing stats: Initial rows={initial_count}, Final rows={final_count}, Dropped={initial_count - final_count}")

    return df

def handler(event, context):
    """
    AWS Lambda handler triggered by S3 ObjectCreated events.
    Reads JSON from raw bucket, cleans data, outputs Parquet to processed bucket.
    """
    target_bucket = os.environ.get('PROCESSED_BUCKET_NAME', 'my-processed-bucket')

    try:
        # Extract bucket and key from the event
        record = event['Records'][0]
        source_bucket = record['s3']['bucket']['name']
        source_key = urllib.parse.unquote_plus(record['s3']['object']['key'])

        logger.info(f"Processing object: s3://{source_bucket}/{source_key}")

        # Read JSON file from S3
        response = s3_client.get_object(Bucket=source_bucket, Key=source_key)
        file_content = response['Body'].read().decode('utf-8')
        data = json.loads(file_content)

        if not data:
            logger.warning("Empty JSON file. Exiting.")
            return {"status": "success", "message": "File was empty."}

        # Convert to pandas DataFrame
        df = pd.DataFrame(data)

        # Clean data
        clean_df = process_data(df)

        if clean_df.empty:
            logger.warning("No rows left after cleaning.")
            return {"status": "success", "message": "All rows were dropped."}

        # Convert to Parquet
        table = pa.Table.from_pandas(clean_df)
        parquet_buffer = BytesIO()
        pq.write_table(table, parquet_buffer)

        # Generate partitioning path: orders/year=YYYY/month=MM/
        now = datetime.utcnow()
        year = now.strftime('%Y')
        month = now.strftime('%m')

        # Derive original filename without extension
        filename = os.path.basename(source_key).split('.')[0]
        target_key = f"orders/year={year}/month={month}/{filename}.parquet"

        logger.info(f"Writing to s3://{target_bucket}/{target_key}")

        # Upload Parquet file to target bucket
        s3_client.put_object(
            Bucket=target_bucket,
            Key=target_key,
            Body=parquet_buffer.getvalue()
        )

        return {
            "status": "success",
            "message": f"Successfully processed {source_key} to {target_key}"
        }

    except Exception as e:
        logger.error(f"Error processing S3 event: {str(e)}")
        raise
