// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp saves through the server besides the settings: money, procurements, what the projects are called, what is
 * decided about the problems, the time off, people's cards, and the viewer's own name and photo.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { saveCost } from '../application/costs.ts';
import { saveDecision } from '../application/decisions.ts';
import { officialRate, savePayment } from '../application/payments.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { ProfileKeeper } from '../application/profile.ts';
import { saveProject } from '../application/projects.ts';
import type { SavingStores } from '../application/savingStores.ts';

/** Where each is kept, and where a failure to read a rate goes. */
interface SavingDeps extends Omit<SavingStores, 'notes'> {
  readonly reporter: ErrorReporter;
}

/** The callbacks GanttApp saves through. */
export type SavingProps = Required<
  Pick<
    GanttAppProps,
    | 'onPaymentSave'
    | 'getRate'
    | 'onCostSave'
    | 'onProjectSave'
    | 'onProblemSave'
    | 'onMarkSave'
    | 'onTimeOffSave'
    | 'onPersonSave'
    | 'onProfileSave'
  >
>;

/** Why the answer «Not agreed» about a milestone's day is not saved. */
const NOT_KEPT = 'Vikha does not keep this answer yet';

/**
 * GanttApp's callbacks over these stores.
 *
 * @knownIssue scope - who may change a plan is offered «Not agreed» about a milestone with no day, which Vikha does not
 * keep yet (#553): it is refused with that reason
 */
export function savingProps(deps: SavingDeps): SavingProps {
  const { money, decisions, projects, timeOff, cards, profile, reporter } = deps;
  const own = new ProfileKeeper(profile);
  return {
    onPaymentSave: (payment, change) => savePayment(money, payment, change),
    getRate: officialRate(money, reporter),
    onCostSave: (cost, change) => saveCost(money, cost, change),
    onProjectSave: (project, change) => saveProject(projects, project, change),
    onProblemSave: (about, change) => saveDecision(decisions, about, change),
    onMarkSave: (said, change) => ('keys' in said ? Promise.reject(new Error(NOT_KEPT)) : decisions.mark(said, change)),
    onTimeOffSave: (off, change) => timeOff.save(off, change),
    onPersonSave: (person, change) => cards.save(person, change),
    onProfileSave: (person, patch) => own.save(person, patch),
  };
}

/** Only what GanttApp saves through, of everything the page is made from. */
export function savedThrough(deps: SavingProps): SavingProps {
  const { onPaymentSave, getRate, onCostSave, onProjectSave, ...told } = deps;
  const { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave } = told;
  const own = { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave };
  return { onPaymentSave, getRate, onCostSave, onProjectSave, ...own };
}
