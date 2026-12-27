// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A part of the vendored page drawn by React in a page a person presses: for what a part keeps in its own state and
 * shows only after a press, which drawing to text (`designSystem.ts`) cannot reach.
 *
 * @remarks
 * A tree of elements holding just what React asks of a browser's: there is no layout, no style and no focus in it. Load
 * the design system first, for its browser is the one this page is added to.
 */
import * as React from 'react';
import type { ReactElement } from 'react';
import { inViewersLook, type LookHost } from '../src/presentation/viewersLook.ts';

/** What React listens to a press with. */
type Listener = (event: object) => void;

/** The document every element here belongs to, as React asks for it. */
const page = {
  ...{ nodeType: 9, nodeName: '#document', activeElement: null, defaultView: null },
  createElement: (name: string) => new Piece(name),
  createElementNS: (_space: string, name: string) => new Piece(name),
  createTextNode: (text: string) => new Piece('#text', text),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};

/** An element, or a piece of text, of the page. */
class Piece {
  readonly nodeName: string;
  readonly tagName: string;
  readonly nodeType: number;
  readonly ownerDocument = page;
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly style = { setProperty: () => undefined, removeProperty: () => undefined };
  readonly listeners: Listener[] = [];
  nodeValue: string;
  /** What a reader calls it; empty when it is read by its words. */
  label = '';
  parentNode: Piece | null = null;
  childNodes: Piece[] = [];

  /** An element of this name; `#text` with its words. */
  constructor(name: string, words = '') {
    this.nodeName = name.toUpperCase();
    this.tagName = this.nodeName;
    this.nodeType = name === '#text' ? 3 : 1;
    this.nodeValue = words;
  }

  /** The words in it, as a person reads them. */
  get textContent(): string {
    return this.nodeValue + this.childNodes.map((child) => child.textContent).join('');
  }

  /** Its words, in place of all it holds. */
  set textContent(words: string) {
    this.childNodes = words === '' ? [] : [new Piece('#text', words)];
  }

  /** Put a piece last. */
  appendChild(child: Piece): Piece {
    return this.insertBefore(child, null);
  }

  /** Put a piece before another of its own; last with none. */
  insertBefore(child: Piece, next: Piece | null): Piece {
    child.parentNode?.removeChild(child);
    child.parentNode = this;
    this.childNodes.splice(next === null ? this.childNodes.length : this.childNodes.indexOf(next), 0, child);
    return child;
  }

  /** Take a piece out. */
  removeChild(child: Piece): Piece {
    this.childNodes = this.childNodes.filter((held) => held !== child);
    child.parentNode = null;
    return child;
  }

  /** React listens on the page's root for every press in it. */
  addEventListener(kind: string, listener: Listener): void {
    if (kind === 'click') this.listeners.push(listener);
  }

  /** Of its attributes only its name for a reader is kept, which a button with no words is pressed by. */
  setAttribute(name: string, value: string): void {
    if (name === 'aria-label') this.label = value;
  }

  /** Attributes show nothing here. */
  removeAttribute(): void {
    return undefined;
  }

  /** The buttons in it, whatever is asked for: the design looks for nothing else. */
  querySelectorAll(): Piece[] {
    return this.childNodes.flatMap((child) => [
      ...(child.nodeName === 'BUTTON' ? [child] : []),
      ...child.querySelectorAll(),
    ]);
  }

  /** The first of them. */
  querySelector(): Piece | null {
    return this.querySelectorAll()[0] ?? null;
  }

  /** Whether the piece is in it. */
  contains(piece: Piece): boolean {
    return piece === this || this.childNodes.some((child) => child.contains(piece));
  }

  /** It lies in nothing the design looks for: no window, no menu. */
  closest(): null {
    return null;
  }

  /** No mark or attribute is on it to be found by. */
  matches(): boolean {
    return false;
  }

  /** With no layout it takes no room. */
  getBoundingClientRect(): { readonly height: number; readonly top: number } {
    return { height: 0, top: 0 };
  }

  /** Nothing is painted, so no text on it has a width. */
  getContext(): null {
    return null;
  }

  /** The page keeps no focus. */
  focus(): void {
    return undefined;
  }
}

/** An element that takes whatever the page does to the document itself, and holds nothing. */
const frame = {
  ...{ dataset: {}, style: { setProperty: () => undefined } },
  ...{ setAttribute: () => undefined, removeAttribute: () => undefined },
};

/** Give the browser what the whole page asks of it besides a part: the document's own elements and its history. */
export function stretchBrowser(): void {
  Object.assign(page, { documentElement: frame, body: frame, querySelector: () => null });
  Object.assign(window, { history: { replaceState: () => undefined, pushState: () => undefined } });
}

/** Whether React may draw into it: it holds what React asks of an element. */
function isElement(piece: object): piece is Element {
  return piece instanceof Piece;
}

/** A page that is pressed: drawn anew, pressed on a button by its words or its name, and read. */
interface PressedPage {
  readonly draw: (part: ReactElement) => void;
  /** Press the first button with these words, or called so for a reader, and wait for what comes of it. */
  readonly press: (words: string) => Promise<void>;
  /** Do this and wait until it is drawn. */
  readonly settled: (act: () => Promise<unknown>) => Promise<void>;
  readonly words: () => string;
  /** Take the page away, so nothing on it is drawn any more. */
  readonly leave: () => Promise<void>;
}

/** An empty page to draw parts of this design system into and press, in the language the browser keeps. */
export async function makePressedPage(vikha: LookHost['Vikha']): Promise<PressedPage> {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, document: page });
  Object.assign(window, { document: page, HTMLIFrameElement: class extends Piece {} });
  const { createRoot } = await import('react-dom/client');
  const box = new Piece('div');
  if (!isElement(box)) throw new Error('React has nothing to draw into');
  const root = createRoot(box);
  const look = { document: { documentElement: box }, matchMedia: () => ({ matches: false }), React, Vikha: vikha };
  const settled = (act: () => Promise<unknown>): Promise<void> =>
    React.act(async () => {
      await act();
      await new Promise(setImmediate);
    });
  const press = (words: string): Promise<void> => {
    const target = box.querySelectorAll().find(({ textContent, label }) => textContent === words || label === words);
    if (target === undefined) throw new Error(`No button says «${words}»: ${box.textContent}`);
    return settled(() => {
      for (const listener of box.listeners) listener({ type: 'click', target, button: 0 });
      return Promise.resolve();
    });
  };
  return {
    draw: (part) => {
      root.render(inViewersLook(look, () => part));
    },
    press,
    settled,
    words: () => box.textContent,
    leave: () =>
      settled(() => {
        root.unmount();
        return Promise.resolve();
      }),
  };
}
