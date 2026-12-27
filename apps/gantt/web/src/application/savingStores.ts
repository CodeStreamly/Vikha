// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where what GanttApp saves besides the settings is kept. */
import type { NotesStore } from './notes.ts';
import type { OwnTasksStore } from './ownTasks.ts';
import type { CardsStore } from './personCards.ts';
import type { CostsStore, DecisionsStore, PaymentsStore } from './ports.ts';
import type { ProfileStore } from './profile.ts';
import type { ProjectsStore } from './projects.ts';
import type { TimeOffStore } from './timeOff.ts';
import type { WorkStore } from './work.ts';

/**
 * The stores: the money, the decisions about the problems, what the projects are called, the time off, people's cards, the
 * viewer's notes on them, the viewer's name and photo, the statuses and types of the tasks, the tasks kept in Vikha.
 */
export interface SavingStores {
  readonly money: PaymentsStore & CostsStore;
  readonly decisions: DecisionsStore;
  readonly projects: ProjectsStore;
  readonly timeOff: TimeOffStore;
  readonly cards: CardsStore;
  readonly notes: NotesStore;
  readonly profile: ProfileStore;
  readonly work: WorkStore;
  readonly tasks: OwnTasksStore;
}
