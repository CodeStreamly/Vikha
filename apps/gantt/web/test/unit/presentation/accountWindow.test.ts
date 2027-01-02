// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page a calendar's account comes back to (#427): what it says, tells the page that opened it, and its own end. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sayCameBack } from '../../../src/presentation/accountWindow.ts';
import { makeDrawnPage, openDesignSystem } from '../../designSystem.ts';

const design = await openDesignSystem();

/** The channels of one browser: what is said over one and its end are written to `steps`. */
function makeChannels(steps: string[]) {
  return class {
    postMessage(said: string): void {
      steps.push(`say ${said}`);
    }

    close(): void {
      steps.push('hang up');
    }
  };
}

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
