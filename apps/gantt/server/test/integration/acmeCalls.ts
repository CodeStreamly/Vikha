// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Acme's person and agent ask of the copy, route by route and tool by tool, while Quillbrook sits beside it:
 * every read, every write the page and an agent make, and every credential of Quillbrook's tried on the copy.
 *
 * @remarks
 * A route is named as the app registers it (`METHOD path`), so the test can hold the routes called against the routes
 * registered. Writes aim at the ids both workspaces hold (the first payment, the first procurement, an email); the
 * person enters by name.
 */
import { z } from 'zod';
import { makeAgentCost, makeAgentReceipt, makeEmail } from '../factories.ts';
import { makeInvitee } from '../inviting.ts';
import { TOOLS } from '../agent.ts';
import { makeDecisionChange } from '../decisions.ts';
import { makeProjectChange } from '../projects.ts';
import { callWith, posted, toCopy, toolsWith } from '../authorizing.ts';
import { SAVE } from '../signInTrials.ts';
import { makeFee } from '../support.ts';
import { makeCardChange, makeCardSent } from '../cards.ts';
import { makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { makeStatusAdded } from '../work.ts';
import { makeWorkspaceChange } from '../workspaces.ts';
import { ACME_KEY, type AcmeBrowser } from './acmeCopy.ts';

/** The path of a workspace's agent key. */
const KEY = '/api/workspaces/:id{[A-Za-z0-9-]{1,64}}/agent-key';

/** The route of a payment's receipts. */
const PAYMENT = 'POST /api/payments/:id{[A-Za-z0-9._-]{1,64}}';

/** The windows at an address of their own that only show themselves. */
const WINDOWS = ['/workspace/delete', '/connect', '/invite', '/auth/calendar'];

/** What every GET reads before anything is written: its route and the path asked. */
const READS: readonly (readonly [string, string])[] = [
  ['GET /health', '/health'],
  ['GET /*', '/'],
  ['GET /api/session', '/api/session'],
  ['GET /api/plan', '/api/plan'],
  ['GET /api/export', '/api/export'],
  ['GET /api/settings', '/api/settings'],
  ['GET /api/rates', '/api/rates?date=2026-12-02&currency=EUR'],
  ['GET /api/updates', '/api/updates'],
  ['GET /api/workspace', '/api/workspace'],
  ['GET /api/workspace/calendar', '/api/workspace/calendar'],
  ['GET /api/workspace/problems', '/api/workspace/problems'],
  ['GET /api/workspaces', '/api/workspaces'],
  ['GET /api/members', '/api/members'],
  ['GET /api/people/:person/picture', '/api/people/dev-1/picture'],
  ['GET /api/notes', '/api/notes'],
  ['GET /api/match', '/api/match'],
  ['GET /api/connections', '/api/connections'],
  ['GET /api/copy/sign-in', '/api/copy/sign-in'],
  ...WINDOWS.map((path): readonly [string, string] => [`GET ${path}`, path]),
  ['GET /.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource'],
  ['GET /.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource/mcp'],
  ['GET /.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server'],
  ['GET /auth/start/:way{[a-z_]{1,32}}', '/auth/start/google'],
  ['GET /auth/back', '/auth/back'],
  ['GET /auth/trial', '/auth/trial'],
];

/** A `tools/list` answer. */
const LISTED = z.object({ result: TOOLS });

/** A JSON request with this method to the path. */
export function sent(method: string, path: string, value: unknown): Request {
  const body = JSON.stringify(value);
  const headers = { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)) };
  return toCopy(path, { method, body, headers });
}

/** Two receipts on the first payment as the receipt form sends them, the second added from the bank statement. */
function makeAcmeReceipts(): Record<string, unknown> {
  const received = [
    { date: '2026-12-02', amount: 1000, rate: 1.15, rateSource: 'manual' },
    { date: '2026-12-03', amount: 150, rate: 1.15, rateSource: 'nbu' },
  ];
  const change = { action: 'receipt.add', by: 'dev-1', comment: 'bank', summary: 'Received 150 EUR' };
  return { payment: { received }, seen: 0, change };
}

/** Omar invited as a member: the email Quillbrook keeps a manager under. */
function makeOmarInvite(): Record<string, unknown> {
  const member = { email: makeEmail('omar'), person: null, role: 'member', access: {}, state: 'invited' };
  return { member, note: 'Invited' };
}

/** The answer to an invitation sent: its link. */
const SENT = z.object({ link: z.url() });

/** Acme renamed, with no tracker or calendar and the team's own time zone, so nothing the copy runs on moves. */
function makeAcmeSave(): Record<string, unknown> {
  const tracker = { site: '', email: '', projects: [], prioritiesPage: '', fields: null, statuses: null };
  const workspace = makeWorkspaceChange({ name: 'Acme Renamed', tracker, calendar: '', timezone: 'Europe/Kyiv' });
  return { workspace, why: { comment: '', summary: 'Renamed' } };
}

/** Acme's website renamed, as its page sends it. */
function makeAcmeRename(): Record<string, unknown> {
  return { project: { name: 'Acme Shop', code: 'SHOP' }, seen: 0, change: makeProjectChange() };
}

/**
 * Decide as the page does: the website's check for late work, a problem that is not there, a task shared by the team.
 */
async function decideEverything(browser: AcmeBrowser): Promise<void> {
  const check = { check: { rule: 'overdue', project: 'acmewebsite' }, change: makeDecisionChange('check.off') };
  const problem = { problem: { id: 'overdue:NO-1' }, change: makeDecisionChange('problem.dismiss') };
  const mark = { mark: { key: 'AC-3', mark: 'shared', on: true }, change: makeDecisionChange('item.mark') };
  await browser.send('POST /api/problems/checks', posted('/api/problems/checks', check));
  await browser.send('POST /api/problems', posted('/api/problems', problem));
  await browser.send('POST /api/problems/marks', posted('/api/problems/marks', mark));
}

/** Dana's leave asked for, as her page sends it. */
function makeAcmeLeave(): Record<string, unknown> {
  return { id: null, seen: 0, off: makeSentTimeOff(), change: makeTimeOffChange('timeOff.ask') };
}

/** Save Dana's card and Dana's own note on Pat, as the card's window does. */
async function keepPeople(browser: AcmeBrowser): Promise<void> {
  const card = { card: makeCardSent(), seen: 0, change: makeCardChange({ by: 'dev-1' }) };
  await browser.send('POST /api/people/:person/card', posted('/api/people/dev-1/card', card));
  await browser.send('PUT /api/notes', sent('PUT', '/api/notes', { person: 'pm-1', text: 'Acme note' }));
}

/** Set up the copy's own Google sign-in as Settings does: a client saved, its trial dropped, the client removed. */
async function setUpSignIn(browser: AcmeBrowser): Promise<void> {
  await browser.send('PUT /api/copy/sign-in', sent('PUT', '/api/copy/sign-in', SAVE));
  for (const path of ['/api/copy/sign-in/trial', '/api/copy/sign-in'])
    await browser.send(`DELETE ${path}`, toCopy(path, { method: 'DELETE' }));
}

/** Enter by name as Dana, then read every page and answer that only reads. */
export async function readEverything(browser: AcmeBrowser): Promise<void> {
  await browser.send('POST /api/who', posted('/api/who', { name: 'Dana' }));
  for (const [route, path] of READS) await browser.send(route, toCopy(path));
  await browser.send('GET /api/workspaces/address', toCopy('/api/workspaces/address?address=acme'));
  await browser.follow('GET /api/changes', toCopy('/api/changes'));
}

/**
 * Write as the page does: settings, receipts on the first payment, a fee, a project's name, her own name, her leave,
 * her card and a note, a refresh, a report, updates, the copy's sign-in, a person, a match, the workspace, a new one.
 */
export async function writeEverything(browser: AcmeBrowser): Promise<void> {
  const motto = { settings: { motto: 'Acme motto' }, version: null };
  await browser.send('PUT /api/settings', sent('PUT', '/api/settings', motto));
  await browser.send(PAYMENT, posted('/api/payments/PL-1', makeAcmeReceipts()));
  const fee = { action: 'cost.add', by: 'dev-1', comment: 'Payments 2026', summary: 'Added 300 USD' };
  await browser.send('POST /api/costs', posted('/api/costs', { cost: makeFee(), change: fee }));
  await browser.send('POST /api/projects/:id{[a-z0-9]+}', posted('/api/projects/acmewebsite', makeAcmeRename()));
  await decideEverything(browser);
  await browser.send('PUT /api/profile', sent('PUT', '/api/profile', { person: null, name: 'Dana Rivers' }));
  await browser.send('POST /api/time-off', posted('/api/time-off', makeAcmeLeave()));
  await keepPeople(browser);
  await browser.send('POST /api/refresh', toCopy('/api/refresh', { method: 'POST' }));
  const report = { error: { name: 'TypeError', message: 'boom', stack: null }, context: {} };
  await browser.send('POST /api/errors', posted('/api/errors', report));
  await browser.send('POST /api/updates/check', toCopy('/api/updates/check', { method: 'POST' }));
  await browser.send('POST /api/updates', posted('/api/updates', { version: '9.9.9' }));
  await browser.send('PUT /api/updates/channel', sent('PUT', '/api/updates/channel', { channel: 'edge' }));
  await browser.send('PUT /api/updates/night', sent('PUT', '/api/updates/night', { on: false }));
  await setUpSignIn(browser);
  await browser.send('PUT /api/members', sent('PUT', '/api/members', makeOmarInvite()));
  await browser.send('PUT /api/match', sent('PUT', '/api/match', { person: null }));
  await browser.send('POST /api/workspace/calendar', toCopy('/api/workspace/calendar', { method: 'POST' }));
  const account = { site: '', email: '', token: null };
  await browser.send('POST /api/workspace/tracker', posted('/api/workspace/tracker', account));
  const adding = { change: makeStatusAdded(), comment: '' };
  await browser.send('POST /api/workspace/work', posted('/api/workspace/work', adding));
  await browser.send('PUT /api/workspace', sent('PUT', '/api/workspace', makeAcmeSave()));
  await browser.send('DELETE /api/workspace/example', toCopy('/api/workspace/example', { method: 'DELETE' }));
  await browser.send('POST /api/workspaces', posted('/api/workspaces', { name: 'Acme Annex' }));
}

/**
 * Invite Lee, whom Quillbrook invited too, open his link, and be refused by it: whoever entered by name proves no
 * address.
 */
export async function inviteEverything(browser: AcmeBrowser): Promise<void> {
  const lee = makeInvitee({ name: 'Lee', email: makeEmail('lee') });
  const { link } = SENT.parse(JSON.parse(await browser.send('POST /api/invitations', posted('/api/invitations', lee))));
  const token = new URL(link).hash.slice(1);
  await browser.send('POST /api/invitations/read', posted('/api/invitations/read', { token }));
  await browser.send('POST /api/invitations/accept', toCopy('/api/invitations/accept', { method: 'POST' }));
  await browser.send('GET /api/invitations', toCopy('/api/invitations'));
  const open = { workspace: 'quillbrook', email: lee.email };
  await browser.send('POST /api/invitations/accept-open', posted('/api/invitations/accept-open', open));
}

/** The tools of the statuses and types: each list read, given an entry, that renamed and removed. */
function workCalls(): (readonly [string, Readonly<Record<string, unknown>>])[] {
  const why = { by: 'dev-1', comment: 'agreed' };
  return [
    ['read_statuses_and_types', {}],
    ['add_status', { name: 'On hold', means: 'waiting', ...why }],
    ['change_status', { status: 'On hold', name: 'Parked', ...why }],
    ['remove_status', { status: 'Parked', ...why }],
    ['add_type', { name: 'Shoot', level: 'task', statuses: null, ...why }],
    ['change_type', { type: 'Shoot', name: 'Filming', ...why }],
    ['remove_type', { type: 'Filming', ...why }],
  ];
}

/** The tools of the tasks kept in Vikha: one made, and the first one read, changed and commented on. */
function taskCalls(): (readonly [string, Readonly<Record<string, unknown>>])[] {
  const [task, by] = ['WORK-1', 'dev-1'];
  return [
    ['read_task', { task }],
    ['create_task', { title: 'Cart', project: 'Harbor', by, comment: 'agreed' }],
    ['change_task', { task, status: 'In Progress', by, comment: 'agreed' }],
    ['comment_task', { task, text: 'Started', by }],
  ];
}

/**
 * Each tool an agent calls, by name, with what it sends: a receipt on the first payment, a procurement, an update, a
 * delete.
 */
export function toolCalls(): (readonly [string, Readonly<Record<string, unknown>>])[] {
  return [
    ['read_workspaces', {}],
    ['read_plan', {}],
    ['read_payments', {}],
    ['read_costs', {}],
    ['read_people', {}],
    ['read_rate', { date: '2026-12-02', currency: 'EUR' }],
    ['read_updates', {}],
    ['refresh_plan', {}],
    ['read_tracker_match', {}],
    ['match_tracker_person', { person: null, comment: '' }],
    ['record_receipt', { ...makeAgentReceipt() }],
    ['record_cost', { ...makeAgentCost() }],
    ['switch_check', { rule: 'overdue', project: null, to: 'off', by: 'dev-1', comment: 'agreed' }],
    ['dismiss_problem', { problem: 'overdue:NO-1', by: 'dev-1', comment: 'agreed' }],
    ['mark_task', { task: 'AC-3', mark: 'shared', by: 'dev-1', comment: 'agreed' }],
    ...workCalls(),
    ...taskCalls(),
    ['start_update', { version: '9.9.9' }],
    ['delete_workspace', {}],
  ];
}

/** The JSON-RPC message of an MCP answer, sent as JSON or as its one event. */
export function messageOf(body: string): unknown {
  return JSON.parse(body.startsWith('{') ? body : (/^data: (.+)$/mu.exec(body)?.[1] ?? ''));
}

/** List the tools and call each with Acme's key; the tools listed, by name. */
export async function callEveryTool(browser: AcmeBrowser): Promise<string[]> {
  const listed = await browser.send('ALL /mcp', toolsWith(ACME_KEY), 'tools/list');
  for (const [name, args] of toolCalls()) await browser.send('ALL /mcp', callWith(ACME_KEY, name, args), name);
  return LISTED.parse(messageOf(listed))
    .result.tools.map((tool) => tool.name)
    .sort();
}

/** How a key stands, as far as the next act on it needs: its mark, as the act's query names it. */
const SEEN = z.object({ mark: z.string() }).transform(({ mark }) => `?seen=${encodeURIComponent(mark)}`);

/**
 * Every act on Acme's agent key, kept so far, and the same on Quillbrook's; after them Acme keeps none.
 */
export async function manageAgentKey(browser: AcmeBrowser, acme: string, quillbrook: string): Promise<void> {
  const ask = async (method: string, seen = ''): Promise<string> => {
    const asked = (id: string): Request => toCopy(`/api/workspaces/${id}/agent-key${seen}`, { method });
    await browser.send(`${method} ${KEY}`, asked(quillbrook), `${method} Quillbrook's key`);
    return browser.send(`${method} ${KEY}`, asked(acme));
  };
  const kept = SEEN.parse(JSON.parse(await ask('GET')));
  await ask('POST');
  await ask('DELETE', SEEN.parse(JSON.parse(await ask('PUT', kept))));
}

/** Sign out, then delete Acme's workspace by its name, as its owner does on its page. */
export async function leaveForGood(browser: AcmeBrowser): Promise<void> {
  await browser.send('POST /api/sign-out', toCopy('/api/sign-out', { method: 'POST' }));
  await browser.send('POST /api/workspace/delete', posted('/api/workspace/delete', { name: 'Acme Renamed' }));
}
