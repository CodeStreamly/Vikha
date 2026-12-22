// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page's composition root: the copy's session and workspace endpoints wired to the design
 * system's DecideForm, and the ways into the copy for a person not signed in.
 *
 * @remarks
 * Bundled into `dist/workspaceDelete.js`, loaded by `workspaceDelete.html`, which the server sends for
 * `/workspace/delete`.
 */
import { deleteWorkspace, openDelete, START } from './application/workspaceDelete.ts';
import type { PageSession } from './application/session.ts';
import { moveToHttps } from './application/secureAddress.ts';
import { enterAs } from './application/who.ts';
import { httpsProbe } from './infrastructure/httpsProbe.ts';
import { httpSession } from './infrastructure/httpSession.ts';
import { httpWho } from './infrastructure/httpWho.ts';
import { httpWorkspace } from './infrastructure/httpWorkspace.ts';
import { httpWorkspaces } from './infrastructure/httpWorkspaces.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { mountSignInHere } from './presentation/signInHere.ts';
import { listenUncaught } from './presentation/uncaught.ts';
import { mountDelete } from './presentation/workspaceDelete.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
listenUncaught(window, reporter);
const who = httpWho((input, init) => window.fetch(input, init));
const sessions = httpSession((input, init) => window.fetch(input, init));
const ports = {
  session: sessions,
  workspace: httpWorkspace((input, init) => window.fetch(input, init)),
  workspaces: httpWorkspaces((input, init) => window.fetch(input, init)),
  reporter,
  go: (url: string) => {
    window.location.assign(url);
  },
  askToSignIn: (session: PageSession) => {
    mountSignInHere(window, session, (name) => enterAs({ who, sessions, reporter }, name));
  },
};

/** The workspace the link names (`?workspace=<id>`); null when it names none. */
const asked = new URL(window.location.href).searchParams.get('workspace');
const probe = httpsProbe((input, init) => window.fetch(input, init));

void mountDelete({
  window,
  open: async () => !(await moveToHttps({ location: window.location, probe, reporter })) && openDelete(ports, asked),
  remove: (name) => deleteWorkspace(ports, name),
  leave: () => {
    ports.go(START);
  },
}).catch((error: unknown) => {
  reporter.report(error, { action: "open the workspace's delete" });
});
