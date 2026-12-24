import assert from 'node:assert/strict';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {READER_SCHEME, ReaderStore} from '../src/main/reader.ts';
import {
  isZipArchive,
  readSlidesSnapshot,
  type SlidesConversionResult,
  type SlidesConverter,
} from '../src/main/slides.ts';
import type {SlidesEngine} from '../src/shared/protocol.ts';

/** A ZIP as far as Trivium reads a .pptx itself: its first and last records, with `text` between them. */
function sampleDeck(text: string): Uint8Array {
  const start = [0x50, 0x4b, 0x03, 0x04];
  const end = [0x50, 0x4b, 0x05, 0x06, ...new Array<number>(18).fill(0)];
  return new Uint8Array([...start, ...new TextEncoder().encode(text), ...end]);
}

/** The presentation the slides page at `url` would draw. */
async function deckAt(store: ReaderStore, url = ''): Promise<Uint8Array> {
  const response = await store.respond(new Request(new URL('deck.js', url)));
  const data = /^var DECK = '([^']*)';$/.exec(await response.text())?.[1];
  assert.ok(data, 'the page has a presentation');
  return new Uint8Array(Buffer.from(data, 'base64'));
}

function makeTempDir(): {dir: string; cleanup: () => void} {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'trivium-ppt-')));
  return {dir, cleanup: () => rmSync(dir, {recursive: true, force: true})};
}

const NO_CONVERTER: SlidesConverter = {
  detect: () => Promise.resolve(undefined),
  convert: () => Promise.reject(new Error('No converter')),
};

interface DeferredConversion {
  ext: '.pptx' | '.ppt';
  signal: AbortSignal;
  resolve: (result: SlidesConversionResult) => void;
  reject: (error: Error) => void;
}

function mockConverter(engine: SlidesEngine = 'libreoffice'): {
  converter: SlidesConverter;
  pending: DeferredConversion[];
} {
  const pending: DeferredConversion[] = [];
  const converter: SlidesConverter = {
    detect: () => Promise.resolve(engine),
    convert(_bytes, ext, signal) {
      return new Promise<SlidesConversionResult>((resolve, reject) => {
        pending.push({ext, signal, resolve, reject});
      });
    },
  };
  return {converter, pending};
}

void test('ReaderStore previews .pptx without any external converter and keeps the file unlocked for edits', async () => {
  const {dir, cleanup} = makeTempDir();
  const viewer = join(dir, 'viewer.js');
  writeFileSync(viewer, '// the viewer');
  const store = new ReaderStore(() => {}, {
    slidesConverter: NO_CONVERTER,
    slidesViewer: viewer,
  });
  try {
    const deckPath = join(dir, 'deck.pptx');
    writeFileSync(deckPath, sampleDeck('Version One'));

    const opened = await store.open(deckPath, dir, 'deck.pptx');
    assert.equal(opened.kind, 'slides');
    assert.equal(opened.slides?.renderer, 'builtin');
    assert.equal(opened.slides?.updating, false);
    assert.ok(opened.url);

    const htmlRes = await store.respond(new Request(opened.url));
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('Content-Type') ?? '', /^text\/html/);
    assert.deepEqual(
      await deckAt(store, opened.url),
      sampleDeck('Version One'),
    );
    const viewerRes = await store.respond(
      new Request(new URL('viewer.js', opened.url)),
    );
    assert.equal(await viewerRes.text(), '// the viewer');

    // The page runs only what Trivium serves beside it, not the project's scripts, and reaches no network.
    const policy = htmlRes.headers.get('Content-Security-Policy') ?? '';
    assert.match(policy, /^default-src 'none';/);
    assert.ok(
      policy.includes(
        `script-src ${READER_SCHEME}://${opened.id}/_slides/; style-src`,
      ),
    );
    assert.doesNotMatch(policy, /connect-src|https?:/);

    // Simulate an AI tool overwriting the original .pptx while preview is open.
    writeFileSync(deckPath, sampleDeck('Version Two Revised'));
    const reloaded = await store.reload(opened.id);
    assert.notEqual(reloaded.url, opened.url);
    assert.ok(reloaded.url);
    assert.deepEqual(
      await deckAt(store, reloaded.url),
      sampleDeck('Version Two Revised'),
    );

    // A .ppt without a converter says what to do with it.
    const legacyPath = join(dir, 'old.ppt');
    writeFileSync(legacyPath, new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));
    const legacy = await store.open(legacyPath, dir, 'old.ppt');
    assert.equal(legacy.kind, 'slides');
    assert.equal(legacy.url, undefined);
    assert.match(legacy.slides?.problem ?? '', /save it as \.pptx/);

    store.close(opened.id);
    const afterClose = await store.respond(new Request(reloaded.url));
    assert.equal(afterClose.status, 404);
  } finally {
    store.dispose();
    cleanup();
  }
});

void test('ReaderStore upgrades .pptx to high-fidelity PDF and applies latest-wins during concurrent AI edits', async () => {
  const {dir, cleanup} = makeTempDir();
  const changes: string[] = [];
  const {converter, pending} = mockConverter('libreoffice');
  const store = new ReaderStore(id => changes.push(id), {
    slidesConverter: converter,
  });

  try {
    const deckPath = join(dir, 'pitch.pptx');
    writeFileSync(deckPath, sampleDeck('Draft 1'));

    // Opening returns instant built-in preview while PDF renders in the background.
    const opened = await store.open(deckPath, dir, 'pitch.pptx');
    assert.equal(opened.slides?.renderer, 'builtin');
    assert.equal(opened.slides?.updating, true);
    assert.equal(opened.slides?.engine, 'libreoffice');
    assert.equal(pending.length, 1);

    const pdfOne = new TextEncoder().encode('%PDF-1.4 draft-1');
    pending[0].resolve({pdf: pdfOne, engine: 'libreoffice'});
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(changes, [opened.id]);

    // Reloading after onChange returns the upgraded PDF without re-running conversion.
    const upgraded = await store.reload(opened.id);
    assert.equal(upgraded.slides?.renderer, 'pdf');
    assert.equal(upgraded.slides?.updating, false);
    assert.ok(upgraded.url);
    assert.equal(pending.length, 1);
    const pdfRes = await store.respond(new Request(upgraded.url));
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('Content-Type'), 'application/pdf');
    assert.equal(await pdfRes.text(), '%PDF-1.4 draft-1');

    // AI writes Draft 2: keeps Draft 1 PDF visible while converting Draft 2.
    writeFileSync(deckPath, sampleDeck('Draft 2 longer text'));
    const updating = await store.reload(opened.id);
    assert.equal(updating.slides?.renderer, 'pdf');
    assert.equal(updating.slides?.updating, true);
    assert.equal(updating.url, upgraded.url);
    assert.equal(pending.length, 2);
    assert.equal(pending[1].signal.aborted, false);

    // Before Draft 2 finishes, AI writes Draft 3: Draft 2 is aborted (latest-wins).
    writeFileSync(deckPath, sampleDeck('Draft 3 even longer content here'));
    await store.reload(opened.id);
    assert.equal(pending.length, 3);
    assert.equal(pending[1].signal.aborted, true);
    assert.equal(pending[2].signal.aborted, false);

    const pdfThree = new TextEncoder().encode('%PDF-1.4 draft-3');
    pending[2].resolve({pdf: pdfThree, engine: 'libreoffice'});
    await new Promise(resolve => setImmediate(resolve));

    const finalView = await store.reload(opened.id);
    assert.equal(finalView.slides?.renderer, 'pdf');
    assert.equal(finalView.slides?.updating, false);
    assert.ok(finalView.url);
    assert.equal(
      await (await store.respond(new Request(finalView.url))).text(),
      '%PDF-1.4 draft-3',
    );
  } finally {
    store.dispose();
    cleanup();
  }
});

void test('ReaderStore falls back cleanly to fresh built-in slides when PDF conversion fails, and aborts on close', async () => {
  const {dir, cleanup} = makeTempDir();
  const changes: string[] = [];
  const {converter, pending} = mockConverter('powerpoint');
  const store = new ReaderStore(id => changes.push(id), {
    slidesConverter: converter,
  });

  try {
    const deckPath = join(dir, 'deck.pptx');
    writeFileSync(deckPath, sampleDeck('Initial'));

    const opened = await store.open(deckPath, dir, 'deck.pptx');
    assert.equal(pending.length, 1);
    pending[0].resolve({
      pdf: new TextEncoder().encode('%PDF-1.4 v1'),
      engine: 'powerpoint',
    });
    await new Promise(resolve => setImmediate(resolve));
    const pdfView = await store.reload(opened.id);
    assert.equal(pdfView.slides?.renderer, 'pdf');

    // AI edits the file, then conversion fails: must fall back to built-in HTML of the NEW content.
    writeFileSync(deckPath, sampleDeck('Fresh Content After Failure'));
    await store.reload(opened.id);
    assert.equal(pending.length, 2);
    pending[1].reject(new Error('COM failure'));
    await new Promise(resolve => setImmediate(resolve));

    const fallback = await store.reload(opened.id);
    assert.equal(fallback.slides?.renderer, 'builtin');
    assert.equal(fallback.slides?.updating, false);
    assert.ok(fallback.url);
    assert.deepEqual(
      await deckAt(store, fallback.url),
      sampleDeck('Fresh Content After Failure'),
    );

    // Closing while a conversion is in flight aborts the converter signal.
    writeFileSync(deckPath, sampleDeck('Will Be Closed Mid-Flight'));
    await store.reload(opened.id);
    assert.equal(pending.length, 3);
    store.close(opened.id);
    assert.equal(pending[2].signal.aborted, true);
  } finally {
    store.dispose();
    cleanup();
  }
});

void test('readSlidesSnapshot retries while a .pptx is still being written and succeeds once flushed', async () => {
  const {dir, cleanup} = makeTempDir();
  try {
    const deckPath = join(dir, 'streaming.pptx');
    const valid = sampleDeck('Complete');
    // Start with a truncated half-written ZIP.
    writeFileSync(deckPath, valid.subarray(0, 8));
    setTimeout(() => {
      writeFileSync(deckPath, valid);
    }, 30);

    const bytes = await readSlidesSnapshot(deckPath, true, [25, 50, 80]);
    assert.equal(isZipArchive(bytes), true);
    assert.deepEqual(bytes, valid);
  } finally {
    cleanup();
  }
});
