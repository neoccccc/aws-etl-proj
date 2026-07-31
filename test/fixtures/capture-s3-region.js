const { writeFileSync } = require('node:fs');
const { S3Client } = require('@aws-sdk/client-s3');

S3Client.prototype.send = async function captureRegion() {
  const region = await this.config.region();
  writeFileSync(process.env.CAPTURE_S3_REGION_PATH, region);
  return {};
};
