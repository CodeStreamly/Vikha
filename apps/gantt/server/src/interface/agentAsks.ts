// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's tools that a person confirms: an agent may ask for them, a person decides each one.
 *
 * @remarks
 * MCP 2026-07-28 asks in band: a tool answers `input_required` with the question, the client asks its person and calls
 * the same tool again with the answer (`ctx.mcpReq.inputResponses`); the retry repeats the arguments, so nothing is
 * kept between the two calls. A client whose request does not declare elicitation is never asked: it is told where a
 * person does it instead, and nothing runs. That includes every 2025-era client here, since the copy serves that era
 * one request at a time and such a request carries no capabilities.
 *
 * `start_update` asks for a yes in a form, and starts the update only on it; on a server only for the copy's owner, who
 * is asked for at the question and again at the yes, and on the copy's own machine for whoever may edit the settings of
 * the workspace they work in. `delete_workspace` never deletes: the workspace is deleted on the copy's own page, by its
 * owner signed in, typing its name; the tool opens that page in the person's browser when the client can (url mode),
 * else gives the link. Each question and its answer is a line in the server's log: the copy keeps no history of these
 * two actions anywhere else.
 */
import {
  acceptedContent,
  CLIENT_CAPABILITIES_META_KEY,
  inputRequired,
  inputResponse,
  type InputRequiredResult,
  type McpServer,
  type ServerContext,
} from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { Entered } from '../application/workspacePorts.ts';
import { OF_SETTINGS } from '../domain/needs.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { answered, refusal, refusedFor, settled, told, type Answer, type Caller } from './agentAnswers.ts';
import { inPlace, MEANT, type AgentPlaces, type Registering } from './agentPlaces.ts';
import { logLine } from './log.ts';
import type { Services } from './services.ts';

/** How a client said it can ask its person: in a form, by opening a link, both, or neither. */
interface Asking {
  readonly isForm: boolean;
  readonly isUrl: boolean;
}

/** The part of a request's envelope that says how the client asks its person. */
const ENVELOPE = z.object({
  [CLIENT_CAPABILITIES_META_KEY]: z
    .object({ elicitation: z.object({ form: z.unknown(), url: z.unknown() }).partial().optional() })
    .optional(),
});

/**
 * How the request's client can ask its person.
 *
 * @remarks
 * A bare `elicitation: {}` means a form only; naming a mode drops that meaning (MCP 2026-07-28, client capabilities).
 */
function askingOf(envelope: unknown): Asking {
  const elicitation = ENVELOPE.safeParse(envelope).data?.[CLIENT_CAPABILITIES_META_KEY]?.elicitation;
  if (elicitation === undefined) return { isForm: false, isUrl: false };
  const isUrl = elicitation.url !== undefined;
  return { isForm: elicitation.form !== undefined || !isUrl, isUrl };
}

/** Note in the server's log what an agent asked and what came of it. */
function heard(tool: string, outcome: string): void {
  logLine('info', 'An agent asked a person to confirm', { tool, outcome });
}

/** The key a question and its answer go by. */
const CONFIRM = 'confirm';

/** What the update's question takes: a yes or a no. */
const YES = z.object({ confirm: z.literal(true) });

/** What an update names: the version to go to. */
const UPDATE = z.object({ version: z.string().regex(/^[0-9]+\.[0-9]+\.[0-9]+$/u) });

/** An update as an agent asks for it: the version, and the call that asks. */
interface Asked {
  readonly version: string;
  readonly ctx: ServerContext;
}

/** The question an update asks. */
function updateQuestion(version: string): InputRequiredResult {
  return inputRequired({
    inputRequests: {
      [CONFIRM]: inputRequired.elicit({
        message:
          `Update Vikha to ${version}? The copy dumps its database first, restarts on the new version and goes ` +
          'back to the old one if the new one does not start.',
        requestedSchema: {
          type: 'object',
          properties: { confirm: { type: 'boolean', title: `Update to ${version}`, default: false } },
          required: ['confirm'],
        },
      }),
    },
  });
}

/**
 * Ask for a yes, then start the update; anything but a yes changes nothing.
 *
 * @security the copy's owner - asked on every call, so the yes of one who is the owner no more starts nothing
 */
async function update(services: Services, caller: Caller, asked: Asked): Promise<Answer | InputRequiredResult> {
  if (!(await caller.ownsCopy())) throw new NotOwnerError(copyOwnersOnly('starts an update'));
  const { version, ctx } = asked;
  const { inputResponses, envelope } = ctx.mcpReq;
  const said = inputResponse(inputResponses, CONFIRM);
  if (said.kind === 'missing') {
    if (askingOf(envelope).isForm) return updateQuestion(version);
    heard('start_update', 'not asked: the client cannot ask its person');
    return told(
      "This client cannot ask its person to confirm: nothing changed. The update starts in the copy's Settings.",
    );
  }
  if (acceptedContent(inputResponses, CONFIRM, YES) === undefined) {
    heard('start_update', `not confirmed: ${JSON.stringify(said).slice(0, 200)}`);
    return told(`The person did not confirm the update to ${version}: nothing changed.`);
  }
  heard('start_update', 'confirmed');
  return answered(services, () => services.updates.start(version));
}

/**
 * Where the owner deletes the agent's workspace: the copy's own page, at the address the agent reached it on.
 *
 * @remarks
 * The link names the workspace, so the page opens that one whichever is open in the person's browser.
 */
function deletePage(held: Entered, caller: Caller): string {
  const page = new URL('/workspace/delete', caller.entry);
  page.searchParams.set('workspace', held.id);
  return page.href;
}

/** What the agent is told once the workspace was deleted. */
const NONE_HELD = 'There is no workspace to delete: it was deleted already.';

/** What the agent is told: the workspace is deleted on that page and nothing was deleted here. */
function deleteTold(held: Entered, caller: Caller): Answer {
  return told(
    `Nothing was deleted here. The owner deletes the workspace "${held.name}" on the copy's page by typing its name: ` +
      deletePage(held, caller),
  );
}

/** Open the delete page in the person's browser when the client can, else give its link. */
function remove(services: Services, caller: Caller, ctx: ServerContext): Answer | InputRequiredResult {
  const held = services.workspace.held();
  if (held === null) return told(NONE_HELD);
  const { inputResponses, envelope } = ctx.mcpReq;
  const isAsked = inputResponse(inputResponses, CONFIRM).kind !== 'missing';
  const canOpen = askingOf(envelope).isUrl;
  if (isAsked || !canOpen) {
    heard('delete_workspace', isAsked ? 'the page was offered' : 'the link was given');
    return deleteTold(held, caller);
  }
  const question = `Delete the workspace "${held.name}" for good?`;
  const message = `${question} Its owner confirms it on the copy's page by typing its name.`;
  return inputRequired({
    inputRequests: { [CONFIRM]: inputRequired.elicitUrl({ message, url: deletePage(held, caller) }) },
  });
}

/** `start_update`: the update Settings starts, once the person says yes. */
function startUpdate(server: McpServer, places: AgentPlaces): void {
  const hints = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true };
  const config = {
    title: 'Update the copy to a newer version',
    description:
      'Asks the person to confirm, then starts the update Settings starts: the copy restarts on the version, its ' +
      'database dumped first. Nothing changes unless the person says yes.',
    inputSchema: UPDATE.extend(MEANT.shape),
    annotations: hints,
  };
  server.registerTool('start_update', config, async (sent, ctx) =>
    inPlace(places, sent, async ({ services, caller }) => {
      const refused = refusedFor({ hints, isCopyWide: true, need: OF_SETTINGS.changed }, caller);
      if (refused !== null) return refusal(refused);
      return settled(services, () => update(services, caller, { version: sent.version, ctx }));
    }),
  );
}

/** `delete_workspace`: for the owner only, and it deletes nothing itself. */
function deleteWorkspace(server: McpServer, places: AgentPlaces): void {
  const hints = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };
  const config = {
    title: 'Delete the workspace and all its data for good',
    description:
      'Deletes nothing itself: gives the page where the owner, signed in, deletes the workspace with its plan, ' +
      'money, people, settings and connections for good by typing its name, and opens it for the person when the ' +
      'client can. No other workspace is touched; after the last one the copy is empty, and the next person to ' +
      'sign in makes a workspace.',
    inputSchema: MEANT,
    annotations: hints,
  };
  server.registerTool('delete_workspace', config, async (sent, ctx) =>
    inPlace(places, sent, ({ services, caller }) => {
      const refused = refusedFor({ hints, isOwnersOnly: true }, caller);
      return Promise.resolve(refused === null ? remove(services, caller, ctx) : refusal(refused));
    }),
  );
}

/** The tools that ask a person first. */
export const ASKS: readonly Registering[] = [startUpdate, deleteWorkspace];
