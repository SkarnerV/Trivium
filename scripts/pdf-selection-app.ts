import {app, BrowserWindow, protocol, type WebContents} from 'electron';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {
  isPdfViewer,
  isPdfViewerLoad,
  READER_SCHEME,
  ReaderStore,
} from '../src/main/reader.ts';
import {watchReaderSelection} from '../src/main/reader-selection.ts';
import type {ReaderSelection} from '../src/shared/protocol.ts';

// The app pdf-selection.test.mjs runs in Electron. It opens the folder's report.pdf in a frame, as Preview does, in a
// window that never shows, selects all of it and prints what Trivium hears.

const GIVE_UP_MS = 60_000;
const mac = process.platform === 'darwin';
/** Chromium's viewer selects the whole document on Ctrl+A, or ⌘A on macOS. */
const SELECT_ALL = `document.dispatchEvent(
  new KeyboardEvent('keydown', {key: 'a', ctrlKey: ${!mac}, metaKey: ${mac}}),
)`;

const folder = process.argv[2];
app.setPath('userData', join(folder, 'profile'));
// Chromium gives pages that don't show the lowest priority, and on a busy machine they would hardly run.
app.commandLine.appendSwitch('disable-renderer-backgrounding');
protocol.registerSchemesAsPrivileged([
  {
    scheme: READER_SCHEME,
    privileges: {standard: true, secure: true, stream: true},
  },
]);

/** Selects all of the PDF again and again, as the viewer takes a moment to show it. */
async function keepSelecting(contents: WebContents): Promise<never> {
  const end = Date.now() + GIVE_UP_MS;
  while (Date.now() < end) {
    try {
      await contents.executeJavaScript(
        'document.querySelector("iframe").focus()',
      );
      await contents.mainFrame.framesInSubtree
        .find(frame => isPdfViewer(frame.url))
        ?.executeJavaScript(SELECT_ALL);
      contents.sendInputEvent({type: 'keyUp', keyCode: 'Shift'});
    } catch {
      // The viewer replaces its frames as it loads. The next try finds the new ones.
    }
    await delay(250);
  }
  throw new Error(
    "Trivium heard of no text selected in the PDF. If Electron was updated, Chromium's PDF viewer may have changed: see PDF in reader-selection.ts and PDF_VIEWER in reader.ts.",
  );
}

async function selectInPdf(): Promise<ReaderSelection> {
  await app.whenReady();
  const reader = new ReaderStore(() => {});
  protocol.handle(READER_SCHEME, request => reader.respond(request));
  const window = new BrowserWindow({show: false});
  // The app's window has the same guard, which has to let the viewer load its document.
  window.webContents.on('will-frame-navigate', event => {
    if (
      !event.isMainFrame &&
      !event.url.startsWith(`${READER_SCHEME}://`) &&
      !isPdfViewerLoad(event.url, event.frame?.parent?.url)
    ) {
      event.preventDefault();
    }
  });
  const heard = new Promise<ReaderSelection>(resolve => {
    watchReaderSelection(window.webContents, reader, selection => {
      if (selection.text) {
        resolve(selection);
      }
    });
  });
  const file = join(folder, 'report.pdf');
  const {url} = await reader.open(file, folder, 'report.pdf');
  await window.loadURL(`data:text/html,<iframe src="${url}"></iframe>`);
  return Promise.race([heard, keepSelecting(window.webContents)]);
}

selectInPdf().then(
  ({rel, text}) =>
    process.stdout.write(JSON.stringify({rel, text}), () => app.exit()),
  (error: unknown) => {
    console.error(error);
    app.exit(1);
  },
);
