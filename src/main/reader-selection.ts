import type {WebContents, WebFrameMain} from 'electron';
import type {ReaderSelection} from '../shared/protocol.ts';
import {isPdfViewer, READER_SCHEME, type ReaderStore} from './reader.ts';

// The Preview panel shows pages, presentations and PDFs in frames of another origin, so it can't see what is selected
// in them. The main process can ask the frame.

/** A click clears a selection only once the page has heard of it, which is after the main process has. */
const SETTLE_MS = 50;

const PAGE = '({text: String(getSelection())})';

/** The slides viewer gives each slide a `data-number`. A slide the selection only touches the edge of is left out. */
const SLIDES = `(() => {
  const selection = getSelection();
  const range = selection.rangeCount ? selection.getRangeAt(0) : undefined;
  const picked = slide => {
    if (!range?.intersectsNode(slide)) {
      return false;
    }
    const part = document.createRange();
    part.selectNodeContents(slide);
    if (range.compareBoundaryPoints(Range.START_TO_START, part) > 0) {
      part.setStart(range.startContainer, range.startOffset);
    }
    if (range.compareBoundaryPoints(Range.END_TO_END, part) < 0) {
      part.setEnd(range.endContainer, range.endOffset);
    }
    return Boolean(part.toString().trim());
  };
  return {
    text: String(selection),
    slides: [...document.querySelectorAll('[data-number]')].flatMap(
      (slide, index) => (picked(slide) ? [index + 1] : []),
    ),
  };
})()`;

/** Chromium's viewer draws a PDF in a plugin, whose selection only its own controller knows. */
const PDF = `document
  .querySelector('pdf-viewer')
  .pluginController_.getSelectedText()
  .then(reply => ({text: reply.selectedText}))`;

/** What a frame answered. A page can answer anything, so only text and slide numbers are taken from it. */
export function readAnswer(
  answer: unknown,
): Pick<ReaderSelection, 'text' | 'slides'> {
  if (typeof answer !== 'object' || answer === null) {
    return {text: ''};
  }
  const text =
    'text' in answer && typeof answer.text === 'string'
      ? answer.text.replace(/\r\n?/g, '\n').trim()
      : '';
  const slides =
    'slides' in answer && Array.isArray(answer.slides)
      ? answer.slides.filter(
          (slide): slide is number => Number.isInteger(slide) && slide > 0,
        )
      : [];
  return {text, ...(slides.length ? {slides} : {})};
}

/** The frame the panel opened a file in, when focus is in it or in a frame inside it. */
function focusedReader(contents: WebContents): WebFrameMain | undefined {
  let frame = contents.focusedFrame;
  while (frame?.parent?.parent) {
    frame = frame.parent;
  }
  return frame?.parent && frame.url.startsWith(`${READER_SCHEME}://`)
    ? frame
    : undefined;
}

async function readSelection(
  contents: WebContents,
  reader: ReaderStore,
): Promise<ReaderSelection | undefined> {
  const frame = focusedReader(contents);
  const file = frame && (await reader.fileAt(frame.url));
  if (!file) {
    return undefined;
  }
  const viewer = frame.frames.find(child => isPdfViewer(child.url));
  const script = viewer ? PDF : file.slides ? SLIDES : PAGE;
  const answer: unknown = await (viewer ?? frame).executeJavaScript(script);
  return {id: file.id, rel: file.rel, ...readAnswer(answer)};
}

/** Tells `onSelect` what is selected in a previewed file's frame, each time the mouse or a key is let go in it. */
export function watchReaderSelection(
  contents: WebContents,
  reader: ReaderStore,
  onSelect: (selection: ReaderSelection) => void,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (contents.isDestroyed()) {
        return;
      }
      readSelection(contents, reader).then(
        selection => selection && onSelect(selection),
        () => {
          // A page whose scripts are off can't be asked, nor one that is gone by now. Its source can be mentioned.
        },
      );
    }, SETTLE_MS);
  };
  contents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type === 'mouseUp') {
      look();
    }
  });
  contents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyUp') {
      look();
    }
  });
}
