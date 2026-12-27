// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where what GanttApp saves besides the settings is kept, all of it at the page's own server: the plan's and the viewer's own. */
import type { SavingStores } from '../application/savingStores.ts';
import { httpDecisions } from './httpDecisions.ts';
import { httpOwnTasks } from './httpOwnTasks.ts';
import { httpPayments } from './httpPayments.ts';
import { httpPersonCards } from './httpPersonCards.ts';
import type { FetchPicture } from './httpProfile.ts';
import { httpProjects } from './httpProjects.ts';
import { httpTimeOff } from './httpTimeOff.ts';
import { httpViewer } from './httpViewer.ts';
import { httpWork } from './httpWork.ts';
import { randomId } from './randomId.ts';
import type { Fetch } from './serverAnswer.ts';

/** The stores over HTTP. */
export function httpKept(fetchFn: Fetch<'GET' | 'POST' | 'PUT'> & FetchPicture): SavingStores {
  return {
    money: httpPayments(fetchFn),
    decisions: httpDecisions(fetchFn),
    tasks: httpOwnTasks(fetchFn, randomId),
    projects: httpProjects(fetchFn),
    timeOff: httpTimeOff(fetchFn),
    cards: httpPersonCards(fetchFn),
    work: httpWork(fetchFn),
    ...httpViewer(fetchFn),
  };
}
