// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the projects: one made, in Vikha or of the tracker's, the tracker's to pick from, and one changed, by the use cases, the rules and the history of
 * the page.
 *
 * @remarks
 * A change names only the fields it changes and is made over the project as the plan holds it then, so an agent sends no
 * version of what it read.
 *
 * @security every save - who may make a project is judged by the person the client acts for, as on the page, and its
 *   author is that person; only the workspace's key names another
 */
import { z } from 'zod';
import type { AskedAgain, SavingAsker } from '../application/author.ts';
import { heldClock } from '../application/copyParts.ts';
import type { NamingAsked } from '../domain/changingProjects.ts';
import type { ProjectShown } from '../domain/projectShown.ts';
import { RefusedError } from '../domain/recording.ts';
import { PROJECT_NAMED } from '../domain/needs.ts';
import { refusedFor, type Caller, type Hints } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf } from './agentReach.ts';
import { AUTHOR, projectSaid, signed } from './agentRecords.ts';
import { ADDS, READS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import { MAKERS_ONLY } from './rights.ts';
import type { Services } from './services.ts';
import { PROJECT_KEY } from './workspaceBodies.ts';

/** The hints of the tool that makes a project. */
const MAKING: Hints = { ...ADDS, openWorldHint: true };

/** The hints of the one that lists the tracker's. */
const LISTING: Hints = { ...READS, openWorldHint: true };

/** The names a project had. */
const FORMER = z
  .array(z.string())
  .describe('Other names it had or is known by, all of them, in place of those it has: records under them are its own');

/** A project to make. */
const CREATE = z.strictObject({
  name: z.string().exactOptional().describe('What it is called; left out only with tracker: as the tracker calls it'),
  tracker: PROJECT_KEY.exactOptional().describe(
    'The key of the tracker’s project its tasks and dates come from, one of read_tracker_projects that is not taken; ' +
      'left out: its tasks are kept in Vikha',
  ),
  code: z
    .string()
    .nullable()
    .default(null)
    .describe(
      'Its key, which its tasks are numbered by (HS: HS-1, HS-2): 2 to 10 Latin letters and digits, a letter first; ' +
        'null or left out: made from the name. With tracker: a short code, the tracker’s key when left out',
    ),
  formerNames: FORMER.default([]),
  start: z.iso.date().exactOptional().describe('The day it starts; left out: today. Never with tracker'),
  deadline: z.iso
    .date()
    .nullable()
    .default(null)
    .describe('The day it is due; null or left out: not agreed yet. Never with tracker'),
  ...AUTHOR,
});

/** Why a project of the tracker's takes no days. */
const TRACKERS_DAYS = 'The dates of a project of the tracker come from there: leave start and deadline out';

/** A project to change. */
const CHANGE = z.strictObject({
  project: z.string().min(1).max(200).describe('The project, by its id, its name, its code or a former name'),
  name: z.string().exactOptional(),
  code: z
    .string()
    .nullable()
    .exactOptional()
    .describe(
      'Its short code. Of a project kept in Vikha, the key of its tasks: another one numbers them all anew, each still ' +
        'found by the keys it had, and it cannot be taken away. Of a tracker’s, 1 to 10 letters and digits; null: none',
    ),
  formerNames: FORMER.exactOptional(),
  start: z.iso.date().exactOptional().describe('The day it starts'),
  deadline: z.iso.date().nullable().exactOptional().describe('The day it is due; null: not agreed yet'),
  ...AUTHOR,
});

/**
 * Whom the caller acts for, who makes projects.
 *
 * @throws RefusedError when they do not.
 */
function makerOf(caller: Caller): SavingAsker {
  if (!caller.rights.may('plan', 'create')) throw new RefusedError(MAKERS_ONLY);
  return askerOf(caller);
}

/**
 * The same asked again once the tracker has answered; a caller the tool with these hints refuses by then is refused.
 *
 * @throws RefusedError then, and what asking the caller again and {@link makerOf} throw.
 */
function makerAgain(caller: Caller, hints: Hints): AskedAgain<SavingAsker> {
  return async () => {
    const now = await caller.again();
    const refused = refusedFor({ hints }, now);
    if (refused !== null) throw new RefusedError(refused);
    return makerOf(now);
  };
}

/** Make the project said: of the tracker's when its key is, else in Vikha, from today when no start is. */
async function create(services: Services, sent: z.infer<typeof CREATE>, caller: Caller): Promise<ProjectShown> {
  const maker = makerOf(caller);
  const { by, comment, start, deadline, tracker: key, name = '', ...said } = sent;
  const change = await signed(services, caller, { action: 'project.add', by, comment });
  if (key === undefined) {
    const from = start ?? heldClock(services.workspace).today();
    return services.projects.add(maker, { ...said, name, start: from, deadline }, change);
  }
  if (start !== undefined || deadline !== null) throw new RefusedError(TRACKERS_DAYS);
  return services.trackerProjects.pick(makerAgain(caller, MAKING), { ...said, name, key }, change);
}

/** Change the fields said of the project. */
async function change(services: Services, sent: z.infer<typeof CHANGE>, caller: Caller): Promise<ProjectShown> {
  const { by, comment, project: called, ...said } = sent;
  const asked: NamingAsked = said;
  if (Object.keys(said).length === 0) throw new RefusedError('Name at least one field to change');
  const { rights, heldStill } = caller;
  const id = await projectSaid(services, called, caller);
  const held = (await services.plan.last()).plan.projects.find((one) => one.id === id && rights.sees(id));
  if (held === undefined) throw new RefusedError(`No project «${called}» among those that may be seen`);
  const line = await signed(services, caller, { action: 'project.edit', by, comment });
  return services.projects.change({ id: held.id, seen: held.log?.length ?? 0, rights, heldStill }, asked, line);
}

/** The tools of the projects. */
export const PROJECTS: readonly Registering[] = [
  tool({
    ...{ name: 'create_project', title: 'Make a project' },
    hints: MAKING,
    input: CREATE,
    description:
      'Makes a project and answers with it: one whose tasks are kept in Vikha, for which only name is needed, or one ' +
      'of the connected tracker’s, for which only tracker is: it is only read, and its tasks come with the first ' +
      'pull, which starts by itself. Making one is for whoever may make projects in the workspace.',
    run: async (services, sent, caller) => ({ project: await create(services, sent, caller) }),
  }),
  tool({
    ...{ name: 'read_tracker_projects', title: 'Read the tracker’s projects' },
    description:
      'The projects the connected tracker shows the workspace’s account, to make one of with create_project: the key ' +
      'and the name of each, and whether it is taken already, with the project that has it where the person sees ' +
      'that one. For whoever may make projects in the workspace.',
    hints: LISTING,
    input: z.object({}),
    run: (services, _sent, caller) => {
      makerOf(caller);
      return services.trackerProjects.list(makerAgain(caller, LISTING));
    },
  }),
  tool({
    ...{ name: 'change_project', title: 'Change a project', hints: CHANGES, need: PROJECT_NAMED, input: CHANGE },
    description:
      'Changes the fields named of a project and leaves the others as they are. Each change is a line of its ' +
      'history, with who made it, when and why. A name it leaves stays among its former names. Only a project whose ' +
      'tasks are kept in Vikha has a start and a deadline of its own.',
    run: async (services, sent, caller) => ({ project: await change(services, sent, caller) }),
  }),
];
