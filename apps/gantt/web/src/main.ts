// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: the session first, then the server as the source of all the page shows and keeps, wired to it.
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
import { watchedIn } from './presentation/watching.ts';
import { openConnectionsPart } from './presentation/connections.ts';
import { ownedWorkspace } from './application/agentKey.ts';
import { httpAgentKey } from './infrastructure/httpAgentKey.ts';
import { open, refresh } from './application/loadPlan.ts';
import { savingProps } from './presentation/savingProps.ts';
import { OwnTasksKeeper } from './application/ownTasks.ts';
import { WorkKeeper } from './application/work.ts';
import { keepSettings, SettingsKeeper, startPage } from './application/settings.ts';
import { VersionWatch } from './application/versionWatch.ts';
import { httpUpdates } from './infrastructure/httpUpdates.ts';
import { httpBackup } from './infrastructure/httpBackup.ts';
import { browserFiles } from './presentation/browserFiles.ts';
import { openBackup } from './presentation/backup.ts';
import { followVersions } from './presentation/versionProps.ts';
import { httpPlanSource } from './infrastructure/httpPlanSource.ts';
import { httpKept } from './infrastructure/httpKept.ts';
import { httpProblems } from './infrastructure/httpProblems.ts';
import { ProblemsKeeper } from './application/problems.ts';
import { OwnNotes } from './application/notes.ts';
import { httpSettings } from './infrastructure/httpSettings.ts';
import { httpTeamCalendar } from './infrastructure/httpTeamCalendar.ts';
import { httpWorkspaceView } from './infrastructure/httpWorkspaceView.ts';
import { httpCopySignIn } from './infrastructure/httpCopySignIn.ts';
import { openGoogleSignIn } from './presentation/googleSignIn.ts';
import { WorkspaceSetupKeeper } from './application/workspaceSetup.ts';
import { withAddress } from './presentation/workspaceMove.ts';
import { openSetup } from './presentation/workspaceSetup.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { atItsAddress } from './presentation/openedAddress.ts';
import { lettingIn } from './presentation/accountWindow.ts';
import { arrive } from './presentation/arriving.ts';
import { mountInvitation } from './presentation/invitation.ts';
import { asidesOf } from './presentation/asides.ts';
import { inviting } from './application/invitation.ts';
import { readingOf } from './application/rolesKept.ts';
import { httpRoles } from './infrastructure/httpRoles.ts';
import { roleSaving } from './presentation/roles.ts';
import { httpInvitations } from './infrastructure/httpInvitations.ts';
import { mountSignIn, startOf } from './presentation/signIn.ts';
import { mountSignInHere } from './presentation/signInHere.ts';
import { canManageCopy, readSession, type PageSession } from './application/session.ts';
import { signingInAgain, takeSignedOut } from './presentation/signedOut.ts';
import { httpEntry } from './infrastructure/httpEntry.ts';
import { moveToHttps } from './application/secureAddress.ts';
import { httpsProbe } from './infrastructure/httpsProbe.ts';
import { readsMembers } from './application/who.ts';
import { signedInHere, type Entered } from './presentation/signedInHere.ts';
import { httpWorkspaces } from './infrastructure/httpWorkspaces.ts';
import { httpWaitingInvitations } from './infrastructure/httpWaitingInvitations.ts';
import { EnteredWorkspaces } from './application/enteredWorkspaces.ts';
import { readWorkspaces } from './application/workspaces.ts';
import { stepsAddress } from './presentation/workspaceSteps.ts';
import { minuteIn } from './domain/wallClock.ts';
import { mountNoWorkspace } from './presentation/noWorkspace.ts';
import { waysOn } from './presentation/leading.ts';
import { comingBack, type SigningAway } from './presentation/signInAway.ts';
import { tabAwayChoice } from './infrastructure/tabAwayChoice.ts';
import { ownerActsIn } from './presentation/deleting.ts';
import { httpWorkspace } from './infrastructure/httpWorkspace.ts';
import { listenUncaught } from './presentation/uncaught.ts';

/** The browser's fetch, as every server call of the page takes it. */
const fetchHere = (input: string, init: RequestInit): Promise<Response> => window.fetch(input, init);
const reporter = serverReporter(fetchHere, consoleLine);
listenUncaught(window, reporter);
const [source, keeper] = [httpPlanSource(fetchHere), new SettingsKeeper(httpSettings(fetchHere))];
const setups = new WorkspaceSetupKeeper(httpWorkspaceView(fetchHere), { settings: keeper, reporter });
const [letIn, kept] = [lettingIn(window, httpTeamCalendar(fetchHere)), httpKept(fetchHere)];
const problems = new ProblemsKeeper(httpProblems(fetchHere));
const [notes, members, tasks] = [new OwnNotes(kept.notes), httpMembers(fetchHere), new OwnTasksKeeper(kept.tasks)];
const connections = new ConnectionsKeeper(httpConnections(fetchHere), window.location.origin);
const saving = { source: httpBackup(fetchHere), places: browserFiles(window), words: window.Vikha, reporter };
/** The page as last drawn, so a new answer about versions draws it again. */
let last: Parameters<ReturnType<typeof mountPage>> = ['loading', null];
/** Draw the page again as last drawn; nothing until the plan is open. */
let redraw = (): void => undefined;
/** Load the page again where it is: from the version or the workspace just changed. */
const reloadHere = (): void => {
  window.location.reload();
};
/** Draw the page again as it stands by then. */
const redrawn = (): void => {
  redraw();
};
const agentKey = { source: httpAgentKey(fetchHere), reporter, redraw: redrawn };
/** Go to another page of the copy, or to another of its addresses; be led there. */
const { go: goTo, lead } = waysOn(window);
/** The tasks' statuses and types, drawn again as the server has them when somebody changed them under a form. */
const work = new WorkKeeper({
  store: kept.work,
  plan: source,
  draw: (opened) => {
    last = [opened, last[1]];
    redraw();
  },
  reporter,
});
/** What the server runs, as last answered. */
const versions = new VersionWatch({
  source: httpUpdates(fetchHere),
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  reload: reloadHere,
  redraw: redrawn,
  reporter,
});
const { session: sessions, enter } = httpEntry(fetchHere, reporter);
const invitations = { server: httpInvitations(fetchHere), reporter };
/** What signing out goes through: whoever is left in the browser goes on, else the sign-in says who is out. */
const leaving = { sessions, reporter, go: goTo, toSignIn: signingInAgain(window, reloadHere) };
/** The copy's workspaces at the server, and where a failure to reach them goes. */
const workspaces = { source: httpWorkspaces(fetchHere), reporter };
/** The pages opened in place of the copy, by a person who is in or an account that waits for a workspace. */
const asides = asidesOf(window, { workspaces, invited: httpWaitingInvitations(fetchHere), store: kept.profile, enter });

/** What was chosen for an AI client before a sign-in to one more workspace, and coming back to it. */
const away = tabAwayChoice(window.sessionStorage, { clock: () => new Date(), reporter });
const back = comingBack(window, { ...workspaces, store: away });

/** The switcher's wiring: a switch at the server then a reload, an add's steps, signing in again, drawing again. */
const switcherWiring = {
  switching: { ...workspaces, reload: reloadHere, go: goTo },
  add: (): void => {
    goTo(stepsAddress(window.location.hash));
  },
  start: (way: string): void => {
    goTo(startOf(way));
  },
  redraw: redrawn,
};

/** The workspace at the server, to delete, who is in once it is, where its owner goes then, and the page drawn again. */
const deleting = { workspace: httpWorkspace(fetchHere), session: sessions, reporter, go: goTo, redraw: redrawn };

/** What the person's own menu and the switcher go through. */
const roles = readingOf(window.Vikha.GanttRoles);
const making = { store: httpRoles(fetchHere), words: window.Vikha, reporter };
const here = { place: window.location.host, words: window.Vikha, leaving, switcher: switcherWiring };

/** What only the page opened for a person has, and shows even over an open window; the rest is the page's own. */
type OpenedParts = Pick<Parameters<typeof rereading>[0], 'team' | 'copySignIn' | 'workspaces' | 'draw'> & {
  readonly readOver: () => Promise<void>;
};

/** Keep the page, once drawn, up with what others change, from the state it started in. */
function follow({ readOver, ...opened }: OpenedParts, started: PageState): void {
  new ChangesFollower({
    stream: httpChanges(window.EventSource),
    ...watchedIn(window),
    read: rereading({ plan: source, settings: keeper, setup: setups, problems, tasks, ...opened }, started),
    readOver,
    reload: reloadHere,
    reporter,
  }).start();
}

/** Open the plan for this session: the person signed in, or entered by name on the copy's own machine. */
function openPlan(session: PageSession, entered: Entered, signing: SigningAway): void {
  const workspace = ownedWorkspace(session, entered.workspaces.rows());
  const clients = openConnectionsPart(connections, { ...agentKey, workspace }, signing);
  const today = minuteIn(new Date(), new Intl.DateTimeFormat().resolvedOptions().timeZone).slice(0, 10);
  const people = openTeam(new MembersKeeper(members, roles, session.person), reporter, readsMembers(session));
  const owner = session.person?.role === 'owner' ? ownerActsIn(entered.workspaces, deleting) : null;
  const setup = openSetup(setups, reporter, { owner, letIn });
  const backup = openBackup({ ...saving, clock: () => new Date() }, canManageCopy(session));
  const copySignIn = openGoogleSignIn(httpCopySignIn(fetchHere), { reporter, go: goTo, redraw: redrawn });
  const page = mountPage({
    signedIn: signedInHere(session, entered, here),
    window,
    versionProps: () => backup.beside(versions, VIKHA_PAGE),
    connections: clients.props,
    workspace: () => withAddress(setup.props(), { ...workspaces, rows: entered.workspaces.rows(), window, go: goTo }),
    copySignIn: copySignIn.props,
    problems: () => problems.shown(),
    notes: () => notes.props(),
    team: () => ({ ...people.state(), ...roleSaving(people, making), ...inviting({ ...invitations, roles }, today) }),
    today,
    clock: () => new Date(),
    onRefresh: () => refresh(source),
    /** GanttApp says a refused change itself; any failure but a stale save also goes to the reporter. */
    onSettings: (reported) => versions.night.keep(reported, (shared) => keepSettings({ keeper, reporter }, shared)),
    ...savingProps({ ...kept, work, tasks, reporter }),
    hearing: [work, tasks],
  });
  const [draw, parts] = [atItsAddress(window, page), [people, setup, copySignIn, backup].map(({ opened }) => opened)];
  const ready = Promise.all([...parts, problems.open(reporter), notes.open(reporter)]);
  const show = drawnAfter(ready, (...state: Parameters<typeof draw>) => {
    last = state;
    redraw = () => {
      draw(last[0], versions.night.over(last[1]));
    };
    redraw();
  });
  void Promise.all([startPage({ keeper, reporter }, () => open(source, reporter), show), ready]).then(([state]) => {
    follow({ team: people, copySignIn, workspaces: entered.workspaces, draw: show, readOver: clients.again }, state);
  });
  followVersions(watchedIn(window), versions);
}

/** Right after entering: what `asides.ts` opens in place of the plan, else the plan. */
async function openEntered(session: PageSession, refusal: Entered['refusal']): Promise<void> {
  const { person } = session;
  const rows = person === null ? null : await readWorkspaces(workspaces.source, reporter);
  const { isLeaving, ...signing } = await back.entered(session, rows, refusal);
  if (isLeaving) return;
  if (person !== null && (await asides.choose({ ...session, person }, rows, refusal))) return;
  openPlan(session, { refusal, workspaces: new EnteredWorkspaces(workspaces.source, rows) }, signing);
}

/** Who signed out on the page before this one, taken whatever is shown. */
const signedOut = takeSignedOut(window);

void moveToHttps({ location: window.location, probe: httpsProbe(fetchHere), reporter }).then(async (isMoving) => {
  if (isMoving) return;
  const session = await readSession(sessions, reporter);
  arrive(window, session, {
    nowhere: mountNoWorkspace,
    lead,
    sayWho: (who) => {
      mountSignInHere(window, who, { enter, signedOut });
    },
    signIn: (at, nobody) => {
      mountSignIn(at, { ...nobody, signedOut });
    },
    invite: (invited) => void mountInvitation(window, invited, { ...invitations, ...workspaces }),
    make: (making) => void asides.make(making),
    join: (person) => void asides.join(person),
    pick: (picking) => void asides.pick(picking),
    wait: (session) => void back.outside(session.waiting, () => asides.wait(session)),
    open: (entered, refusal) => void openEntered(entered, refusal),
  });
});
