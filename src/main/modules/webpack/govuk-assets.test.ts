import { execFile } from 'child_process';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';

const runNode = promisify(execFile);
const buildGovukAssets = `
  const webpack = require('webpack');
  const { plugins } = require(process.argv[1]);
  webpack({ mode: 'production', entry: {}, output: { path: process.argv[2] }, plugins }, (error, stats) => {
    if (error || stats.hasErrors()) {
      console.error(error ?? stats.toString('errors-only'));
      process.exitCode = 1;
    }
  });
`;

test('publishes the GOV.UK touch icon at both root paths', async () => {
  const outputPath = await mkdtemp(join(tmpdir(), 'dss-govuk-assets-'));

  try {
    // The copy plugin uses dynamic imports that Jest's CommonJS sandbox does not support.
    await runNode(process.execPath, [
      '-e',
      buildGovukAssets,
      require.resolve('../../../../webpack/govukFrontend'),
      outputPath,
    ]);

    const govukIcon = await readFile(join(outputPath, 'assets/images/govuk-icon-180.png'));
    await expect(readFile(join(outputPath, 'apple-touch-icon.png'))).resolves.toEqual(govukIcon);
    await expect(readFile(join(outputPath, 'apple-touch-icon-precomposed.png'))).resolves.toEqual(govukIcon);
  } finally {
    await rm(outputPath, { recursive: true, force: true });
  }
});
