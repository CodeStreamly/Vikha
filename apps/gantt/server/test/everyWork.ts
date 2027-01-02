// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Every kind of change the page and an agent both make, in the workspace of `test/oneRight.ts`. */
import { moneyWorks, peopleWorks, plannedWorks, type Named } from './changingWorks.ts';
import { rankingWorks } from './rankingWorks.ts';
import { broughtWorks, paymentWorks } from './standingWorks.ts';

/** Each kind once: of the plan and its lists, of the money, of the people. */
export const everyWork = (): readonly Named[] => [
  ...[...plannedWorks(), ...rankingWorks()],
  ...[...moneyWorks(), ...paymentWorks(), ...broughtWorks(), ...peopleWorks()],
];
