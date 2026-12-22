import {useEffect, useRef, useState} from 'react';
import {attempt, trivium} from './store.ts';

/** Close a menu when a click or keyboard focus leaves its trigger and panel. */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) {
      return;
    }
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        !root.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('mousedown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);
  return {open, setOpen, root};
}

/** Copies text; `copied` is true for a moment once it is on the clipboard, so the button can say so. */
export function useCopy() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = (text: string) =>
    void attempt(() => trivium.copyText(text).then(() => true)).then(
      ok => ok && setCopied(true),
    );
  return {copied, copy};
}

/** Current time, refreshed on an interval. Pass 0 to stop ticking. */
export function useNow(intervalMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!intervalMs) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
