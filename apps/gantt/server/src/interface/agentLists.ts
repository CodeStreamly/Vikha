// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the agent's tools of the workspace's lists share: the statuses, the types and the priorities of its tasks. */
import { z } from 'zod';
import type { AgentChanger, ListsCounted } from '../application/work.ts';
import { OF_SETTINGS } from '../domain/needs.ts';
import { readerOf, type Caller, type Hints } from './agentAnswers.ts';
import type { Registering } from './agentPlaces.ts';
import { AGENT, AUTHOR, byAgent } from './agentRecords.ts';
import { tool } from './agentToolSpec.ts';
import { changedBy, type ListSigning } from './listAuthors.ts';
import type { Services } from './services.ts';

/** For whom an agent makes a change, and why. */
const WHY = z.object(AUTHOR);

/**
 * Who makes a change of the lists for an agent, and why, as the histories keep it.
 *
 * @throws RefusedError when the agent holds the workspace's key and names nobody of the plan.
 */
export async function changerSaid(services: Services, caller: Caller, asked: ListSigning): Promise<AgentChanger> {
  const { moving, ...signed } = await changedBy(services, caller.person, asked);
  const { rights, heldStill } = caller;
  const why = { ...signed, lead: byAgent(caller), moving: { ...moving, agent: AGENT } };
  return { ...why, rights, heldStill, reader: readerOf(caller) };
}

/** What a tool is called, by an agent and by a person, what it says it does, and its hints. */
type Words = Readonly<Record<'name' | 'title' | 'description', string>> & { readonly hints: Hints };

/** Makes a tool that changes a list of what it takes, given how what it takes is said. */
type ListChanging<Said> = <Input extends z.ZodObject>(
  words: Words,
  input: Input,
  said: (sent: z.infer<Input>) => Said,
) => Registering;

/** Makes the tools whose changes of a list this keeps, each under the right the page's settings need. */
export function listChanging<Said extends Pick<ListSigning, 'action'>>(
  make: (services: Services, said: Said, changer: AgentChanger) => Promise<ListsCounted>,
): ListChanging<Said> {
  return (words, input, said) => {
    const signed: z.ZodObject = input.extend(AUTHOR);
    return tool({
      ...{ ...words, need: OF_SETTINGS.changed, input: signed },
      run: async (services, sent, caller) => {
        const change = said(input.parse(sent));
        const changer = await changerSaid(services, caller, { ...WHY.parse(sent), action: change.action });
        return make(services, change, changer);
      },
    });
  };
}
