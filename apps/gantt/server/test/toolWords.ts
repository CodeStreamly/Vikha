// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a client is told of one of the agent's tools as it lists them, and of each thing the tool takes. */
import { z } from 'zod';
import { app, result, TOOLS } from './agent.ts';

/** A field a tool takes, with its words. */
const FIELD = z.object({ description: z.string().optional() });

/** A tool as a client lists it: what it says of itself, what it takes and what of that it cannot do without. */
const LISTED = TOOLS.shape.tools.element.extend({
  ...{ description: z.string() },
  inputSchema: z.object({
    properties: z.record(z.string(), FIELD).default({}),
    required: z.string().array().default([]),
  }),
});

/** The tool as a client lists it: its words, the words of its own fields, and the fields it cannot do without. */
export async function told(name: string): Promise<unknown> {
  const { tools } = z.object({ tools: LISTED.array() }).parse(await result(await app(), 'tools/list'));
  return tools
    .filter((tool) => tool.name === name)
    .map(({ description, inputSchema: { properties, required } }) => [
      description,
      Object.fromEntries(
        Object.entries(properties)
          .filter(([field]) => !['by', 'comment', 'workspace'].includes(field))
          .map(([field, value]) => [field, value.description]),
      ),
      required.filter((field) => !['by', 'comment'].includes(field)),
    ])[0];
}
