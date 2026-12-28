// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Factories of the server's test data: each returns a fresh, valid, minimal entity, with only the fields a test
 * asserts on overridden.
 *
 * @remarks
 * Every name, email and amount is invented. Each factory's defaults are pinned by `test/smoke/factories.test.ts`, so a
 * change to an entity is one change here and every test still reads the same data.
 */
import { moneyOf, type LogEntry } from '@vikha/domain';
import type { AuthorizationAsk, Registration } from '../src/application/access.ts';
import type { TokenAsk, Verified } from '../src/application/tokens.ts';
import type { AgentClient, Connection, Grant, GrantPerson, IssuedCode, IssuedToken } from '../src/domain/access.ts';
import type { StoredCost, StoredReceipt } from '../src/domain/stored.ts';
import type { Team } from '../src/domain/team.ts';
import type { TimeOff } from '../src/domain/timeOff.ts';
import type { ReleaseUpgrade, UpgradeStep } from '../src/domain/upgrades.ts';
import type { RawFields, RawHistory } from '../src/infrastructure/atlassian/raw.ts';
import type { HttpRequest } from '../src/infrastructure/http.ts';
import type { AgentCost } from '../src/interface/agentCosts.ts';
import type { AgentReceipt } from '../src/interface/agentReceipts.ts';

/** A person of the team. */
type Member = Team['members'][number];

/** One field change of a Jira history. */
type RawChange = NonNullable<RawHistory['items']>[number];

/** An invented email at Acme: `dana@acme.example` by default. */
export function makeEmail(name = 'dana', domain = 'acme.example'): string {
  return `${name}@${domain}`;
}

/** Dana, developer `dev-1`: 40 hours a week, no aliases, no email, never away. */
export function makeMember(over: Partial<Member> = {}): Member {
  return { id: 'dev-1', name: 'Dana', weekHours: 40, aliases: [], email: '', away: [], ...over };
}

/** An event of a whole day on 2 Dec 2026 that names Danka, put in by nobody known. */
export function makeTimeOff(over: Partial<TimeOff> = {}): TimeOff {
  const day = { first: '2026-12-02', last: '2026-12-02', hours: null };
  return { id: 'event-1', summary: 'Vacation — Danka', ...day, creator: '', ...over };
}

/** Makes what is said of any action: a fresh one each time, with only the parts given in place of the usual ones. */
type EntryFactory<Said> = <A extends string>(action: A, over?: Partial<Said & { action: A }>) => Said & { action: A };

/** The factory of the entries that say this of their action unless a test says otherwise. */
export function entryFactory<Said extends object>(said: Said): EntryFactory<Said> {
  return (action, over = {}) => ({ action, ...said, ...over });
}

/** A change Dana made on 3 Dec 2026 at 14:05, with no comment. */
export const makeLogEntry = entryFactory<Omit<LogEntry<string>, 'action'>>({
  at: '2026-12-03T14:05',
  by: 'dev-1',
  summary: 'Received',
  comment: '',
});

/** A receipt of 1,000 EUR on 2 Dec 2026, at a rate set by hand. */
export function makeReceipt(over: Partial<StoredReceipt> = {}): StoredReceipt {
  return { date: '2026-12-02', amount: moneyOf(1000, 'EUR'), rate: 1.15, rateSource: 'manual', ...over };
}

/** A receipt of 150.50 EUR on 3 Dec 2026 against invoice A-1, at the NBU's rate. */
export function makeInvoicedReceipt(over: Partial<StoredReceipt> = {}): StoredReceipt {
  return makeReceipt({
    date: '2026-12-03',
    amount: moneyOf(150.5, 'EUR'),
    invoice: 'A-1',
    rate: 1.0749,
    rateSource: 'nbu',
    ...over,
  });
}

/** A monthly team plan of 30 USD for three seats of project alpha through 2026, owned by nobody. */
export function makeStoredTool(over: Partial<StoredCost> = {}): StoredCost {
  return {
    id: 'CO-002',
    kind: 'tool',
    title: 'Team plan',
    vendor: 'Acme Tools',
    project: 'alpha',
    amount: moneyOf(30, 'USD'),
    billing: 'month',
    from: '2026-01-01',
    to: '2026-12-31',
    seats: 3,
    owner: null,
    note: '',
    log: [],
    ...over,
  };
}

/** A referral fee of 300 EUR paid once by Dana for the fixtures' first payment, at the NBU's rate. */
export function makeStoredFee(over: Partial<StoredCost> = {}): StoredCost {
  return makeStoredTool({
    id: 'CO-001',
    kind: 'fee',
    title: 'Referral fee',
    vendor: 'Partner Studio',
    project: null,
    payments: ['PL-1'],
    amount: moneyOf(300, 'EUR'),
    billing: 'once',
    from: '2026-02-01',
    to: null,
    seats: null,
    owner: 'dev-1',
    rate: 1.08,
    rateSource: 'nbu',
    ...over,
  });
}

/** A Jira status change from To Do (1) to Done (3). */
export function makeChange(over: Partial<RawChange> = {}): RawChange {
  return { field: 'status', fieldId: 'status', from: '1', to: '3', toString: 'Done', ...over };
}

/** The fields Jira gives a story in progress, assigned and due on 4 Dec 2026, under an epic. */
export function makeFields(over: Partial<RawFields> = {}): RawFields {
  return {
    summary: 'Launch',
    issuetype: { name: 'Story' },
    status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
    assignee: { accountId: 'acc-1' },
    parent: { key: 'AC-68' },
    duedate: '2026-12-04',
    updated: '2026-12-01T10:00:00.000+0200',
    ...over,
  };
}

/** A GET of `url` with no headers, given up after five seconds. */
export function makeRequest(url: string, over: Partial<HttpRequest> = {}): HttpRequest {
  return { method: 'GET', url, headers: {}, timeout: 5, ...over };
}

/** What an agent sends to record 100 EUR received on the fixtures' first payment on 2 Dec 2026, for Dev One. */
export function makeAgentReceipt(over: Partial<AgentReceipt> = {}): AgentReceipt {
  return { payment: 'PL-1', date: '2026-12-02', amount: 100, by: 'dev-1', comment: 'from the bank statement', ...over };
}

/** What an agent sends to record a monthly 30 USD tool from 1 Dec 2026, on Dev One's behalf. */
export function makeAgentCost(over: Partial<AgentCost> = {}): AgentCost {
  return {
    ...{ kind: 'tool', title: 'Design seats', vendor: 'Acme', project: null, amount: 30, currency: 'USD' },
    ...{ billing: 'month', from: '2026-12-01', by: 'dev-1', comment: 'new seat' },
    ...over,
  };
}

/** The address a client of these tests is sent back to: a port on its own machine. */
export const CALLBACK = 'http://localhost:4100/callback';

/** The copy's MCP entry in these tests. */
export const RESOURCE = 'https://vikha.acme.example/mcp';

/** A PKCE verifier whose challenge, as the counting secrets make it, is 43 times `c`. */
export const VERIFIER = `${'c'.repeat(43)}-verifier`;

/** The Acme Agent registering one redirect URI on its own machine. */
export function makeRegistration(over: Partial<Registration> = {}): Registration {
  return { name: 'Acme Agent', redirectUris: [CALLBACK], ...over };
}

/** The first client asking for a code, with an S256 challenge, its state and the copy's MCP entry. */
export function makeAuthorizationAsk(over: Partial<AuthorizationAsk> = {}): AuthorizationAsk {
  return {
    responseType: 'code',
    clientId: 'client-1',
    redirectUri: CALLBACK,
    challenge: 'c'.repeat(43),
    challengeMethod: 'S256',
    state: 'state-1',
    resource: RESOURCE,
    ...over,
  };
}

/** A step that renames the invented recorded migration 0001_acme, checked first. */
export function makeUpgradeStep(over: Partial<UpgradeStep> = {}): UpgradeStep {
  return {
    ...{ id: 'rename-acme', runs: 'sql', what: 'Rename the recorded migration 0001_acme.' },
    appliesIf: "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
    action: "UPDATE schema_migrations SET version = '20270101000000_acme' WHERE version = '0001_acme'",
    verify: "SELECT NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '0001_acme')",
    undo: "UPDATE schema_migrations SET version = '0001_acme' WHERE version = '20270101000000_acme'",
    ...over,
  };
}

/** The first client exchanging the first code with the verifier that answers its challenge. */
export function makeTokenAsk(over: Partial<TokenAsk> = {}): TokenAsk {
  return {
    clientId: 'client-1',
    code: 'secret-1',
    redirectUri: CALLBACK,
    verifier: VERIFIER,
    resource: RESOURCE,
    ...over,
  };
}

/** Dana as the person who allowed a client, by her sign-in email and her name at the consent. */
export function makeGrantPerson(over: Partial<GrantPerson> = {}): GrantPerson {
  return { email: makeEmail(), name: 'Dana', ...over };
}

/** The first client's read-only grant on the copy's MCP entry, started at the stopped clock's second. */
export function makeGrant(over: Partial<Grant> = {}): Grant {
  return {
    id: 'client-2',
    workspace: 'workspace-1',
    connection: 'client-2',
    client: 'client-1',
    rights: 'read',
    resource: RESOURCE,
    connectedAt: 1_800_000_000,
    person: null,
    ...over,
  };
}

/** The first client's read-only grant as Settings lists it, never used, allowed by nobody. */
export function makeConnection(over: Partial<Connection> = {}): Connection {
  return {
    grant: 'client-2',
    name: 'Acme Agent',
    connectedAt: 1_800_000_000,
    lastUsedAt: null,
    rights: 'read',
    person: null,
    ...over,
  };
}

/** A read-only code of the first client, kept as a SHA-256, until 15 Jan 2027 plus five minutes. */
export function makeIssuedCode(over: Partial<IssuedCode> = {}): IssuedCode {
  return {
    digest: 'a'.repeat(64),
    connection: 'client-2',
    client: 'client-1',
    redirectUri: CALLBACK,
    challenge: 'c'.repeat(43),
    resource: RESOURCE,
    expiresAt: 1_800_000_300,
    places: [{ workspace: 'workspace-1', rights: 'read', person: null }],
    ...over,
  };
}

/** What the first access token opens: the first workspace, to read, for an hour, unless changed. */
export function makeVerified(over: Partial<Verified> = {}): Verified {
  return {
    client: 'client-1',
    resource: RESOURCE,
    rights: 'read',
    grants: [makeGrant()],
    expiresAt: 1_800_003_600,
    digest: 'sha:secret-2',
    ...over,
  };
}

/** The Acme Agent as it registered, unless changed. */
export function makeAgentClient(over: Partial<AgentClient> = {}): AgentClient {
  return { id: 'client-1', name: 'Acme Agent', redirectUris: [CALLBACK], ...over };
}

/** The `n`th access token of the first client, kept as a SHA-256 (`n` in hex), until 15 Jan 2027 plus an hour. */
export function makeIssuedToken(n = 1, over: Partial<IssuedToken> = {}): IssuedToken {
  return {
    digest: n.toString(16).padStart(64, '0'),
    kind: 'access',
    expiresAt: 1_800_003_600,
    ...over,
  };
}

/** The breaking release 1.2.0: any older copy may take it at once, no stop, one step, no check after. */
export function makeReleaseUpgrade(over: Partial<ReleaseUpgrade> = {}): ReleaseUpgrade {
  return { version: '1.2.0', minFrom: null, isStop: false, steps: [makeUpgradeStep()], postChecks: [], ...over };
}

/** What a run reads and where it prints, as `main.ts` gives them from the process. */
interface RunIo {
  readonly input: () => Promise<string>;
  readonly print: (text: string) => void;
}

/** A run's world: the given parts, with an empty input and output that goes nowhere (a test that prints gives its own). */
export function makeWorld<Parts extends object>(parts: Parts): RunIo & Parts {
  return { input: () => Promise.resolve(''), print: () => undefined, ...parts };
}
