// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The notes a member keeps on people for themself.
 *
 * @security a note - read and written only by the address its author signs in with: it is on no plan, in no file and in
 *   no agent's answer, and neither the person it is on nor the workspace's owner is told of it
 */
import { isPersonReached } from '../domain/seen.ts';
import { RefusedError } from '../domain/recording.ts';
import { viewerOf, type Asker, type AuthoredCopy, type SavingAsker } from './author.ts';
import { NotFoundError } from './money.ts';
import { planToSave } from './planAsked.ts';
import type { Clock, NotesStore, PersonNote } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** The longest note. */
const MAX_NOTE = 5000;

/** What notes are kept with: the copy that knows who asks, the plan as last built, the clock and the store. */
export interface NoteSources {
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
  readonly clock: Pick<Clock, 'minute'>;
  readonly notes: NotesStore;
}

/** The address the one asking signs in with, a copy's owner by the owner's; null where neither is known. */
function accountOf(copy: AuthoredCopy, { email }: Asker): string | null {
  return (email ?? copy.held()?.settings.owner)?.toLowerCase() ?? null;
}

/** The notes the one asking keeps, by the person each is on. */
export async function ownNotes(
  { copy, notes }: Pick<NoteSources, 'copy' | 'notes'>,
  asker: Asker,
): Promise<Readonly<Record<string, PersonNote>>> {
  const author = accountOf(copy, asker);
  return author === null ? {} : notes.of(author);
}

/**
 * Keep the one asking's note on this person; returns it as kept, null for an empty one, which is no note any more.
 *
 * @throws NotFoundError for a person whose records they are not sent; RefusedError for a note too long, or when nobody knows who asks.
 */
export async function keepNote(
  { plans, copy, clock, notes }: NoteSources,
  { person, text }: { readonly person: string; readonly text: string },
  asker: SavingAsker,
): Promise<PersonNote | null> {
  const { built, saver } = await planToSave(plans, asker);
  if (!isPersonReached(built.plan, await viewerOf(copy, saver), person)) throw new NotFoundError(person);
  const author = accountOf(copy, asker);
  if (author === null) throw new RefusedError('sign in to keep a note');
  const note = text.trim();
  if (note.length > MAX_NOTE) throw new RefusedError(`a note is up to ${String(MAX_NOTE)} characters`);
  const kept = note === '' ? null : { text: note, at: clock.minute() };
  await notes.keep(author, person, kept);
  return kept;
}
