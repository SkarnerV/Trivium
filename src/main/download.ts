import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {createWriteStream} from 'node:fs';
import {t} from '../shared/i18n.ts';

/** Gets a page or a file: Electron's fetch in the app, which knows the system's proxy, and a stand-in in tests. */
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Saves what a request answered to a file, and throws unless all of it came and it matches the checksum given.
 * Progress is told as it starts and about every 1% after that; its total is 0 when nothing says how much is coming.
 */
export async function saveDownload(
  response: Response,
  file: string,
  expected: {size?: number; sha256?: string} = {},
  onProgress: (received: number, total: number) => void = () => {},
): Promise<void> {
  if (!response.ok || !response.body) {
    throw new Error(
      t('The download failed ({status}).', {status: response.status}),
    );
  }
  const length = Number(response.headers.get('content-length')) || undefined;
  const size = expected.size ?? length;
  const total = length ?? expected.size ?? 0;
  const hash = createHash('sha256');
  const out = createWriteStream(file);
  const reader = response.body.getReader();
  let received = 0;
  let reported = 0;
  onProgress(received, total);
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) {
        break;
      }
      hash.update(value);
      received += value.byteLength;
      if (!out.write(value)) {
        await once(out, 'drain');
      }
      // About every 1% is plenty for a progress bar.
      if (received - reported > total / 100) {
        reported = received;
        onProgress(received, total);
      }
    }
  } finally {
    out.end();
    await once(out, 'close');
  }
  if (size !== undefined && received !== size) {
    throw new Error(
      t('The download is incomplete ({received} of {size} bytes).', {
        received,
        size,
      }),
    );
  }
  if (
    expected.sha256 !== undefined &&
    hash.digest('hex') !== expected.sha256.toLowerCase()
  ) {
    throw new Error(t("The download doesn't match the release's checksum."));
  }
}
