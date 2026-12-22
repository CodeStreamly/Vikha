// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: the session first, then the server as the source of the plan, settings, the workspace's setup, payments, procurements and the connected AI clients, wired to the page.
 *
 * @remarks
 * Bundled into `dist/host.js`.
 */
import { saveCost } from './application/costs.ts';
import { ConnectionsKeeper, drawnAfter, openConnections } from './application/connections.ts';
import type { GanttAppProps, McpState, MemberChange, WorkspaceMember } from '../../design-system/index.d.ts';
import { httpConnections } from './infrastructure/httpConnections.ts';
import { httpMembers } from './infrastructure/httpMembers.ts';
import { MembersKeeper, openMembers } from './application/members.ts';
import type { TeamState } from './presentation/members.ts';
import { connectionProps } from './presentation/connections.ts';
import { open, refresh } from './application/loadPlan.ts';
import { officialRate, saveReceipt } from './application/payments.ts';
import { keepSettings, SettingsKeeper, startPage } from './application/settings.ts';
import { readUpdates, startUpdate, type Following, checkUpdates } from './application/updates.ts';
import type { ServerUpdates } from '@vikha/domain';
import { httpUpdates } from './infrastructure/httpUpdates.ts';
import { versionProps, type PageBuild } from './presentation/versionProps.ts';
import { httpPayments } from './infrastructure/httpPayments.ts';
import { httpPlanSource } from './infrastructure/httpPlanSource.ts';
import { httpSettings } from './infrastructure/httpSettings.ts';
import { httpWorkspaceView } from './infrastructure/httpWorkspaceView.ts';
import { openWorkspaceSetup, WorkspaceSetupKeeper } from './application/workspaceSetup.ts';
import { workspaceSetupProps } from './presentation/workspaceSetup.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { mountSignIn, startOf } from './presentation/signIn.ts';
import { mustSignIn, readSession, signOut, type PageSession } from './application/session.ts';
import { httpSession } from './infrastructure/httpSession.ts';
import { moveToHttps } from './application/secureAddress.ts';
import { httpsProbe } from './infrastructure/httpsProbe.ts';
import { httpWho } from './infrastructure/httpWho.ts';
import { enterAs, mustSayWho, signInWays, signsIn } from './application/who.ts';
import { mountWho } from './presentation/who.ts';
import { httpMatch } from './infrastructure/httpMatch.ts';
import { mustMatch, readMatch, skipMatch, type MatchOffer } from './application/match.ts';
import { matchProps, mountMatch } from './presentation/match.ts';
import type { SignedInHere } from './presentation/signedIn.ts';
import { switcherOf } from './presentation/switcher.ts';
import { httpWorkspaces } from './infrastructure/httpWorkspaces.ts';
import { readWorkspaces, type WorkspaceRow } from './application/workspaces.ts';
import { listenUncaught } from './presentation/uncaught.ts';

/** The browser's fetch, as every server call of the page takes it. */
const fetchHere = (input: string, init: RequestInit): Promise<Response> => window.fetch(input, init);
const reporter = serverReporter(fetchHere, consoleLine);
listenUncaught(window, reporter);
const source = httpPlanSource(fetchHere);
const settings = httpSettings(fetchHere);
const payments = httpPayments(fetchHere);
const keeper = new SettingsKeeper(settings);
const setups = new WorkspaceSetupKeeper(httpWorkspaceView(fetchHere), {
  settings: keeper,
  reporter,
});
const team = new MembersKeeper(httpMembers(fetchHere));
const connections = new ConnectionsKeeper(httpConnections(fetchHere), `${window.location.origin}/mcp`);
/** How often an open page asks about versions: every five minutes, as long as the server keeps the release list. */
const VERSION_CHECK_MS = 300_000;
const updatesSource = httpUpdates(fetchHere);
/** The server's last answer about versions, and the page's own version: the one it was built from. */
const versions: { updates: ServerUpdates | null; page: PageBuild } = { updates: null, page: VIKHA_PAGE };
/** The page as last drawn, so a new answer about versions draws it again. */
let last: Parameters<ReturnType<typeof mountPage>> = ['loading', null];
/** Draw the page again as last drawn; nothing until the plan is open. */
let redraw = (): void => undefined;
const following: Following = {
  source: updatesSource,
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  reload: () => {
    window.location.reload();
  },
  draw: (updates) => {
    versions.updates = updates;
    redraw();
  },
  reporter,
};
const sessions = httpSession(fetchHere);
const matches = httpMatch(fetchHere);

/** Reload, so the session names the person as the tracker person they said they are. */
const reloadHere = (): void => {
  window.location.reload();
};

/** Keep a match (null: nobody), then reload; a refusal goes back to TrackerMatch, which shows it. */
const keepMatch = (person: string | null): Promise<void> => matches.keep(person).then(reloadHere);

/** Sign out (where nobody signs in, forget who entered), then reload onto the sign-in screen or the first visit. */
const signOutHere = (): void => {
  void signOut(sessions, reporter, reloadHere);
};

/**
 * Settings → Connections for this page: the clients as last read or saved, and when the first read is done.
 *
 * @remarks
 * GanttApp reads `mcp` once, when it mounts, so the page waits for `opened` before its first draw.
 */
function openClients(): { opened: Promise<void>; props: () => Pick<GanttAppProps, 'mcp' | 'onMcpSave'> } {
  let mcp: McpState | null = null;
  const onMcpSave = (next: McpState): Promise<McpState> =>
    connections.save(next).then((saved) => {
      mcp = saved;
      return saved;
    });
  const opened = openConnections(connections, reporter).then((read) => {
    mcp = read;
  });
  return { opened, props: () => connectionProps(mcp, onMcpSave) };
}

/**
 * «Team and access» for this page: the members as last read or saved, and when the first read is done.
 *
 * @remarks
 * A copy with no sign-in has no access of anyone's own (whoever enters on its machine is its owner), so it reads none.
 */
function openTeam(session: PageSession): { opened: Promise<void>; state: () => TeamState } {
  let members: WorkspaceMember[] | null = null;
  const onMemberSave = (member: WorkspaceMember, change: MemberChange): Promise<WorkspaceMember> =>
    team.save(member, change).then(async (saved) => {
      members = await team.read();
      return saved;
    });
  const opened =
    session.person === null || !signsIn(session)
      ? Promise.resolve()
      : openMembers(team, reporter).then((read) => {
          members = read;
        });
  return { opened, state: () => ({ members, onMemberSave }) };
}

/** Start the update the server offers, when it offers one. */
const onUpdate = (): void => {
  if (versions.updates !== null) void startUpdate(following, versions.updates);
};

/** The workspace's settings window for this page, and when its first read is done. */
function openSetup(): { opened: Promise<void>; props: () => ReturnType<typeof workspaceSetupProps> } {
  const opened = openWorkspaceSetup(setups, reporter);
  return { opened, props: () => workspaceSetupProps(setups.shown(), (next, why) => setups.save(next, why)) };
}

/** The switcher's wiring: a switch or an add at the server then a reload, signing in again, drawing again. */
const switcherWiring = {
  switching: { source: httpWorkspaces(fetchHere), reporter, reload: reloadHere },
  window,
  start: (way: string): void => {
    window.location.assign(startOf(way));
  },
  redraw: (): void => {
    redraw();
  },
};

/** What the page shows of the person who entered: who they are in the tracker, and the workspaces they entered. */
interface Entered {
  readonly offer: MatchOffer | null;
  readonly rows: readonly WorkspaceRow[] | null;
}

/** The person signed in, or entered by name, as the page shows them: here, their way out, who they are in the tracker. */
function signedInHere(session: PageSession, entered: Entered): SignedInHere | null {
  if (session.person === null) return null;
  const tracker = matchProps(entered.offer, keepMatch);
  const switcher = switcherOf(entered.rows, { ...switcherWiring, ways: session.ways });
  return { ...session.person, place: window.location.host, onSignOut: signOutHere, tracker, switcher };
}

/** Open the plan for this session: the person signed in, or entered by name on the copy's own machine. */
function openPlan(session: PageSession, entered: Entered): void {
  const clients = openClients();
  const [people, setup] = [openTeam(session), openSetup()];
  const draw = mountPage({
    signedIn: signedInHere(session, entered),
    window,
    versionProps: () =>
      versionProps(versions.updates, versions.page, { onUpdate, onCheck: () => checkUpdates(following) }),
    connections: clients.props,
    workspace: setup.props,
    team: people.state,
    today: new Date().toISOString().slice(0, 10),
    onRefresh: () => refresh(source),
    /** GanttApp says a refused change itself; any failure but a stale save also goes to the reporter. */
    onSettings: (reported) => keepSettings({ keeper, reporter }, reported),
    onPaymentSave: (payment, change) => saveReceipt(payments, payment, change),
    getRate: officialRate(payments, reporter),
    onCostSave: (cost, change) => saveCost(payments, cost, change),
  });
  redraw = () => {
    draw(...last);
  };
  void startPage(
    { keeper, reporter },
    () => open(source, reporter),
    drawnAfter(Promise.all([clients.opened, people.opened, setup.opened]), (...state: Parameters<typeof draw>) => {
      last = state;
      draw(...state);
    }),
  );
  /** Read the server's versions again and draw them. */
  const readVersions = (): Promise<void> =>
    readUpdates(updatesSource, reporter).then((updates) => {
      versions.updates = updates ?? versions.updates;
      redraw();
    });
  void readVersions();
  setInterval(() => void readVersions(), VERSION_CHECK_MS);
}

/** Entering a copy on its own machine: a name of the copy's, another typed, or Google; then the chart opens again. */
function sayWho(session: PageSession): void {
  const who = httpWho(fetchHere);
  mountWho(window, {
    enter: (name) => enterAs({ who, sessions, reporter }, name),
    entered: reloadHere,
    ways: signInWays(session),
    names: session.names,
    start: switcherWiring.start,
  });
}

/** Right after entering, «Which of these is you?» once, when the copy pulls a tracker; else the plan. */
async function openEntered(session: PageSession): Promise<void> {
  const [offer, rows] =
    session.person === null
      ? [null, null]
      : await Promise.all([readMatch(matches, reporter), readWorkspaces(switcherWiring.switching.source, reporter)]);
  if (!mustMatch(offer)) {
    openPlan(session, { offer, rows });
    return;
  }
  mountMatch(window, offer, { onMatch: keepMatch, onSkip: () => void skipMatch(matches, reporter, reloadHere) });
}

void moveToHttps({ location: window.location, probe: httpsProbe(fetchHere), reporter }).then(async (isMoving) => {
  if (isMoving) return;
  const session = await readSession(sessions, reporter);
  if (mustSayWho(session)) sayWho(session);
  else if (mustSignIn(session)) mountSignIn(window);
  else void openEntered(session);
});
