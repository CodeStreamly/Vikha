// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: the session first, then the server as the source of the plan, settings, the workspace's setup, payments, procurements, decisions about problems and the connected AI clients, wired to the page.
 *
 * @remarks
 * Bundled into `dist/host.js`.
 */
import { ConnectionsKeeper, drawnAfter } from './application/connections.ts';
import { httpConnections } from './infrastructure/httpConnections.ts';
import { httpMembers } from './infrastructure/httpMembers.ts';
import { MembersKeeper } from './application/members.ts';
import { openTeam } from './presentation/members.ts';
import { ChangesFollower } from './application/changes.ts';
import { rereading, type PageState } from './application/rereading.ts';
import { httpChanges } from './infrastructure/httpChanges.ts';
import { presenceIn, pulseIn, windowsIn } from './presentation/watching.ts';
import { openClients } from './presentation/connections.ts';
import { open, refresh } from './application/loadPlan.ts';
import { savingProps } from './presentation/savingProps.ts';
import { keepSettings, SettingsKeeper, startPage } from './application/settings.ts';
import { VersionWatch } from './application/versionWatch.ts';
import { httpUpdates } from './infrastructure/httpUpdates.ts';
import { versionProps } from './presentation/versionProps.ts';
import { httpPlanSource } from './infrastructure/httpPlanSource.ts';
import { httpKept } from './infrastructure/httpKept.ts';
import { httpProblems } from './infrastructure/httpProblems.ts';
import { ProblemsKeeper } from './application/problems.ts';
import { OwnNotes } from './application/notes.ts';
import { httpSettings } from './infrastructure/httpSettings.ts';
import { httpTeamCalendar } from './infrastructure/httpTeamCalendar.ts';
import { httpWorkspaceView } from './infrastructure/httpWorkspaceView.ts';
import { WorkspaceSetupKeeper } from './application/workspaceSetup.ts';
import { withAddress } from './presentation/workspaceMove.ts';
import { openSetup, type OwnerActs } from './presentation/workspaceSetup.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { lettingIn } from './presentation/accountWindow.ts';
import { arrive } from './presentation/arriving.ts';
import { mountInvitation } from './presentation/invitation.ts';
import { asidesOf } from './presentation/asides.ts';
import { inviting } from './application/invitation.ts';
import { httpInvitations } from './infrastructure/httpInvitations.ts';
import { mountSignIn, startOf } from './presentation/signIn.ts';
import { mountSignInHere } from './presentation/signInHere.ts';
import { readSession, signOut, type PageSession } from './application/session.ts';
import { httpEntry } from './infrastructure/httpEntry.ts';
import { moveToHttps } from './application/secureAddress.ts';
import { httpsProbe } from './infrastructure/httpsProbe.ts';
import { readsMembers } from './application/who.ts';
import { httpMatch } from './infrastructure/httpMatch.ts';
import { mustMatch, readMatch, skipMatch, type MatchOffer } from './application/match.ts';
import { matchProps, mountMatch } from './presentation/match.ts';
import type { SignedInHere } from './presentation/signedIn.ts';
import { switcherOf } from './presentation/switcher.ts';
import { httpWorkspaces } from './infrastructure/httpWorkspaces.ts';
import { httpWaitingInvitations } from './infrastructure/httpWaitingInvitations.ts';
import { EnteredWorkspaces, readWorkspaces } from './application/workspaces.ts';
import { stepsAddress } from './presentation/workspaceSteps.ts';
import { mountNoWorkspace } from './presentation/noWorkspace.ts';
import { deleteWorkspace } from './application/workspaceDelete.ts';
import { httpWorkspace } from './infrastructure/httpWorkspace.ts';
import { listenUncaught } from './presentation/uncaught.ts';

/** The browser's fetch, as every server call of the page takes it. */
const fetchHere = (input: string, init: RequestInit): Promise<Response> => window.fetch(input, init);
const reporter = serverReporter(fetchHere, consoleLine);
listenUncaught(window, reporter);
const source = httpPlanSource(fetchHere);
const settings = httpSettings(fetchHere);
const keeper = new SettingsKeeper(settings);
const setups = new WorkspaceSetupKeeper(httpWorkspaceView(fetchHere), { settings: keeper, reporter });
const letIn = lettingIn(window, httpTeamCalendar(fetchHere));
const kept = httpKept(fetchHere);
const problems = new ProblemsKeeper(httpProblems(fetchHere));
const notes = new OwnNotes(kept.notes);
const members = httpMembers(fetchHere);
const connections = new ConnectionsKeeper(httpConnections(fetchHere), `${window.location.origin}/mcp`);
/** How often an open page asks about versions: every five minutes, as long as the server keeps the release list. */
const VERSION_CHECK_MS = 300_000;
/** The page as last drawn, so a new answer about versions draws it again. */
let last: Parameters<ReturnType<typeof mountPage>> = ['loading', null];
/** Draw the page again as last drawn; nothing until the plan is open. */
let redraw = (): void => undefined;
/** Load the page again where it is: from the version, the workspace or the match just changed. */
const reloadHere = (): void => {
  window.location.reload();
};
/** Go to another page of the copy, or to another of its addresses. */
const goTo = (url: string): void => {
  window.location.assign(url);
};
/** What the server runs, as last answered. */
const versions = new VersionWatch({
  source: httpUpdates(fetchHere),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  reload: reloadHere,
  redraw: () => {
    redraw();
  },
  reporter,
});
const { session: sessions, enter } = httpEntry(fetchHere, reporter);
const matches = httpMatch(fetchHere);
const invitations = { server: httpInvitations(fetchHere), reporter };

/** Keep a match (null: nobody), then reload; a refusal goes back to TrackerMatch, which shows it. */
const keepMatch = (person: string | null): Promise<void> => matches.keep(person).then(reloadHere);

/** Sign out (where nobody signs in, forget who entered), then reload onto the sign-in screen or the first visit. */
const signOutHere = (): void => {
  void signOut(sessions, reporter, reloadHere);
};

/** The copy's workspaces at the server, and where a failure to reach them goes. */
const workspaces = { source: httpWorkspaces(fetchHere), reporter };

/** The pages opened in place of the copy, by a person who is in or an account that waits for a workspace. */
const [invited, store] = [httpWaitingInvitations(fetchHere), kept.profile];
const asides = asidesOf(window, { workspaces, invited, store, enter });

/** The switcher's wiring: a switch at the server then a reload, the steps of an add, signing in again, drawing again. */
const switcherWiring = {
  switching: { ...workspaces, reload: reloadHere, go: goTo },
  add: (): void => {
    goTo(stepsAddress(window.location.hash));
  },
  start: (way: string): void => {
    goTo(startOf(way));
  },
  redraw: (): void => {
    redraw();
  },
};

/** What the workspace's owner alone does in its settings: delete it, then the copy's start; the example's delete draws again. */
const ownerActs: OwnerActs = {
  remove: (asked) => deleteWorkspace({ workspace: httpWorkspace(fetchHere), reporter, go: goTo }, asked),
  redraw: switcherWiring.redraw,
};

/** What the page shows of the person who entered: who they are in the tracker, their workspaces, a sign-in refused. */
interface Entered extends Pick<SignedInHere, 'refusal'> {
  readonly offer: MatchOffer | null;
  readonly workspaces: EnteredWorkspaces;
}

/** The person signed in, or entered by name, as the page shows them: here, their way out, who they are in the tracker. */
function signedInHere(session: PageSession, entered: Entered): SignedInHere | null {
  if (session.person === null) return null;
  const tracker = matchProps(entered.offer, keepMatch);
  const switcher = switcherOf(() => entered.workspaces.rows(), { ...switcherWiring, ways: session.ways });
  const { refusal } = entered;
  return { ...session.person, place: window.location.host, onSignOut: signOutHere, tracker, switcher, refusal };
}

/** The parts only the page opened for a person has, and what it shows even over an open window; the rest are the page's own keepers. */
type OpenedParts = Pick<Parameters<typeof rereading>[0], 'team' | 'workspaces' | 'draw'> & {
  readonly readOver: () => Promise<void>;
};

/** Keep the page, once drawn, up with what others change, from the state it started in. */
function follow({ readOver, ...opened }: OpenedParts, started: PageState): void {
  new ChangesFollower({
    stream: httpChanges(window.EventSource),
    presence: presenceIn(window),
    pulse: pulseIn(window),
    windows: windowsIn(window),
    read: rereading({ plan: source, settings: keeper, setup: setups, problems, ...opened }, started),
    readOver,
    reload: reloadHere,
    reporter,
  }).start();
}

/** Open the plan for this session: the person signed in, or entered by name on the copy's own machine. */
function openPlan(session: PageSession, entered: Entered): void {
  const clients = openClients(connections, reporter, switcherWiring.redraw);
  const today = new Date().toISOString().slice(0, 10);
  const people = openTeam(new MembersKeeper(members, session.person), reporter, readsMembers(session));
  const setup = openSetup(setups, reporter, { owner: session.person?.role === 'owner' ? ownerActs : null, letIn });
  const draw = mountPage({
    signedIn: signedInHere(session, entered),
    window,
    versionProps: () => versionProps(versions.shown(), VIKHA_PAGE, versions.actions),
    connections: clients.props,
    workspace: () => withAddress(setup.props(), { ...workspaces, rows: entered.workspaces.rows(), window, go: goTo }),
    problems: () => problems.shown(),
    notes: () => notes.props(),
    team: () => ({ ...people.state(), ...inviting(invitations, today) }),
    today,
    clock: () => new Date(),
    onRefresh: () => refresh(source),
    /** GanttApp says a refused change itself; any failure but a stale save also goes to the reporter. */
    onSettings: (reported) => keepSettings({ keeper, reporter }, reported),
    ...savingProps({ ...kept, reporter }),
  });
  const ready = Promise.all([people.opened, setup.opened, problems.open(reporter), notes.open(reporter)]);
  const show = drawnAfter(ready, (...state: Parameters<typeof draw>) => {
    last = state;
    draw(...state);
    redraw = () => {
      draw(...last);
    };
  });
  void Promise.all([startPage({ keeper, reporter }, () => open(source, reporter), show), ready]).then(([state]) => {
    follow({ team: people, workspaces: entered.workspaces, draw: show, readOver: clients.again }, state);
  });
  void versions.read();
  setInterval(() => void versions.read(), VERSION_CHECK_MS);
}

/** Entering a copy on its own machine: a name of the copy's, another typed, or Google; then the chart opens again. */
function sayWho(session: PageSession): void {
  mountSignInHere(window, session, { enter });
}

/**
 * Right after entering: the list to pick from, when none of the person's workspaces is open and there are several or an
 * invitation waits; then «Which of these is you?» once, when the copy pulls a tracker; else the plan.
 */
async function openEntered(session: PageSession, refusal: string | null): Promise<void> {
  const { person } = session;
  const [offer, rows] =
    person === null
      ? [null, null]
      : await Promise.all([readMatch(matches, reporter), readWorkspaces(workspaces.source, reporter)]);
  if (person !== null && (await asides.choose({ ...session, person }, rows))) return;
  if (!mustMatch(offer)) {
    openPlan(session, { offer, refusal, workspaces: new EnteredWorkspaces(workspaces.source, rows) });
    return;
  }
  mountMatch(window, offer, { onMatch: keepMatch, onSkip: () => void skipMatch(matches, reporter, reloadHere) });
}

void moveToHttps({ location: window.location, probe: httpsProbe(fetchHere), reporter }).then(async (isMoving) => {
  if (isMoving) return;
  const session = await readSession(sessions, reporter);
  arrive(window, session, {
    nowhere: mountNoWorkspace,
    sayWho,
    signIn: mountSignIn,
    invite: (invited) => void mountInvitation(window, invited, { ...invitations, ...workspaces }),
    make: (person) => void asides.make(person),
    join: (person) => void asides.join(person),
    pick: (picking) => void asides.pick(picking),
    wait: (waiting) => void asides.wait(waiting),
    open: (entered, refusal) => void openEntered(entered, refusal),
  });
});
