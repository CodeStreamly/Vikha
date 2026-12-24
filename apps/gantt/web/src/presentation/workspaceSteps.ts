// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a workspace step by step (`/?new=workspace`): the design system's WorkspaceSteps, opened from «Add» in the
 * switcher.
 *
 * @remarks
 * What is typed is WorkspaceSteps' to keep; nothing is made before the last step's choice, so leaving makes nothing.
 * The address carries the view the person was at behind its `#`, and leaving goes back to it.
 */
import type { ReactElement } from 'react';
import type { WorkspaceStep, WorkspaceStepsProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { SignedInPerson } from '../application/session.ts';
import { addWorkspace, askAddress, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { inViewersLook, type PageHost } from './viewersLook.ts';

/**
 * The steps there are: the company with its address, then the example or an empty start.
 *
 * @remarks
 * The person's own name is known from entering or from their account, and nobody can be invited yet, so neither is a step.
 */
const STEPS: readonly WorkspaceStep[] = ['company', 'start'];

/** The part of the window the steps mount into: `#root`, the viewer's look, React, WorkspaceSteps and the address. */
type StepsHost = PageHost<{ readonly WorkspaceSteps: (props: WorkspaceStepsProps) => ReactElement }> & {
  readonly location: { readonly host: string; readonly hash: string; assign(url: string): void };
};

/** What the steps need: who makes the workspace, those the browser entered, the server that makes it, and where a failure goes. */
interface StepsDeps {
  readonly person: Pick<SignedInPerson, 'name' | 'picture'>;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  readonly source: WorkspaceSource;
  readonly reporter: ErrorReporter;
}

/** Whether the page's address asks for the steps. */
export function isMakingWorkspace(search: string): boolean {
  return new URLSearchParams(search).get('new') === 'workspace';
}

/** The address of the steps, opened from the view this `#` part names. */
export function stepsAddress(hash: string): string {
  return `/?new=workspace${hash}`;
}

/**
 * What follows a workspace's own part of its address: as in the addresses the copy gives, else the host opened.
 *
 * @remarks
 * The steps may be opened at a workspace's own address (`acme.vikha.local`), whose first part is not the new one's.
 */
function endingOf(host: string, rows: StepsDeps['rows']): string {
  const url = rows?.find((row) => row.url !== null)?.url ?? null;
  if (url === null) return `.${host}`;
  const given = new URL(url).host;
  return given.slice(given.indexOf('.'));
}

/** Mount the steps into `#root`, in the viewer's language and theme; the workspace made opens from its start. */
export function mountSteps(window: StepsHost, { person, rows, source, reporter }: StepsDeps): void {
  const root = window.document.getElementById('root');
  if (root === null) throw new Error('The page has no #root');
  const { host, hash } = window.location;
  const go = (url: string): void => {
    window.location.assign(url);
  };
  const props: WorkspaceStepsProps = {
    steps: [...STEPS],
    ending: endingOf(host, rows),
    person: { name: person.name, picture: person.picture },
    onCheckAddress: (address) => askAddress({ source, reporter }, address),
    onFinish: ({ name, address, start }) => addWorkspace({ source, reporter, go }, { name, address, start }),
    onCancel: () => {
      go(`/${hash}`);
    },
  };
  const page = inViewersLook(window, () => window.React.createElement(window.Vikha.WorkspaceSteps, props));
  window.ReactDOM.createRoot(root).render(page);
}
