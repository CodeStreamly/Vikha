// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a tool that only answers is declared: its name, hints, what it needs and takes, and the use case it runs.
 *
 * @remarks
 * It runs in the workspace the call means (`agentPlaces.ts`), and a caller that may not run it there is told why
 * instead ({@link refusedFor}); the tools a person confirms first ask on their own (`agentAsks.ts`).
 */
import type { Need } from '../domain/needs.ts';
import { z } from 'zod';
import { answered, refusal, refusedFor, type Caller, type Hints } from './agentAnswers.ts';
import { inPlace, MEANT, type Registering } from './agentPlaces.ts';
import { without } from '../domain/recording.ts';
import type { Services } from './services.ts';

/** The hints of a tool that only reads. */
export const READS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

/** The hints of a tool that adds and removes nothing that was there. */
export const ADDS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

/** What a tool is: its name, title, what it does, its hints, what it needs, what it takes, and the use case it runs. */
interface ToolSpec<S extends z.ZodObject> {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly hints: Hints;
  /** Whether a client allowed only to read may call it, though it records: the use case refuses what is not theirs. */
  readonly isForReaders?: boolean;
  readonly need?: Need;
  /** Whether it acts on the whole copy: on a server only an agent of the copy's first workspace may run it. */
  readonly isCopyWide?: boolean;
  readonly input: S;
  readonly run: (services: Services, sent: z.infer<S>, caller: Caller) => Promise<unknown>;
}

/** What a call says for every tool alike, no part of what the tool itself takes. */
const MEANT_FIELDS = Object.keys(MEANT.shape);

/** The tool, ready to be put on a server; what it does not know of what a call says is refused by its name. */
export function tool<S extends z.ZodObject>(spec: ToolSpec<S>): Registering {
  return (server, places) => {
    const { name, title, description, hints, input, run } = spec;
    const schema: z.ZodObject = input.extend(MEANT.shape).strict();
    const config = { title, description, inputSchema: schema, annotations: hints };
    server.registerTool(name, config, async (sent) =>
      inPlace(places, sent, async ({ services, caller }) => {
        const refused = refusedFor(spec, caller);
        return refused === null
          ? answered(services, () => run(services, input.parse(without(sent, MEANT_FIELDS)), caller))
          : refusal(refused);
      }),
    );
  };
}

/** What a tool that takes nothing takes. */
const NOTHING = z.object({});

/** A tool that takes nothing and only reads. */
export function reading(
  named: Pick<ToolSpec<typeof NOTHING>, 'name' | 'title' | 'description' | 'need' | 'isCopyWide'>,
  run: (services: Services, caller: Caller) => Promise<unknown>,
): Registering {
  return tool({ ...named, hints: READS, input: NOTHING, run: (services, _sent, caller) => run(services, caller) });
}
