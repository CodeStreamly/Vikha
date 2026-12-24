// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The window a calendar's account is chosen in (#427): opened empty, sent to the service's page, over once this copy's
 * page in it says so or the person left it, and that page's own part.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lettingIn, sayCameBack } from '../../../src/presentation/accountWindow.ts';
import { makeDrawnPage, openDesignSystem } from '../../designSystem.ts';
import { settled } from '../../following.ts';
import { makeOffered } from '../../settingUp.ts';

const design = await openDesignSystem();

/** Where the service asks the person. */
const PAGE = 'https://calendar.example/ask';

/** The channels of one browser: what is said in one page is heard in the others, and each end written to `steps`. */
function makeChannels(steps: string[]) {
  const heard = new Map<string, () => void>();
  return class {
    readonly #name: string;

    constructor(name: string) {
      this.#name = name;
    }

    addEventListener(_type: 'message', listener: () => void): void {
      heard.set(this.#name, listener);
    }

    postMessage(said: string): void {
      steps.push(`say ${said}`);
      heard.get(this.#name)?.();
    }

    close(): void {
      steps.push('hang up');
    }
  };
}

/** A page whose person connects a calendar: its window worked by hand, whether the person is at the page, its clock. */
function makeConnecting(isBlocked = false) {
  const steps: string[] = [];
  const timers = new Map<number, () => void>();
  const opened = { closed: false, location: { href: '' }, close: () => void steps.push('close') };
  const page = { isAt: false };
  const at = {
    BroadcastChannel: makeChannels(steps),
    document: { hasFocus: () => page.isAt },
    open: (url: string, target: string, features: string) => {
      steps.push(`open ${url}${target} ${features}`);
      return isBlocked ? null : opened;
    },
    setInterval: (work: () => void, ms: number) => {
      timers.set(ms, work);
      return ms;
    },
    clearInterval: (timer: number) => void timers.delete(timer),
  };
  const accounts = { begin: () => Promise.resolve(PAGE), offered: () => Promise.resolve(makeOffered()) };
  const tick = async (): Promise<void> => {
    timers.get(1000)?.();
    await settled();
  };
  return { at, steps, timers, opened, page, tick, connect: lettingIn(at, accounts) };
}

/** Whether the promise has settled by now. */
async function isOver(promise: Promise<unknown>): Promise<boolean> {
  const pending = Symbol('pending');
  return (await Promise.race([promise, settled().then(() => pending)])) !== pending;
}

void test('AC1: the window opens empty at once, then shows the service’s page', async () => {
  const { steps, opened, connect } = makeConnecting();
  void connect();
  const atClick = [...steps];
  await settled();
  assert.deepEqual([atClick, opened.location.href], [['open _blank popup,width=520,height=680'], PAGE]);
});

void test('AC1: this copy’s page in the window says the account answered, and what it offers comes', async () => {
  const { at, steps, timers, connect } = makeConnecting();
  const connecting = connect();
  await settled();
  new at.BroadcastChannel('vikha-calendar').postMessage('back');
  assert.deepEqual(await connecting, makeOffered());
  assert.deepEqual([steps.slice(1), timers.size], [['say back', 'hang up', 'close'], 0]);
});

void test('AC1: a window that reads as closed is left only once the person is back at the page, at two looks in a row', async () => {
  const { opened, page, tick, connect } = makeConnecting();
  const connecting = connect();
  await settled();
  opened.closed = true;
  await tick();
  await tick();
  page.isAt = true;
  await tick();
  page.isAt = false;
  await tick();
  page.isAt = true;
  await tick();
  const isOverEarly = await isOver(connecting);
  await tick();
  assert.deepEqual([isOverEarly, await isOver(connecting)], [false, true]);
});

void test('AC1: a person at the page with the window still open is waited for', async () => {
  const { page, tick, connect } = makeConnecting();
  const connecting = connect();
  await settled();
  page.isAt = true;
  await tick();
  await tick();
  await tick();
  assert.equal(await isOver(connecting), false);
});

void test('AC1: a window the browser holds back is told to the person', async () => {
  await assert.rejects(makeConnecting(true).connect(), /The browser did not open the window/u);
});

/** The page the account comes back to, drawn for a person who reads in this language: its words, what it did, its tones. */
function cameBack(lang: string): readonly [string[], string[], string[]] {
  const [steps, page]: [string[], ReturnType<typeof makeDrawnPage>] = [[], makeDrawnPage(design, lang)];
  sayCameBack({ ...page.window, BroadcastChannel: makeChannels(steps), close: () => void steps.push('close') });
  return [page.words(), steps, page.tones()];
}

void test('AC1: the page the account comes back to says so as good news, closes itself, and tells in the person’s language where to go', () => {
  const [[english, steps, tones], [ukrainian]] = [cameBack('en'), cameBack('uk')];
  assert.deepEqual([english, steps, tones], [['Done: go back to Vikha'], ['say back', 'hang up', 'close'], ['good']]);
  assert.notDeepEqual(ukrainian, english);
});
