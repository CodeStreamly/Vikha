// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The composition root: the session first, then the server as the source of the plan, settings, payments, procurements and the connected AI clients, wired to the page.
 *
 * @remarks
 * Bundled into `dist/host.js`.
 */
import { saveCost } from './application/costs.ts';
import { ConnectionsKeeper, drawnAfter, openConnections } from './application/connections.ts';
import type { GanttAppProps, McpState } from '../../design-system/index.d.ts';
import { httpConnections } from './infrastructure/httpConnections.ts';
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
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountPage } from './presentation/ganttPage.ts';
import { mountSignIn } from './presentation/signIn.ts';
import { mustSignIn, readSession, signOut, type PageSession } from './application/session.ts';
import { httpSession } from './infrastructure/httpSession.ts';
import { listenUncaught } from './presentation/uncaught.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
listenUncaught(window, reporter);
const source = httpPlanSource((input, init) => window.fetch(input, init));
const settings = httpSettings((input, init) => window.fetch(input, init));
const payments = httpPayments((input, init) => window.fetch(input, init));
const keeper = new SettingsKeeper(settings);
const connections = new ConnectionsKeeper(
  httpConnections((input, init) => window.fetch(input, init)),
  `${window.location.origin}/mcp`,
);
/** How often an open page asks about versions: every five minutes, as long as the server keeps the release list. */
const VERSION_CHECK_MS = 300_000;
const updatesSource = httpUpdates((input, init) => window.fetch(input, init));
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
const sessions = httpSession((input, init) => window.fetch(input, init));

/** Sign out, then reload onto the sign-in screen. */
const signOutHere = (): void => {
  void signOut(sessions, reporter, () => {
    window.location.reload();
  });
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

/** Open the plan for this session: the person signed in, or nobody in a copy with no sign-in. */
function openPlan(session: PageSession): void {
  const clients = openClients();
  const onUpdate = (): void => {
    if (versions.updates !== null) void startUpdate(following, versions.updates);
  };
  const draw = mountPage({
    signedIn:
      session.person === null ? null : { ...session.person, place: window.location.host, onSignOut: signOutHere },
    window,
    versionProps: () =>
      versionProps(versions.updates, versions.page, { onUpdate, onCheck: () => checkUpdates(following) }),
    connections: clients.props,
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
    drawnAfter(clients.opened, (...state: Parameters<typeof draw>) => {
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

void readSession(sessions, reporter).then((session) => {
  if (mustSignIn(session)) mountSignIn(window);
  else openPlan(session);
});
