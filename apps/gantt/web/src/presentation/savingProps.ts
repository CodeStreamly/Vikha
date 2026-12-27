// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp saves through the server besides the settings: money, procurements, what the projects are called, what is
 * decided about the problems, the time off, people's cards, the viewer's own name and photo, the statuses and types of
 * the tasks, and the tasks kept in Vikha.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { saveCost } from '../application/costs.ts';
import { saveDecision } from '../application/decisions.ts';
import type { OwnTasksKeeper } from '../application/ownTasks.ts';
import { officialRate, savePayment } from '../application/payments.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { ProfileKeeper } from '../application/profile.ts';
import { saveProject } from '../application/projects.ts';
import type { SavingStores } from '../application/savingStores.ts';
import type { WorkKeeper } from '../application/work.ts';

/** Where each is kept, and where a failure to read a rate goes. */
interface SavingDeps extends Omit<SavingStores, 'notes' | 'work' | 'tasks'> {
  readonly work: Pick<WorkKeeper, 'save' | 'idsKept'>;
  readonly tasks: Pick<OwnTasksKeeper, 'save'>;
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
    | 'onWorkSave'
    | 'onItemSave'
  >
>;

/** GanttApp's callbacks over these stores. */
export function savingProps(deps: SavingDeps): SavingProps {
  const { money, decisions, projects, timeOff, cards, profile, work, tasks, reporter } = deps;
  const own = new ProfileKeeper(profile);
  return {
    onPaymentSave: (payment, change) => savePayment(money, payment, change),
    getRate: officialRate(money, reporter),
    onCostSave: (cost, change) => saveCost(money, cost, change),
    onProjectSave: (project, change) => saveProject(projects, project, change),
    onProblemSave: (about, change) => saveDecision(decisions, about, change),
    onMarkSave: (said, change) => decisions.mark(said, change),
    onTimeOffSave: (off, change) => timeOff.save(off, change),
    onPersonSave: (person, change) => cards.save(person, change),
    onProfileSave: (person, patch) => own.save(person, patch),
    onWorkSave: (lists, change) => work.save(lists, change),
    onItemSave: (task, change) => tasks.save(work.idsKept(task), change),
  };
}

/** Only what GanttApp saves through, of everything the page is made from. */
export function savedThrough(deps: SavingProps): SavingProps {
  const { onPaymentSave, getRate, onCostSave, onProjectSave, ...told } = deps;
  const { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave, onWorkSave, onItemSave } = told;
  const own = { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave, onWorkSave, onItemSave };
  return { onPaymentSave, getRate, onCostSave, onProjectSave, ...own };
}
