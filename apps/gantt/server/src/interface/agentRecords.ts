// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent says of every change it makes: for whom, why, and that an agent made it; and the project it names.
 *
 * @remarks
 * The page asks who enters a change and an agent names the same: `by`, a person of the plan. A line of one thing's
 * history names the agent beside that person. Where a history keeps words alone (the lists of statuses and types, a
 * decision about a problem, who a person is in the tracker) the summary starts `Agent on behalf of <person>:`, the
 * person who allowed the client; `Agent:` alone for the workspace's key and a grant that names nobody.
 *
 * @security an agent's change - signed for the person who allowed the client, and a project that person does not see is
 * as unknown as one that is not there
 */
import { authorOf } from '../application/author.ts';
import type { Change } from '@vikha/domain';
import { z } from 'zod';
import { projectNamed } from '../domain/projects.ts';
import type { Caller } from './agentAnswers.ts';
import type { Reach } from './agentReach.ts';
import type { Services } from './services.ts';

/** What a history calls an agent that made a change. */
export const AGENT = 'Agent';

/** The words before a summary whose history keeps no agent of its own: on whose behalf, when a person allowed it. */
export function byAgent({ person }: Pick<Reach, 'person'>): string {
  return person === null ? 'Agent: ' : `Agent on behalf of ${person.name}: `;
}

/** On whose behalf, and why: what every change an agent records carries. */
export const AUTHOR = {
  by: z
    .string()
    .min(1)
    .max(64)
    .describe(
      "The id (read_people) of the person of the plan on whose behalf the agent acts; kept only for the workspace's agent key, else the person who allowed this client",
    ),
  comment: z.string().min(1).max(2000).describe('Why the change is made, as the history shows it'),
};

/** Who called, on whose behalf and why: what a save by an agent is signed with. */
export interface Signing {
  readonly caller: Caller;
  readonly by: string;
  readonly comment: string;
}

/** The change as its history keeps it: made by an agent for the person it acts for, in words the caller gives. */
export async function signed<Action extends string>(
  services: Services,
  caller: Caller,
  { action, by, comment }: Pick<Change<Action>, 'action' | 'by' | 'comment'>,
): Promise<Omit<Change<Action>, 'summary'>> {
  const author = await authorOf(services.workspace, caller.person?.email ?? null, by);
  return { action, by: author, agent: AGENT, comment };
}

/** The id of the project an agent names, among those its person sees; as it was sent when it is none of them. */
export async function projectSaid(services: Services, said: string, reach: Reach): Promise<string> {
  const { projects } = (await services.plan.last()).plan;
  return (
    projectNamed(
      projects.filter(({ id }) => reach.rights.sees(id)),
      said,
    ) ?? said
  );
}

/** The same for a record that may be of no project: null when it is said to be of none. */
export async function filedIn(services: Services, said: string | null, reach: Reach): Promise<string | null> {
  return said === null ? null : projectSaid(services, said, reach);
}
