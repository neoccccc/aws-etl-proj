import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

describe('data generator', () => {
  test('uses the region from the AWS shared config when uploading', async () => {
    const awsConfigDirectory = mkdtempSync(join(tmpdir(), 'generate-data-aws-config-'));
    const awsConfigPath = join(awsConfigDirectory, 'config');
    const capturedRegionPath = join(awsConfigDirectory, 'captured-region');
    writeFileSync(awsConfigPath, '[default]\nregion = ca-central-1\n');

    const captureHookPath = resolve(__dirname, 'fixtures/capture-s3-region.js');
    const environment: NodeJS.ProcessEnv = {
      ...process.env,
      AWS_ACCESS_KEY_ID: 'test-access-key',
      AWS_SECRET_ACCESS_KEY: 'test-secret-key',
      AWS_CONFIG_FILE: awsConfigPath,
      CAPTURE_S3_REGION_PATH: capturedRegionPath,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--require=${captureHookPath}`]
        .filter(Boolean)
        .join(' '),
    };
    delete environment.AWS_REGION;
    delete environment.AWS_DEFAULT_REGION;

    try {
      const result = await new Promise<{ exitCode: number | null; stderr: string }>((resolveRun) => {
        const child = spawn(
          process.execPath,
          [resolve(__dirname, '../scripts/generate-data.js'), 'test-raw-bucket'],
          {
            env: environment,
          },
        );
        let stderr = '';

        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString();
        });
        child.on('close', (exitCode) => {
          resolveRun({ exitCode, stderr });
        });
      });

      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe('');
      expect(readFileSync(capturedRegionPath, 'utf8')).toBe('ca-central-1');
    } finally {
      rmSync(awsConfigDirectory, { recursive: true, force: true });
    }
  });
});
