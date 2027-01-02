// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What GanttApp saves through the server besides the settings: money, procurements, what the projects are called, what is
 * decided about the problems, the time off, people's cards, the viewer's own name and photo, the statuses and types of
 * the tasks, the tasks kept in Vikha and the links between them.
 */
import type { GanttAppProps, JiraProjectList } from '../../../design-system/index.d.ts';
import { saveCost } from '../application/costs.ts';
import { saveDecision } from '../application/decisions.ts';
import type { OwnTasksKeeper } from '../application/ownTasks.ts';
import { officialRate, savePayment } from '../application/payments.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { ProfileKeeper } from '../application/profile.ts';
import { saveProject, type ProjectsStore } from '../application/projects.ts';
import type { SavingStores } from '../application/savingStores.ts';
import { saveTimeOff } from '../application/timeOff.ts';
import type { WorkKeeper } from '../application/work.ts';

/** Where each is kept, and where a failure to read a rate goes. */
interface SavingDeps extends Omit<SavingStores, 'notes' | 'work' | 'tasks'> {
  readonly work: Pick<WorkKeeper, 'save'>;
  readonly tasks: Pick<OwnTasksKeeper, 'save' | 'saveLink'>;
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
    | 'onJiraProjects'
    | 'onProblemSave'
    | 'onMarkSave'
    | 'onTimeOffSave'
    | 'onPersonSave'
    | 'onProfileSave'
    | 'onWorkSave'
    | 'onItemSave'
    | 'onLinkSave'
  >
>;

/** The tracker's projects as the window of a new project lists them. */
async function offeredBy(projects: ProjectsStore, signal: AbortSignal): Promise<JiraProjectList> {
  const { account, projects: listed } = await projects.offered(signal);
  return { account, projects: [...listed] };
}

/** GanttApp's callbacks over these stores. */
export function savingProps(deps: SavingDeps): SavingProps {
  const { money, decisions, projects, timeOff, cards, profile, work, tasks, reporter } = deps;
  const own = new ProfileKeeper(profile);
  return {
    onPaymentSave: (payment, change) => savePayment(money, payment, change),
    getRate: officialRate(money, reporter),
    onCostSave: (cost, change) => saveCost(money, cost, change),
    onProjectSave: (project, change) => saveProject(projects, project, change),
    onJiraProjects: ({ signal }) => offeredBy(projects, signal),
    onProblemSave: (about, change) => saveDecision(decisions, about, change),
    onMarkSave: (said, change) => decisions.mark(said, change),
    onTimeOffSave: (off, change) => saveTimeOff(timeOff, off, change),
    onPersonSave: (person, change) => cards.save(person, change),
    onProfileSave: (person, patch) => own.save(person, patch),
    onWorkSave: (lists, change) => work.save(lists, change),
    onItemSave: (task, change) => tasks.save(task, change),
    onLinkSave: (link, change) => tasks.saveLink(link, change),
  };
}

/** Only what GanttApp saves through, of everything the page is made from. */
export function savedThrough(deps: SavingProps): SavingProps {
  const { onPaymentSave, getRate, onCostSave, onProjectSave, onJiraProjects, ...told } = deps;
  const { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave, ...kept } = told;
  const { onWorkSave, onItemSave, onLinkSave } = kept;
  const own = { onProblemSave, onMarkSave, onTimeOffSave, onPersonSave, onProfileSave };
  const tasks = { onWorkSave, onItemSave, onLinkSave };
  return { onPaymentSave, getRate, onCostSave, onProjectSave, onJiraProjects, ...own, ...tasks };
}
