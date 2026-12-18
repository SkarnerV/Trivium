import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {isBoardFile, parseCanvas} from '../src/main/canvas.ts';
import {READER_SCHEME, ReaderStore, readerKind} from '../src/main/reader.ts';
import {
  canvasBounds,
  canvasWrites,
  fitCanvas,
} from '../src/renderer/preview.ts';
import {CANVAS_FILE, type Run, type Step} from '../src/shared/protocol.ts';

const CART = {x: 0, y: 0, w: 1440, h: 900, title: 'Cart'};

void test('canvas.json and name.canvas.json are canvases, other JSON is text', () => {
  const text = new TextEncoder().encode('{}');
  assert.equal(readerKind('canvas.json', text), 'canvas');
  assert.equal(
    readerKind(join('design', 'cart', 'canvas.json'), text),
    'canvas',
  );
  assert.equal(readerKind('checkout.canvas.json', text), 'canvas');
  assert.equal(readerKind('mycanvas.json', text), 'text');
  assert.equal(readerKind('package.json', text), 'text');
  assert.ok(CANVAS_FILE.test('C:\\work\\Canvas.JSON'));
});

void test('boards are laid out in the order given, then as listed', () => {
  const parsed = parseCanvas(
    JSON.stringify({
      title: 'Checkout',
      boards: {
        'cart.html': CART,
        'pay.html': {x: 1520, y: 0, w: 390, h: 844},
      },
      order: ['pay.html', 'gone.html'],
    }),
  );
  assert.ok(!('problem' in parsed));
  assert.equal(parsed.title, 'Checkout');
  assert.deepEqual(
    parsed.boards.map(board => [board.file, board.title]),
    [
      ['pay.html', 'pay.html'],
      ['cart.html', 'Cart'],
    ],
  );
});

void test('boards and notes that do not fit the format are left out', () => {
  const parsed = parseCanvas(
    JSON.stringify({
      boards: {
        'cart.html': CART,
        'cart.png': CART,
        '../secret.html': CART,
        '/etc/page.html': CART,
        'C:/page.html': CART,
        'sub\\page.html': CART,
        'flat.html': {...CART, h: 0},
        'huge.html': {...CART, w: 100_000},
        'nowhere.html': {...CART, x: 'left'},
        'pages/pay.html': {x: -200, y: 40, w: 390, h: 844},
      },
      notes: {
        t1: {x: 0, y: -300, text: 'Checkout', kind: 'title1', maxW: 1440},
        n1: {x: 0, y: 1000, text: 'Totals stay in view'},
        empty: {x: 0, y: 0, text: '  '},
        lost: {text: 'Where?'},
      },
    }),
  );
  assert.ok(!('problem' in parsed));
  assert.deepEqual(
    parsed.boards.map(board => board.file),
    ['cart.html', 'pages/pay.html'],
  );
  assert.deepEqual(parsed.notes, [
    {x: 0, y: -300, text: 'Checkout', heading: true, maxW: 1440},
    {x: 0, y: 1000, text: 'Totals stay in view', heading: false},
  ]);
});

void test('a canvas that is not JSON, or has no boards, says why', () => {
  assert.ok('problem' in parseCanvas('{"boards": '));
  assert.ok('problem' in parseCanvas('[]'));
  assert.ok('problem' in parseCanvas('{"boards": []}'));
  assert.deepEqual(parseCanvas('{"boards": {}}'), {boards: [], notes: []});
});

void test('a board names a page inside its canvas folder', () => {
  assert.equal(isBoardFile('cart.html'), true);
  assert.equal(isBoardFile('pages/cart.htm'), true);
  assert.equal(isBoardFile('pages/../../cart.html'), false);
  assert.equal(isBoardFile('pages//cart.html'), false);
  assert.equal(isBoardFile('cart.html\0.png'), false);
  assert.equal(isBoardFile('cart.svg'), false);
});

void test('an open canvas lists its boards with their own addresses and reloads when one changes', async () => {
  const root = realpathSync.native(
    mkdtempSync(join(tmpdir(), 'trivium-canvas-')),
  );
  const folder = join(root, 'design', 'checkout');
  mkdirSync(folder, {recursive: true});
  writeFileSync(join(folder, 'cart.html'), '<h1>Cart</h1>');
  writeFileSync(
    join(folder, 'canvas.json'),
    JSON.stringify({
      boards: {
        'cart.html': CART,
        'pay.html': {x: 1520, y: 0, w: 390, h: 844, title: 'Pay'},
      },
    }),
  );
  const changed: string[] = [];
  const store = new ReaderStore(id => changed.push(id));
  try {
    const file = await store.open(
      join(folder, 'canvas.json'),
      root,
      'design/checkout/canvas.json',
    );
    assert.equal(file.kind, 'canvas');
    assert.match(file.text ?? '', /boards/);
    const [cart, pay] = file.canvas?.boards ?? [];
    assert.ok(cart && pay);
    assert.equal(cart.path, join(folder, 'cart.html'));
    assert.equal(cart.missing, false);
    assert.equal(pay.missing, true);
    assert.match(
      cart.url,
      new RegExp(
        `^${READER_SCHEME}://${file.id}/design/checkout/cart\\.html\\?v=\\d+$`,
      ),
    );
    const served = await store.respond(new Request(cart.url));
    assert.equal(served.status, 200);
    assert.equal(await served.text(), '<h1>Cart</h1>');

    // A board's file changing tells the panel, though canvas.json itself is the same.
    writeFileSync(join(folder, 'pay.html'), '<h1>Pay</h1>');
    const deadline = Date.now() + 3000;
    while (!changed.includes(file.id) && Date.now() < deadline) {
      await new Promise(done => setTimeout(done, 50));
    }
    assert.ok(changed.includes(file.id));
    const again = await store.reload(file.id);
    assert.equal(again.canvas?.boards[1]?.missing, false);
  } finally {
    store.dispose();
    rmSync(root, {recursive: true, force: true});
  }
});

void test('a canvas that cannot be read opens with its problem and its source', async () => {
  const root = realpathSync.native(
    mkdtempSync(join(tmpdir(), 'trivium-canvas-')),
  );
  writeFileSync(join(root, 'canvas.json'), '{"boards": ');
  const store = new ReaderStore(() => {});
  try {
    const file = await store.open(
      join(root, 'canvas.json'),
      root,
      'canvas.json',
    );
    assert.equal(file.kind, 'canvas');
    assert.equal(file.canvas, undefined);
    assert.ok(file.problem);
    assert.equal(file.text, '{"boards": ');
  } finally {
    store.dispose();
    rmSync(root, {recursive: true, force: true});
  }
});

void test('a canvas fits its frame centred, never past actual size', () => {
  const board = {
    file: 'cart.html',
    path: '',
    url: '',
    missing: false,
    title: 'Cart',
  };
  const box = canvasBounds({
    boards: [
      {...board, x: 0, y: 0, w: 1000, h: 500},
      {...board, x: 1100, y: 100, w: 400, h: 800},
    ],
    notes: [{x: -100, y: -200, text: 'Checkout', heading: true, maxW: 600}],
  });
  // The heading reaches up from its point, so the canvas starts above it.
  assert.deepEqual(box, {left: -100, top: -264, right: 1500, bottom: 900});

  const view = fitCanvas(box, 840, 640, 20, 0.02);
  assert.equal(view.scale, 0.5);
  // The canvas's left edge lands at the margin, its top centred.
  assert.equal(view.x + box.left * view.scale, 20);
  assert.equal(view.y + box.top * view.scale, (640 - 1164 * 0.5) / 2);

  const small = fitCanvas(
    {left: 0, top: 0, right: 100, bottom: 50},
    800,
    600,
    20,
    0.02,
  );
  assert.equal(small.scale, 1);
  assert.equal(fitCanvas(box, 10, 10, 20, 0.02).scale, 0.02);
});

const writeStep = (
  id: string,
  target: string,
  status: Step['status'],
): Step => ({
  id,
  tool: 'write',
  target,
  meta: '',
  tone: 'add',
  status,
});

const runOf = (steps: Step[]): Run => ({
  id: 'r1',
  prompt: '',
  steps,
  answer: '',
  status: 'running',
});

void test('a canvas opens once its write is done, and only then', () => {
  const running = runOf([
    writeStep('s1', 'design/cart/canvas.json', 'running'),
  ]);
  const done = runOf([writeStep('s1', 'design/cart/canvas.json', 'done')]);
  assert.deepEqual(canvasWrites(undefined, running), []);
  assert.deepEqual(canvasWrites(running, done), ['design/cart/canvas.json']);
  // The same run seen again after more steps: the canvas was opened already.
  const more = runOf([
    ...done.steps,
    writeStep('s2', 'design/cart/cart.html', 'done'),
  ]);
  assert.deepEqual(canvasWrites(done, more), []);
});

void test('only finished writes of canvas files open', () => {
  const run = runOf([
    writeStep('s1', 'design/cart/cart.html', 'done'),
    writeStep('s2', 'package.json', 'done'),
    writeStep('s3', 'design/x/canvas.json', 'error'),
    {...writeStep('s4', 'design/y/canvas.json', 'done'), tool: 'edit'},
    writeStep('s5', 'checkout.canvas.json', 'done'),
  ]);
  assert.deepEqual(canvasWrites(undefined, run), ['checkout.canvas.json']);
});
