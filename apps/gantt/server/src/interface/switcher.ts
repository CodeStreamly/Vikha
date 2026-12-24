// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace switcher over HTTP (#245): `GET /api/workspaces` lists every workspace the browser entered, each with
 * its name, its own part of its address (`acme`; null: the sign-in ran out), its icon as a picture's `data:` address
 * (`logo`; null: none, or the sign-in ran out), the email it is entered with (null: by name) or the name (`person`;
 * null: an account), the person's role there, how many people are in it (`members`) and the day the person last came
 * into it (`lastIn`; null: never), the `url` it opens at where the copy offers one (`places.ts`), whether it is the one
 * open and whether its sign-in ran out; `PUT /api/session` with
 * `{"workspace": "<id>"}` opens another; `GET /api/workspaces/address?address=acme` answers whether a new workspace may
 * have the address; `POST /api/workspaces` with `{"name": "...", "address": "acme", "start": "example"}` makes a
 * workspace owned by the person and opens it, without signing out; `"person": {"name", "picture"}` beside them is how
 * their teammates see them there (`profiles.ts`), null from one who entered by name.
 *
 * @remarks
 * An add with no `address` gets one made from its name; with no `start`, or `empty`, the workspace starts empty, and
 * with `example` as the invented studio's demo.
 *
 * A switch and an add answer the `url` too: where there is one the page goes on to it, since a workspace's address
 * shows that workspace whatever is opened from it.
 *
 * The list needs no live session, so a browser whose sign-ins all ran out still lists them, each leading to signing
 * in again; a workspace whose sign-in ran out shows only the name the browser was told when it entered it. Answers:
 * the list 200 `{"workspaces": [...]}`; a switch 200 `{"workspace": {"id", "name"}}`, 400 a malformed body, 403 a
 * workspace no live sign-in of this browser belongs to, with nothing set; whether an address is free 200
 * `{"ok": true}` or `{"ok": false}` (one that may not be an address, taken or kept for Vikha: never which), 400 with no
 * address asked about, 401 nobody signed in or entered; an add 201 `{"workspace": {"id", "name", "address"}}`, 400 a
 * malformed body, 401 nobody signed in or entered, 409 `{"error", "field": "address"}` an address that is not
 * available, also when it was taken since it was asked about, 422 a name or an address that is not one, or a copy that
 * holds none.
 *
 * @security every switch - a workspace opens only through a sign-in, checked now, whose person is an active member of it
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import type { HeldSignIn, KeptSignIn, SignInWay } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import type { ProfileChange } from '../domain/profile.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { cookieOf } from './cookies.ts';
import { urlField } from './places.ts';
import { FACE, PROFILE_LIMIT } from './profileBodies.ts';
import { bodyAnswered } from './refusals.ts';
import { legacyPerson } from './requestPerson.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import {
  chosenSignIn,
  doorsOf,
  enteringLines,
  hasLegacy,
  keptSignIns,
  lastPerName,
  OPEN,
  openLine,
  personBy,
  renewedLines,
  renewedWay,
  takenOver,
  type Doors,
} from './signIns.ts';
import { cameInto } from './visits.ts';

/** The largest body a switch takes: 1 KB. */
const LIMIT = 1024;

/** The largest body an add takes: what a switch does, and the person's photo. */
const ADD_LIMIT = LIMIT + PROFILE_LIMIT;

/** What a switch sends: the workspace to open. */
const SWITCH = z.object({ workspace: z.string().min(1).max(64) }).strict();

/** What an add sends: the new workspace's name, its address when the person chose one, what it starts from, and how they are seen in it. */
const ADD = z
  .object({
    name: z.string().min(1).max(200),
    address: z.string().nullable().default(null),
    start: z.enum(['example', 'empty']).default('empty'),
    person: FACE.nullable().default(null),
  })
  .strict();

/** A browser's sign-in checked now: as kept (null: the session kept before), and as the switcher meets it. */
interface Checked {
  readonly kept: KeptSignIn | null;
  readonly held: HeldSignIn;
}

/** The browser's sign-ins, each checked now, and the Set-Cookie lines of the sessions renewed while they were. */
interface Holding {
  readonly checked: readonly Checked[];
  readonly lines: readonly string[];
}

/** Whose the switcher shows a sign-in to be: the account's email, or the name entered, which has no address (#377). */
function whoseOf(way: SignInWay): Pick<HeldSignIn, 'email' | 'name'> {
  return way.kind === 'name' ? { email: null, name: way.name } : { email: way.email, name: null };
}

/** A kept sign-in checked now: who it names, as kept with its session renewed, and the lines that keep that. */
async function checked(c: Ctx, doors: Doors, signIn: KeptSignIn): Promise<Holding> {
  const known = await personBy(c, signIn.way, doors);
  const renewed = known?.renewed ?? null;
  const held = { person: known?.person ?? null, ...whoseOf(signIn.way), entered: signIn.entered };
  const lines = renewed === null ? [] : renewedLines(signIn, renewed, cookieOf(c, OPEN));
  return { checked: [{ kept: { ...signIn, way: renewedWay(signIn.way, renewed) }, held }], lines };
}

/** Every sign-in the browser keeps, checked now, the session it kept before last. */
async function holding(c: Ctx, doors: Doors): Promise<Holding> {
  const each = await Promise.all(keptSignIns(c).map((signIn) => checked(c, doors, signIn)));
  const before = hasLegacy(c) ? await legacyPerson(c, doors, null) : null;
  const kept: Holding[] = [];
  if (before !== null) {
    const lines = before.renewed === null ? [] : renewedLines(null, before.renewed);
    const held = { person: before.person, email: before.person.email, name: null, entered: [] };
    kept.push({ checked: [{ kept: null, held }], lines });
  }
  const all = [...each, ...kept];
  return { checked: all.flatMap((one) => one.checked), lines: all.flatMap((one) => one.lines) };
}

/** An answer with these cookies set, the last line for each cookie only. */
export function withCookies(answer: Response, lines: readonly string[]): Response {
  for (const line of lastPerName(lines)) answer.headers.append('Set-Cookie', line);
  return answer;
}

/**
 * The lines that open this workspace through this sign-in (null: the session kept before, which keeps no list).
 *
 * @remarks
 * No other sign-in holds it: a switch goes through the sign-in that entered it, and a new workspace is no one's yet.
 */
function openedLines(by: KeptSignIn | null, workspace: Entered): string[] {
  return by === null ? [openLine(workspace.id)] : enteringLines([], by, workspace);
}

/** `PUT /api/session`: the workspace opened through the sign-in that belongs to it, or 403 with nothing set. */
async function switched(c: Ctx, at: { doors: Doors; served: ServedWorkspaces }, text: string): Promise<Response> {
  const { workspace: id } = SWITCH.parse(JSON.parse(text));
  const { checked, lines } = await holding(c, at.doors);
  const found = await at.served.switcher.enteredBy(
    checked.map((one) => one.held),
    id,
  );
  if (found === null) return json(c, 403, { error: 'No sign-in of this browser belongs to that workspace' });
  const { at: place, email } = found;
  const workspace = { id, name: found.workspace.name };
  await cameInto(at.served, workspace, email);
  const answer = json(c, 200, { workspace, ...urlField(c, found.workspace.address) });
  return withCookies(answer, [...lines, ...openedLines(checked[place]?.kept ?? null, workspace)]);
}

/**
 * The sign-in the request came through with the session the guard renewed, and the lines that keep that session when
 * it was kept before the browser kept several; the guard sends no renewal of its own after.
 */
function cameThrough(c: Ctx): { readonly by: KeptSignIn | null; readonly lines: string[] } {
  const { by: came, renewed } = takenOver(c);
  if (came === null) return { by: null, lines: renewed === null ? [] : renewedLines(null, renewed) };
  return { by: { ...came, way: renewedWay(came.way, renewed) }, lines: [] };
}

/** The lines that open a workspace the person just came into, through the sign-in the request came through. */
export function openedThrough(c: Ctx, workspace: Entered): string[] {
  const { by, lines } = cameThrough(c);
  return [...lines, ...openedLines(by, workspace)];
}

/** `GET /api/workspaces/address`: whether a new workspace may have the address, never why not. */
async function addressAsked(c: Ctx, served: ServedWorkspaces): Promise<Response> {
  if (c.get('signedIn') === undefined) return json(c, 401, { error: 'Enter first' });
  const address = c.req.query('address');
  if (address === undefined) return json(c, 400, { error: 'Say which address: ?address=acme' });
  return json(c, 200, { ok: await served.switcher.isFree(address) });
}

/**
 * How the person who made this workspace is seen in it.
 *
 * @remarks
 * The workspace is theirs by now, so a failure to keep this is reported and undoes nothing: made again, its address
 * would be taken. They set both in their settings.
 */
async function seenAs({ profiles, reporter }: Services, email: string, face: ProfileChange): Promise<void> {
  try {
    await profiles.keep(email, face);
  } catch (error: unknown) {
    reporter.report(error, { action: 'keep the name and photo of who made a workspace' });
  }
}

/**
 * `POST /api/workspaces`: a workspace made for the person as asked, opened through the sign-in they came through; 409
 * naming the field when its address is not available.
 */
async function added(c: Ctx, served: ServedWorkspaces, text: string): Promise<Response> {
  const person = c.get('signedIn');
  if (person === undefined) return json(c, 401, { error: 'Enter first' });
  const { person: face, ...asked } = ADD.parse(JSON.parse(text));
  const workspace = await served.switcher.add(person, asked);
  if (face !== null) await seenAs(await served.forPerson(person.email, workspace.id), person.email, face);
  await cameInto(served, workspace, person.email);
  const opened = openedThrough(c, { id: workspace.id, name: workspace.name });
  return withCookies(json(c, 201, { workspace, ...urlField(c, workspace.address) }), opened);
}

/** The switcher's list, a switch, whether an address is free and an add. */
export function switcherRoutes(app: Hono<Bound>, services: Services, served: ServedWorkspaces): void {
  app.get('/api/workspaces', async (c) => {
    const { checked, lines } = await holding(c, doorsOf(c, services));
    const open = chosenSignIn(c, keptSignIns(c))?.asked ?? null;
    const rows = await served.switcher.rows(
      checked.map((one) => one.held),
      open,
    );
    return withCookies(
      json(c, 200, { workspaces: rows.map((row) => ({ ...row, ...urlField(c, row.address) })) }),
      lines,
    );
  });
  app.get('/api/workspaces/address', (c) => addressAsked(c, served));
  app.put('/api/session', (c) =>
    bodyAnswered(c, { limit: LIMIT, forbidding: null }, (text) =>
      switched(c, { doors: doorsOf(c, services), served }, text),
    ),
  );
  app.post('/api/workspaces', (c) =>
    bodyAnswered(c, { limit: ADD_LIMIT, forbidding: null }, (text) => added(c, served, text)),
  );
}
