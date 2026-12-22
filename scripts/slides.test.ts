import assert from 'node:assert/strict';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {deflateRawSync} from 'node:zlib';
import {extractZip, isZipArchive, renderPptx} from '../src/main/pptx.ts';
import {READER_SCHEME, ReaderStore} from '../src/main/reader.ts';
import {
  readSlidesSnapshot,
  type SlidesConversionResult,
  type SlidesConverter,
} from '../src/main/slides.ts';
import type {SlidesEngine} from '../src/shared/protocol.ts';

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Builds a valid ZIP buffer (mix of stored and deflated entries) for synthetic .pptx test decks. */
function buildZip(
  files: Record<string, string | Uint8Array>,
  deflate = true,
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name);
    const raw = typeof content === 'string' ? encoder.encode(content) : content;
    const compressed = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const method = deflate ? 8 : 0;
    const checksum = crc32(raw);

    const local = new Uint8Array(30 + nameBytes.length + compressed.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, compressed.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(compressed, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, compressed.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);

    offset += local.length;
  }

  const cdSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centralParts.length, true);
  ev.setUint16(10, centralParts.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const output = new Uint8Array(total);
  let cursor = 0;
  for (const part of [...localParts, ...centralParts, eocd]) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}

const TINY_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52,
]);

function sampleDeck(
  title = 'Quarterly Plan',
  secondTitle = 'Metrics',
): Uint8Array {
  return buildZip({
    'ppt/presentation.xml': `<?xml version="1.0" encoding="UTF-8"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
    <p:sldId id="257" r:id="rId1"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
</p:presentation>`,
    'ppt/_rels/presentation.xml.rels': `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`,
    'ppt/theme/theme1.xml': `<?xml version="1.0" encoding="UTF-8"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <a:themeElements>
    <a:clrScheme name="Custom">
      <a:dk1><a:srgbClr val="102030"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:accent1><a:srgbClr val="0055FF"/></a:accent1>
    </a:clrScheme>
    <a:fontScheme name="Custom">
      <a:majorFont><a:latin typeface="Inter"/></a:majorFont>
      <a:minorFont><a:latin typeface="Inter"/></a:minorFont>
    </a:fontScheme>
  </a:themeElements>
</a:theme>`,
    'ppt/slideLayouts/slideLayout1.xml': `<?xml version="1.0" encoding="UTF-8"?>
<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="274638"/><a:ext cx="11277600" cy="1143000"/></a:xfrm></p:spPr>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sldLayout>`,
    'ppt/slides/slide2.xml': `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:schemeClr val="lt1"/></a:solidFill></p:bgPr></p:bg>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
        <p:spPr/>
        <p:txBody>
          <a:bodyPr/>
          <a:p>
            <a:pPr algn="ctr"/>
            <a:r><a:rPr sz="4000" b="1"><a:solidFill><a:schemeClr val="accent1"/></a:solidFill></a:rPr><a:t>${title} &lt;script&gt;alert(1)&lt;/script&gt;</a:t></a:r>
          </a:p>
        </p:txBody>
      </p:sp>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="3" name="Logo" descr="Brand mark"/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill>
        <p:spPr><a:xfrm><a:off x="900000" y="2000000"/><a:ext cx="2000000" cy="1500000"/></a:xfrm></p:spPr>
      </p:pic>
      <p:grpSp>
        <p:grpSpPr><a:xfrm><a:off x="4000000" y="2000000"/><a:ext cx="6000000" cy="2000000"/><a:chOff x="0" y="0"/><a:chExt cx="6000000" cy="2000000"/></a:xfrm></p:grpSpPr>
        <p:sp>
          <p:nvSpPr><p:cNvPr id="4" name="Bullets"/><p:nvPr/></p:nvSpPr>
          <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="6000000" cy="2000000"/></a:xfrm></p:spPr>
          <p:txBody>
            <a:bodyPr/>
            <a:p><a:pPr><a:buChar char="•"/></a:pPr><a:r><a:t>Ship non-locking preview</a:t></a:r></a:p>
            <a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>Keep editing unlocked</a:t></a:r></a:p>
          </p:txBody>
        </p:sp>
      </p:grpSp>
    </p:spTree>
  </p:cSld>
</p:sld>`,
    'ppt/slides/_rels/slide2.xml.rels': `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/>
  <Relationship Id="rIdNotes" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/>
</Relationships>`,
    'ppt/notesSlides/notesSlide1.xml': `<?xml version="1.0" encoding="UTF-8"?>
<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="Notes"/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
      <p:txBody><a:p><a:r><a:t>Remember to mention live reload.</a:t></a:r></a:p></p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:notes>`,
    'ppt/slides/slide1.xml': `<?xml version="1.0" encoding="UTF-8"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Heading"/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="500000" y="400000"/><a:ext cx="8000000" cy="800000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:p><a:r><a:t>${secondTitle}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:graphicFrame>
        <p:nvGraphicFramePr><p:cNvPr id="5" name="Table 1"/></p:nvGraphicFramePr>
        <p:xfrm><a:off x="500000" y="1500000"/><a:ext cx="9000000" cy="2500000"/></p:xfrm>
        <a:graphic><a:graphicData>
          <a:tbl>
            <a:tblGrid><a:gridCol w="4500000"/><a:gridCol w="4500000"/></a:tblGrid>
            <a:tr h="800000">
              <a:tc gridSpan="2"><a:txBody><a:p><a:r><a:t>Summary</a:t></a:r></a:p></a:txBody><a:tcPr><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:tcPr></a:tc>
              <a:tc hMerge="1"/>
            </a:tr>
            <a:tr h="800000">
              <a:tc><a:txBody><a:p><a:r><a:t>Latency</a:t></a:r></a:p></a:txBody></a:tc>
              <a:tc><a:txBody><a:p><a:r><a:t>18ms</a:t></a:r></a:p></a:txBody></a:tc>
            </a:tr>
          </a:tbl>
        </a:graphicData></a:graphic>
      </p:graphicFrame>
    </p:spTree>
  </p:cSld>
</p:sld>`,
    'ppt/media/logo.png': TINY_PNG,
  });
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

void test('extractZip unpacks stored and deflated entries and rejects truncated archives', () => {
  const stored = buildZip({'hello.txt': 'world'}, false);
  assert.equal(isZipArchive(stored), true);
  assert.equal(
    new TextDecoder().decode(extractZip(stored).get('hello.txt')),
    'world',
  );

  const deflated = buildZip({'nested/data.xml': '<ok/>'}, true);
  assert.equal(isZipArchive(deflated), true);
  assert.equal(
    new TextDecoder().decode(extractZip(deflated).get('nested/data.xml')),
    '<ok/>',
  );

  const truncated = deflated.subarray(0, deflated.length - 10);
  assert.equal(isZipArchive(truncated), false);
  assert.throws(() => extractZip(truncated), /end-of-central-directory/i);
});

void test('renderPptx honours presentation slide order, layout placeholders, media, tables, notes and escapes HTML', () => {
  const rendered = renderPptx(sampleDeck());
  assert.equal(rendered.slideCount, 2);
  assert.equal(rendered.media.size, 1);

  const firstIdx = rendered.html.indexOf('Quarterly Plan');
  const secondIdx = rendered.html.indexOf('Metrics');
  assert.ok(firstIdx > 0 && secondIdx > firstIdx);

  // Script tags inside slide text must be escaped, never emitted raw.
  assert.ok(!rendered.html.includes('<script>alert(1)</script>'));
  assert.ok(rendered.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  // Theme accent color, bullets, embedded image, table colspan, and speaker notes are rendered.
  assert.ok(rendered.html.includes('#0055ff'));
  assert.ok(rendered.html.includes('Ship non-locking preview'));
  assert.ok(rendered.html.includes('1. '));
  assert.ok(rendered.html.includes('src="media/asset-1.png"'));
  assert.ok(rendered.html.includes('colspan="2"'));
  assert.ok(rendered.html.includes('Latency'));
  assert.ok(rendered.html.includes('Remember to mention live reload.'));
});

void test('ReaderStore previews .pptx without any external converter and keeps the file unlocked for edits', async () => {
  const {dir, cleanup} = makeTempDir();
  const store = new ReaderStore(() => {}, {slidesConverter: NO_CONVERTER});
  try {
    const deckPath = join(dir, 'deck.pptx');
    writeFileSync(deckPath, sampleDeck('Version One'));

    const opened = await store.open(deckPath, dir, 'deck.pptx');
    assert.equal(opened.kind, 'slides');
    assert.equal(opened.slides?.renderer, 'builtin');
    assert.equal(opened.slides?.updating, false);
    assert.equal(opened.slides?.count, 2);
    assert.ok(opened.url);

    const htmlRes = await store.respond(new Request(opened.url));
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('Content-Type') ?? '', /^text\/html/);
    assert.match(
      htmlRes.headers.get('Content-Security-Policy') ?? '',
      /script-src 'none'/,
    );
    const body = await htmlRes.text();
    assert.ok(body.includes('Version One'));

    const imgRes = await store.respond(
      new Request(`${READER_SCHEME}://${opened.id}/_slides/media/asset-1.png`),
    );
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('Content-Type'), 'image/png');

    // Simulate an AI tool overwriting the original .pptx while preview is open.
    writeFileSync(deckPath, sampleDeck('Version Two Revised'));
    const reloaded = await store.reload(opened.id);
    assert.notEqual(reloaded.url, opened.url);
    assert.ok(reloaded.url);
    const updatedHtml = await (
      await store.respond(new Request(reloaded.url))
    ).text();
    assert.ok(updatedHtml.includes('Version Two Revised'));

    // Legacy .ppt without a converter explains how to enable preview.
    const legacyPath = join(dir, 'old.ppt');
    writeFileSync(legacyPath, new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]));
    const legacy = await store.open(legacyPath, dir, 'old.ppt');
    assert.equal(legacy.kind, 'slides');
    assert.equal(legacy.url, undefined);
    assert.match(legacy.slides?.problem ?? '', /LibreOffice/i);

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
    const html = await (await store.respond(new Request(fallback.url))).text();
    assert.ok(html.includes('Fresh Content After Failure'));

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
    writeFileSync(deckPath, valid.subarray(0, 32));
    setTimeout(() => {
      writeFileSync(deckPath, valid);
    }, 30);

    const bytes = await readSlidesSnapshot(deckPath, true, [25, 50, 80]);
    assert.equal(isZipArchive(bytes), true);
    assert.equal(renderPptx(bytes).slideCount, 2);
  } finally {
    cleanup();
  }
});
