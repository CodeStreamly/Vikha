// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A part of the vendored page drawn by React in a page a person presses: for what a part keeps in its own state and
 * shows only after a press, which drawing to text (`designSystem.ts`) cannot reach.
 *
 * @remarks
 * A tree of elements (`pieces.ts`) holding just what React asks of a browser's: there is no layout, no style and no focus in it. Load
 * the design system first, for its browser is the one this page is added to.
 */
import * as React from 'react';
import type { ReactElement } from 'react';
import { inViewersLook, type LookHost } from '../src/presentation/viewersLook.ts';
import { isElement, makeBox, NO_FRAME, page, type Kind } from './pieces.ts';

export { stretchBrowser } from './pieces.ts';

/** An element of the page. */
type Piece = ReturnType<typeof makeBox>;

/** The boxes to tick in it, in their order. */
function boxesIn(piece: Piece): Piece[] {
  return piece.childNodes.flatMap((child) => [...(child.nodeName === 'INPUT' ? [child] : []), ...boxesIn(child)]);
}

/** Whether a box is ticked, as React keeps it. */
function isTicked(box: Piece): boolean {
  return 'checked' in box && box.checked === true;
}

/** What a box is called: by the piece it names, else by the words it stands in. */
function nameOf(whole: Piece, box: Piece): string {
  const by = box.attributes.get('aria-labelledby');
  const named = by === undefined ? box.over('LABEL') : whole.find(({ attributes }) => attributes.get('id') === by);
  return named?.textContent ?? '';
}

/** The field called so: the one the label with these words is for, else the one that says so itself. */
function fieldOf(whole: Piece, name: string): Piece {
  const label = whole.find(({ nodeName, textContent }) => nodeName === 'LABEL' && textContent === name);
  const field =
    label === null
      ? whole.find((piece) => piece.nodeName === 'INPUT' && piece.label === name)
      : whole.find(({ attributes }) => attributes.get('id') === label.getAttribute('for'));
  if (field === null) throw new Error(`No field is called «${name}»: ${whole.textContent}`);
  return field;
}

/** A page that is pressed: drawn anew, pressed on a button by its words or its name, and read. */
export interface PressedPage {
  readonly draw: (part: ReactElement) => void;
  /**
   * Press the first button with these words, or called so for a reader, in the part of the page called `within`, and wait
   * for what comes of it; one that sends a form sends it.
   */
  readonly press: (words: string, within?: string) => Promise<void>;
  /** Tick the box called so, or take its tick off, and wait for what comes of it. */
  readonly tick: (name: string) => Promise<void>;
  /** Write these words into the field called so, in place of its own, and wait for what comes of it. */
  readonly write: (name: string, words: string) => Promise<void>;
  /** The boxes to tick, each with its name, `*` after a ticked one. */
  readonly boxes: () => string[];
  /** Do this and wait until it is drawn. */
  readonly settled: (act: () => Promise<unknown>) => Promise<void>;
  readonly words: () => string;
  /** Take the page away, so nothing on it is drawn any more. */
  readonly leave: () => Promise<void>;
}

/** What a person does on the page drawn in this box, each waited for as `settled` does. */
function actsOn(box: Piece, settled: PressedPage['settled']): Pick<PressedPage, 'press' | 'tick' | 'write' | 'boxes'> {
  const send = (kind: Kind, target: Piece): Promise<void> =>
    settled(() => {
      for (const listener of box.listeners[kind])
        listener({ type: kind, target, button: 0, preventDefault: () => null });
      return Promise.resolve();
    });
  const press = async (words: string, within?: string): Promise<void> => {
    const part = within === undefined ? box : box.find(({ label }) => label === within);
    const target = part?.querySelectorAll().find(({ textContent, label }) => textContent === words || label === words);
    if (target === undefined) throw new Error(`No button says «${words}»: ${box.textContent}`);
    const form = target.attributes.get('type') === 'submit' ? target.over('FORM') : null;
    await (form === null ? send('click', target) : send('submit', form));
  };
  const tick = async (name: string): Promise<void> => {
    const target = boxesIn(box).find((found) => nameOf(box, found) === name);
    if (target === undefined) throw new Error(`No box is called «${name}»: ${box.textContent}`);
    Object.assign(target, { checked: !isTicked(target) });
    await send('click', target);
  };
  return {
    press,
    tick,
    write: (name, words) => send('input', Object.assign(fieldOf(box, name), { value: words })),
    boxes: () => boxesIn(box).map((found) => `${nameOf(box, found)}${isTicked(found) ? '*' : ''}`),
  };
}

/** An empty page to draw parts of this design system into and press, in the language the browser keeps. */
export async function makePressedPage(vikha: LookHost['Vikha']): Promise<PressedPage> {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, document: page });
  Object.assign(window, { document: page, HTMLIFrameElement: NO_FRAME });
  const { createRoot } = await import('react-dom/client');
  const box = makeBox();
  if (!isElement(box)) throw new Error('React has nothing to draw into');
  const root = createRoot(box);
  const look = { document: { documentElement: box }, matchMedia: () => ({ matches: false }), React, Vikha: vikha };
  const settled = (act: () => Promise<unknown>): Promise<void> =>
    React.act(async () => {
      await act();
      await new Promise(setImmediate);
    });
  return {
    draw: (part) => {
      root.render(inViewersLook(look, () => part));
    },
    ...actsOn(box, settled),
    settled,
    words: () => box.textContent,
    leave: () =>
      settled(() => {
        root.unmount();
        return Promise.resolve();
      }),
  };
}
