// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where the viewer's own is kept, at the page's own server: their notes on people, their name and photo.
 *
 * @remarks
 * Theirs alone, so a save goes without the change (who made it, what and why) that every save of the plan's records is
 * posted with.
 */
import type { SavingStores } from '../application/savingStores.ts';
import { httpNotes } from './httpNotes.ts';
import { httpProfile, type FetchPicture } from './httpProfile.ts';
import type { Fetch } from './serverAnswer.ts';

/** The viewer's own stores over HTTP. */
export function httpViewer(fetchFn: Fetch<'GET' | 'PUT'> & FetchPicture): Pick<SavingStores, 'notes' | 'profile'> {
  return { notes: httpNotes(fetchFn), profile: httpProfile(fetchFn) };
}
