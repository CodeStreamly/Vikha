// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `GET /mcp/copy?key=<secret>`: the file of a link an agent was given (`agentCopies.ts`), made now, once.
 *
 * @remarks
 * Nobody signs in and no token is sent: the secret in the link is all there is. It stands in the query, which neither the
 * server's log nor a report of an error holds. Answers: 200 with the file (`attached.ts`), 404 in the same words for a
 * link that is unknown, was opened before, ended, or whose asker may have the file no more; 422 while another file of
 * everything is being made, 502 when it could not be, 503 with no time to try again while the database is away. The link
 * is taken before anything is made, so whatever comes of it the next one is asked for anew; only a link that could not be
 * taken is opened again.
 *
 * What a network loses no server sees: whoever saves the file compares its length with the one told, and a file of
 * everything is the last backup only once they say that they have it (`save_copy`).
 *
 * @security whoever holds a link - the file is what its asker may have at the moment it is opened, asked of the stores
 *   again: the client still connected, its person still in the workspace, a key still the one kept, a copy still theirs
 */
import type { Hono } from 'hono';
import { NoLongerInError, type ReadingAsker } from '../application/author.ts';
import type { TakenLink } from '../application/fileLinks.ts';
import { RefusedError } from '../domain/recording.ts';
import { ownershipOf } from './agentOwnership.ts';
import { AGENT, byAgent } from './agentRecords.ts';
import { openedThrough, type StandingIn } from './agentReach.ts';
import { failed, json, UNEXPECTED, type Bound, type Ctx } from './answering.ts';
import { attached, momentTold } from './attached.ts';
import { allDataTo, isCalledOff, whyNotMade } from './backups.ts';
import { exportFor } from './exports.ts';
import { isOfAnother } from './places.ts';
import type { ServedWorkspaces, Services } from './services.ts';

/** Where a link leads; its secret is in the query, as `key`. */
export const LINK_PATH = '/mcp/copy';

/** What whoever opens a link that gives nothing is told, whatever the reason. */
const GONE =
  'This link gives no file: it opens once, within ten minutes, while whoever asked for it may have the file. Ask your ' +
  'agent for a new link';

/** What is told after the reason why a file was not made, the link being used. */
const ANEW = '. Ask your agent for a new link';

/** A link that was opened, and the copy it is served by. */
interface Opening {
  readonly c: Ctx;
  readonly served: ServedWorkspaces;
  readonly link: TakenLink;
}

/**
 * Where whoever asked for the link stands now.
 *
 * @throws NoLongerInError when they may not have its file any more.
 */
async function standingOf({ c, served, link }: Opening): Promise<StandingIn> {
  const standing = await openedThrough(served, link);
  const id = standing?.services.workspace.held()?.id;
  if (standing === null || isOfAnother(c, id)) throw new NoLongerInError(GONE);
  const isAllowed = link.of !== 'everything' || (await isAllTheirs({ c, served, link }, standing));
  if (!isAllowed) throw new NoLongerInError(GONE);
  return standing;
}

/** Whether all of the data is theirs to take, through a client that may do more than read. */
async function isAllTheirs({ c, served }: Opening, standing: StandingIn): Promise<boolean> {
  return standing.rights === 'propose' && (await ownershipOf(c, served.first(), standing).ownsAll());
}

/** Whom the file is read for, and who that is once the plan had to be waited for. */
function readerOf(opening: Opening, { reach: { rights, person } }: StandingIn): ReadingAsker {
  const again = async (): Promise<ReadingAsker> => readerOf(opening, await standingOf(opening));
  return { rights, email: person?.email ?? null, again };
}

/** What a copy is given through, as the history names it: the client by its name, or the workspace's key; null for a client gone. */
async function throughOf({ link }: Opening, services: Services): Promise<string | null> {
  if (link.key !== null) return "the workspace's agent key";
  return (await services.connections.list()).find(({ grant }) => grant === link.grant)?.name ?? null;
}

/** What a copy is of, as the history names it, and the moment of one of everything; null for any other. */
interface CopyGiven {
  readonly what: string;
  readonly dumpAt: string | null;
}

/**
 * Keep in the workspace's history for whom, by which agent and of what a copy is given.
 *
 * @throws NoLongerInError when the client was disconnected by now; an `AbortError` when whoever opened the link left,
 * who is given nothing.
 */
async function told(opening: Opening, { reach, ...standing }: StandingIn, { what, dumpAt }: CopyGiven): Promise<void> {
  const { c, link } = opening;
  const services: Services = standing.services;
  const through = await throughOf(opening, services);
  if (through === null) throw new NoLongerInError(GONE);
  const by = reach.person?.email ?? services.workspace.held()?.settings.owner ?? AGENT;
  const summary = `${byAgent(reach)}saved a copy of ${what}, by ${through}`;
  c.req.raw.signal.throwIfAborted();
  const { digest, workspace } = link;
  await services.fileLinks.given({ digest, workspace, dumpAt }, { by, comment: '', summary });
}

/** The file of the workspace or of one project of it, as the page's export gives it. */
async function exportedTo(opening: Opening): Promise<Response> {
  const { c, link } = opening;
  const standing = await standingOf(opening);
  const { services } = standing;
  const { file, name, held } = await exportFor(services, link.project, readerOf(opening, standing));
  const project = file.plan.projects.find(({ id }) => id === link.project);
  const what = project === undefined ? 'the workspace' : `the project ${project.name}`;
  await told(opening, standing, { what, dumpAt: null });
  const content = new TextEncoder().encode(JSON.stringify(file));
  const at = momentTold(services.moment.seconds());
  const type = 'application/json; charset=utf-8';
  return attached(c, { ...held, content, type, name, at, bytes: content.byteLength });
}

/** The file of everything, for the copy's owner, who is asked for before it is made and after. */
async function everythingTo(opening: Opening): Promise<Response> {
  const { c } = opening;
  const { services } = await standingOf(opening);
  return allDataTo(c, services, async (made) => {
    const standing = await standingOf(opening);
    await told(opening, standing, { what: 'all the data of this Vikha', dumpAt: made.at });
    const name = `vikha-${made.at.slice(0, 19).replace('T', '-').replaceAll(':', '')}.dump`;
    return attached(c, { ...made, type: 'application/octet-stream', name });
  });
}

/** Why a link that was taken gives no file, and that the next one is asked for anew. */
function notGiven({ c, served, link }: Opening, error: unknown): Response {
  if (error instanceof NoLongerInError) return json(c, 404, { error: GONE });
  if (link.of === 'everything' || isCalledOff(error)) return whyNotMade(c, served.first(), { error, after: ANEW });
  if (error instanceof RefusedError) return json(c, 404, { error: GONE });
  return failed(c, served.first(), { error, status: 500, message: UNEXPECTED, after: ANEW });
}

/** The file of the link, or why there is none. */
async function fileOf(c: Ctx, served: ServedWorkspaces): Promise<Response> {
  const first: Services = served.first();
  const link = await first.fileLinks.take(c.req.query('key') ?? '');
  if (link === null) return json(c, 404, { error: GONE });
  const opening = { c, served, link };
  try {
    return await (link.of === 'everything' ? everythingTo(opening) : exportedTo(opening));
  } catch (error: unknown) {
    return notGiven(opening, error);
  }
}

/** `GET /mcp/copy`, for whoever holds a link; no page it leads to is told of it. */
export function fileLinkRoutes(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.get(LINK_PATH, async (c) => {
    const answer = await fileOf(c, served);
    answer.headers.set('Referrer-Policy', 'no-referrer');
    return answer;
  });
}
