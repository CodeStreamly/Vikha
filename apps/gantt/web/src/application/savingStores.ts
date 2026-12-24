// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where what GanttApp saves besides the settings is kept. */
import type { CostsStore, DecisionsStore, PaymentsStore } from './ports.ts';
import type { ProfileStore } from './profile.ts';
import type { ProjectsStore } from './projects.ts';

/** The stores: the money, the decisions about the problems, what the projects are called, the viewer's name and photo. */
export interface SavingStores {
  readonly money: PaymentsStore & CostsStore;
  readonly decisions: DecisionsStore;
  readonly projects: ProjectsStore;
  readonly profile: ProfileStore;
}
