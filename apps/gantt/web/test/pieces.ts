// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The elements of the page a test presses (`pressing.ts`): just what React and the design system ask of a browser's.
 *
 * @remarks
 * React listens with a function handed the event.
 */

type Listener = (event: object) => void;

/**
 * The document every element here belongs to, as React asks for it: by `oninput` it knows that typing is told.
 *
 * @remarks
 * Nothing is found in it as a whole: no bar covers its lower edge, and no piece is told of by another's id.
 */
export const page = {
  ...{ nodeType: 9, nodeName: '#document', activeElement: null, defaultView: null, oninput: null },
  createElement: (name: string): Piece => new Piece(name),
  createElementNS: (_space: string, name: string): Piece => new Piece(name),
  createTextNode: (text: string): Piece => new Piece('#text', text),
  addEventListener: (): void => undefined,
  removeEventListener: (): void => undefined,
  querySelectorAll: (): Piece[] => [],
  getElementById: (): null => null,
};

/** What a person does to the page that React is told of. */
export type Kind = 'click' | 'submit' | 'input';

/** An element, or a piece of text, of the page. */
class Piece {
  readonly nodeName: string;
  readonly tagName: string;
  readonly nodeType: number;
  readonly ownerDocument = page;
  readonly namespaceURI = 'http://www.w3.org/1999/xhtml';
  readonly style = { setProperty: (): void => undefined, removeProperty: (): void => undefined };
  /** Nothing is painted, so the marks of its look are taken and kept nowhere. */
  readonly classList = { add: (): void => undefined, remove: (): void => undefined };
  readonly listeners: Record<Kind, Listener[]> = { click: [], submit: [], input: [] };
  nodeValue: string;
  /** Of its attributes only those it is found and pressed by. */
  readonly attributes = new Map<string, string>();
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

  /** React listens on the page's root for everything done in it. */
  addEventListener(kind: string, listener: Listener): void {
    if (kind === 'click' || kind === 'submit' || kind === 'input') this.listeners[kind].push(listener);
  }

  /** A part that leaves the page stops listening to what this page never tells: how a box is scrolled. */
  removeEventListener(): void {
    return undefined;
  }

  /** Its name for a reader, its own id and its type are kept. */
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  /** An attribute it was given; null without. */
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  /** What a reader calls it; empty when it is read by its words. */
  get label(): string {
    return this.attributes.get('aria-label') ?? '';
  }

  /** The first piece at or under it that is so. */
  find(isIt: (piece: Piece) => boolean): Piece | null {
    if (isIt(this)) return this;
    for (const child of this.childNodes) {
      const found = child.find(isIt);
      if (found !== null) return found;
    }
    return null;
  }

  /** The nearest piece over it of this name. */
  over(name: string): Piece | null {
    return this.parentNode?.nodeName === name ? this.parentNode : (this.parentNode?.over(name) ?? null);
  }

  /** It has the attribute no more. */
  removeAttribute(name: string): void {
    this.attributes.delete(name);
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

  /** All of it is in sight. */
  scrollIntoView(): void {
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

/** What the design system takes a frame of the page to be: none of the elements here is one. */
export const NO_FRAME = class extends Piece {};

/** An empty element to draw into. */
export function makeBox(): Piece {
  return new Piece('div');
}

/** Whether React may draw into it: it holds what React asks of an element. */
export function isElement(piece: object): piece is Element {
  return piece instanceof Piece;
}
