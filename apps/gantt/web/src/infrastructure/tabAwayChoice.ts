// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The choice of an AI client's workspaces kept in this tab over a sign-in (`application/awayChoice.ts`), as text. */
import { isWaitOver, type AwayChoice, type AwayStore, type Came, type ChosenPlace } from '../application/awayChoice.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { rightsOf } from './clientPlaces.ts';
import { everyOf, fieldOf, textOf } from './serverAnswer.ts';

/** The name it is kept under. */
const KEY = 'vikha.awayChoice';

/** A workspace chosen; null when the value names none with its rights. */
function chosenOf(value: unknown): ChosenPlace | null {
  const id = textOf(value, 'id');
  const rights = rightsOf(value);
  return id !== null && rights !== null ? { id, rights } : null;
}

/** How the sign-in ended; null when the value does not tell. */
function cameOf(value: unknown): Came | null {
  const hasSignedIn = fieldOf(value, 'hasSignedIn');
  if (typeof hasSignedIn !== 'boolean') return null;
  return { hasSignedIn, email: textOf(value, 'email'), workspace: textOf(value, 'workspace') };
}

/** The choice; null when the value is none, as one an older page kept may be. */
function choiceOf(value: unknown): AwayChoice | null {
  const page = textOf(value, 'page');
  const live = everyOf(fieldOf(value, 'live'), (id) => (typeof id === 'string' ? id : null));
  const chosen = everyOf(fieldOf(value, 'chosen'), chosenOf);
  if (page === null || live === null || chosen === null) return null;
  const at = { workspace: textOf(value, 'workspace'), asked: textOf(value, 'asked'), client: textOf(value, 'client') };
  return { page, ...at, live, chosen, came: cameOf(fieldOf(value, 'came')) };
}

/** The choice as text, with when it was kept. */
function textFor(choice: AwayChoice, at: Date): string {
  return JSON.stringify({ at: at.getTime(), ...choice });
}

/**
 * The choice this text keeps; null for one that waited too long by now.
 *
 * @throws Error when it is no choice.
 */
function keptIn(text: string, now: Date): AwayChoice | null {
  const kept: unknown = JSON.parse(text);
  const [at, choice] = [fieldOf(kept, 'at'), choiceOf(kept)];
  if (typeof at !== 'number' || choice === null) throw new Error('The choice kept in this tab cannot be read');
  return isWaitOver(at, now.getTime()) ? null : choice;
}

/** What keeping a choice needs of the page: its clock, and where one that cannot be read is reported. */
interface TabDeps {
  readonly clock: () => Date;
  readonly reporter: ErrorReporter;
}

/** The choice kept in this tab; taken, it is let go first, so one that cannot be read never waits for the next load. */
export function tabAwayChoice(
  tab: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  { clock, reporter }: TabDeps,
): AwayStore {
  return {
    keep: (choice) => {
      tab.setItem(KEY, textFor(choice, clock()));
    },
    take: () => {
      const text = tab.getItem(KEY);
      tab.removeItem(KEY);
      if (text === null) return null;
      try {
        return keptIn(text, clock());
      } catch (error: unknown) {
        reporter.report(error, { action: 'read the choice kept over a sign-in' });
        return null;
      }
    },
  };
}
