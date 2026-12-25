// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's delete page's composition root: the copy's session and workspace endpoints wired to the design
 * system's WorkspaceDeletePage, and the ways into the copy for a person not signed in.
 *
 * @remarks
 * Bundled into `dist/workspaceDelete.js`, loaded by `workspaceDelete.html`, which the server sends for
 * `/workspace/delete`.
 */
import { deleteWorkspace, openDelete } from './application/workspaceDelete.ts';
import type { PageSession } from './application/session.ts';
import { moveToHttps } from './application/secureAddress.ts';
import { httpEntry } from './infrastructure/httpEntry.ts';
import { httpsProbe } from './infrastructure/httpsProbe.ts';
import { httpWorkspace } from './infrastructure/httpWorkspace.ts';
import { httpWorkspaces } from './infrastructure/httpWorkspaces.ts';
import { consoleLine, serverReporter } from './infrastructure/telemetry/serverReporter.ts';
import { waysOn } from './presentation/leading.ts';
import { mountSignInHere } from './presentation/signInHere.ts';
import { listenUncaught } from './presentation/uncaught.ts';
import { mountDelete } from './presentation/workspaceDelete.ts';

const reporter = serverReporter((input, init) => window.fetch(input, init), consoleLine);
listenUncaught(window, reporter);
const { session, enter } = httpEntry((input, init) => window.fetch(input, init), reporter);
const ports = {
  session,
  workspace: httpWorkspace((input, init) => window.fetch(input, init)),
  workspaces: httpWorkspaces((input, init) => window.fetch(input, init)),
  at: window.location,
  reporter,
  ...waysOn(window),
  askToSignIn: (signedOut: PageSession) => {
    mountSignInHere(window, signedOut, { enter });
  },
};

/** The workspace the link names (`?workspace=<id>`); null when it names none. */
const asked = new URL(window.location.href).searchParams.get('workspace');
const probe = httpsProbe((input, init) => window.fetch(input, init));

/** The form once the page is on https and the workspace open; null when the page moves, or shows no form. */
const open = async (): ReturnType<typeof openDelete> =>
  (await moveToHttps({ location: window.location, probe, reporter })) ? null : openDelete(ports, asked);
const page = { window, open, remove: (workspace: { name: string }) => deleteWorkspace(ports, workspace) };

void mountDelete(page).catch((error: unknown) => {
  reporter.report(error, { action: "open the workspace's delete" });
});
