import {PptxViewer, RECOMMENDED_ZIP_LIMITS} from '@aiden0z/pptx-renderer';
import {SLIDES_FAILED} from '../shared/protocol.ts';

// Runs by itself in the Preview panel's frame for a .pptx, with no network and no way to reach Trivium but the one
// message below.

/** The file in base64, set by deck.js, which the page loads first. */
declare const DECK: string;

async function draw(root: HTMLElement): Promise<void> {
  const file = Uint8Array.from(atob(DECK), char => char.charCodeAt(0));
  const viewer = new PptxViewer(root, {
    zipLimits: RECOMMENDED_ZIP_LIMITS,
    externalMedia: 'block',
    scrollContainer: document.body,
  });
  // The viewer starts over whenever the panel's width changes, so number the new slides and return to the one shown.
  viewer.on('rendercomplete', () => {
    const slides = [...root.children];
    for (const [index, slide] of slides.entries()) {
      slide.setAttribute('data-number', `${index + 1} / ${slides.length}`);
    }
    if (viewer.currentSlideIndex > 0) {
      slides[viewer.currentSlideIndex]?.scrollIntoView();
    }
  });
  await viewer.open(file, {
    // Draws the slides near the ones on screen, with room for all the others from the start.
    listOptions: {windowed: true, batchSize: RECOMMENDED_ZIP_LIMITS.maxEntries},
  });
  if (!viewer.slideCount) {
    throw new Error('No slides.');
  }
}

const root = document.getElementById('deck');
if (root) {
  draw(root).catch((error: unknown) => {
    console.error(error);
    window.parent.postMessage(SLIDES_FAILED, '*');
  });
}
