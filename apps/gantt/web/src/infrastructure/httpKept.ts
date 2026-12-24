// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where what GanttApp saves besides the settings is kept, all of it at the page's own server. */
import type { SavingStores } from '../application/savingStores.ts';
import { httpDecisions } from './httpDecisions.ts';
import { httpNotes } from './httpNotes.ts';
import { httpPayments } from './httpPayments.ts';
import { httpPersonCards } from './httpPersonCards.ts';
import { httpProfile, type FetchPicture } from './httpProfile.ts';
import { httpProjects } from './httpProjects.ts';
import { httpTimeOff } from './httpTimeOff.ts';
import type { Fetch } from './serverAnswer.ts';

/** The stores over HTTP. */
export function httpKept(fetchFn: Fetch<'GET' | 'POST' | 'PUT'> & FetchPicture): SavingStores {
  return {
    money: httpPayments(fetchFn),
    decisions: httpDecisions(fetchFn),
    projects: httpProjects(fetchFn),
    timeOff: httpTimeOff(fetchFn),
    cards: httpPersonCards(fetchFn),
    notes: httpNotes(fetchFn),
    profile: httpProfile(fetchFn),
  };
}
