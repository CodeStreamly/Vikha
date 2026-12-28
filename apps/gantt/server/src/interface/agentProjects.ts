// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools of the projects: one made in Vikha and one changed, by the use cases, the rules and the history of
 * the page.
 *
 * @remarks
 * A change names only the fields it changes and is made over the project as the plan holds it then, so an agent sends no
 * version of what it read.
 *
 * @security every save - who may make a project is judged by the person the client acts for, as on the page, and its
 *   author is that person; only the workspace's key names another
 */
import { mayAddProjects } from '@vikha/domain';
import { z } from 'zod';
import { heldClock } from '../application/copyParts.ts';
import type { NamingAsked } from '../domain/changingProjects.ts';
import type { ProjectShown } from '../domain/projectShown.ts';
import { RefusedError } from '../domain/recording.ts';
import { isProjectReached } from '../domain/seen.ts';
import type { Caller, Need } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { askerOf } from './agentReach.ts';
import { AUTHOR, projectSaid, signed } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { CHANGES } from './agentWork.ts';
import { MAKERS_ONLY } from './rights.ts';
import type { Services } from './services.ts';

/** What changing what a project is called needs, as the page's form does. */
const NAMING: Need = { area: 'chart', level: 'edit', orArea: 'settings' };

/** The names a project had. */
const FORMER = z
  .array(z.string())
  .describe('Other names it had or is known by, all of them, in place of those it has: records under them are its own');

/** A project to make. */
const CREATE = z.strictObject({
  name: z.string(),
  code: z
    .string()
    .nullable()
    .default(null)
    .describe(
      'Its key, which its tasks are numbered by (HS: HS-1, HS-2): 2 to 10 Latin letters and digits, a letter first; ' +
        'null or left out: made from the name',
    ),
  formerNames: FORMER.default([]),
  start: z.iso.date().exactOptional().describe('The day it starts; left out: today'),
  deadline: z.iso.date().nullable().default(null).describe('The day it is due; null or left out: not agreed yet'),
  ...AUTHOR,
});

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

/** Make the project said, from today when no start is. */
async function create(services: Services, sent: z.infer<typeof CREATE>, caller: Caller): Promise<ProjectShown> {
  if (!mayAddProjects(caller.member)) throw new RefusedError(MAKERS_ONLY);
  const { by, comment, start = heldClock(services.workspace).today(), ...said } = sent;
  const change = await signed(services, caller, { action: 'project.add', by, comment });
  return services.projects.add(askerOf(caller), { ...said, start }, change);
}

/** Change the fields said of the project. */
async function change(services: Services, sent: z.infer<typeof CHANGE>, caller: Caller): Promise<ProjectShown> {
  const { by, comment, project: called, ...said } = sent;
  const asked: NamingAsked = said;
  if (Object.keys(said).length === 0) throw new RefusedError('Name at least one field to change');
  const { projects } = caller.access;
  const id = await projectSaid(services, called, caller);
  const held = (await services.plan.last()).plan.projects.find(
    (one) => one.id === id && isProjectReached(projects, id),
  );
  if (held === undefined) throw new RefusedError(`No project «${called}» among those that may be seen`);
  const line = await signed(services, caller, { action: 'project.edit', by, comment });
  return services.projects.change({ id: held.id, seen: held.log?.length ?? 0, projects }, asked, line);
}

/** The tools of the projects. */
export const PROJECTS: readonly Registering[] = [
  tool({
    ...{ name: 'create_project', title: 'Make a project', hints: ADDS, input: CREATE },
    description:
      'Makes a project whose tasks are kept in Vikha, and answers with it. Only name is needed. Making one is for ' +
      'the owner and the managers of the workspace.',
    run: async (services, sent, caller) => ({ project: await create(services, sent, caller) }),
  }),
  tool({
    ...{ name: 'change_project', title: 'Change a project', hints: CHANGES, need: NAMING, input: CHANGE },
    description:
      'Changes the fields named of a project and leaves the others as they are. Each change is a line of its ' +
      'history, with who made it, when and why. A name it leaves stays among its former names. Only a project whose ' +
      'tasks are kept in Vikha has a start and a deadline of its own.',
    run: async (services, sent, caller) => ({ project: await change(services, sent, caller) }),
  }),
];
