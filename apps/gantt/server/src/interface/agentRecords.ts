// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent says of every change it makes: for whom, why, and that an agent made it; and the project it names.
 *
 * @remarks
 * The page asks who enters a change and an agent names the same: `by`, a person of the plan. The summary starts
 * `Agent on behalf of <person>:`, the person who allowed the client, so the history tells the agent's change from the
 * person's and says whose agent it was; `Agent:` alone for the workspace's key and a grant that names nobody.
 */
import { authorOf } from '../application/author.ts';
import type { Change } from '@vikha/domain';
import { z } from 'zod';
import { projectNamed } from '../domain/projects.ts';
import { isProjectReached } from '../domain/seen.ts';
import type { Caller } from './agentAnswers.ts';
import type { Reach } from './agentReach.ts';
import type { Services } from './services.ts';

/** The words before the summary of every change an agent records: on whose behalf, when a person allowed it. */
export function byAgent(reach: Reach): string {
  return reach.person === null ? 'Agent: ' : `Agent on behalf of ${reach.person.name}: `;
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

/** The change as its history keeps it, by the person the agent acts for, and the words before its line that say an agent made it. */
export async function signed<Action extends string>(
  services: Services,
  caller: Caller,
  { action, by, comment }: Pick<Change<Action>, 'action' | 'by' | 'comment'>,
): Promise<Change<Action> & { readonly lead: string }> {
  const author = await authorOf(services.workspace, caller.person?.email ?? null, by);
  return { action, by: author, comment, summary: '', lead: byAgent(caller) };
}

/** The id of the project an agent names, among those its person sees; as it was sent when it is none of them. */
export async function projectSaid(services: Services, said: string | null, reach: Reach): Promise<string | null> {
  if (said === null) return null;
  const { projects } = (await services.plan.last()).plan;
  return (
    projectNamed(
      projects.filter(({ id }) => isProjectReached(reach.access.projects, id)),
      said,
    ) ?? said
  );
}
