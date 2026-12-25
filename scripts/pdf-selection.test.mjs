import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {realpathSync} from 'node:fs';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {build} from 'esbuild';
import {bundles} from './bundles.mjs';

const TEXT = 'Costs fell in every region';
const DRAWN = `BT /F1 18 Tf 20 100 Td (${TEXT}) Tj ET`;
/** One page with one line of text. It has no index of its objects, which Chromium does without. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${DRAWN.length}>>stream
${DRAWN}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`;

// Chromium's PDF viewer has no API for its selection, so Trivium asks a private part of it, and an Electron update can
// end that without an error. This runs the real viewer.
test(
  "text selected in Chromium's PDF viewer reaches Preview",
  {
    skip: process.platform === 'linux' && 'Trivium has no Linux build',
    timeout: 120_000,
  },
  async ({signal}) => {
    const folder = realpathSync.native(
      await mkdtemp(join(tmpdir(), 'trivium-pdf-')),
    );
    try {
      const main = join(folder, 'main.cjs');
      await build({
        ...bundles.main,
        entryPoints: [
          fileURLToPath(new URL('./pdf-selection-app.ts', import.meta.url)),
        ],
        outfile: main,
        format: 'cjs',
        logLevel: 'error',
      });
      await writeFile(join(folder, 'report.pdf'), PDF);
      /** @type {string} */
      const electron = createRequire(import.meta.url)('electron');
      const env = {...process.env};
      // Some terminals inherit this from another Electron app, and it would start Node instead.
      delete env.ELECTRON_RUN_AS_NODE;
      const {stdout} = await promisify(execFile)(electron, [main, folder], {
        env,
        signal,
      });
      assert.deepEqual(JSON.parse(stdout), {rel: 'report.pdf', text: TEXT});
    } finally {
      // Electron's helper processes can hold the profile for a moment after it exits.
      await rm(folder, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    }
  },
);
