// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Making a workspace step by step: the design system's WorkspaceSteps, opened from «Add» in the switcher
 * (`/?new=workspace`), and at once for somebody in no workspace (`asides.ts`).
 *
 * @remarks
 * What is typed is WorkspaceSteps' to keep; nothing is made before the last step's choice, so leaving makes nothing.
 * The address carries the view the person was at behind its `#`, and leaving goes back to it.
 */
import type { ReactElement } from 'react';
import type { WorkspaceStep, WorkspaceStepsProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { faceOf } from '../application/profile.ts';
import type { SignedInPerson } from '../application/session.ts';
import {
  addWorkspace,
  askAddress,
  endingOf,
  type WorkspaceRow,
  type WorkspaceSource,
} from '../application/workspaces.ts';
import { mountInLook, type PageHost } from './viewersLook.ts';

/**
 * The steps there are: the company with its address, how the person is seen in it, then the example or an empty start.
 *
 * @remarks
 * One who entered by name is seen by that name, so they are not asked; nobody can be invited yet, so that is no step.
 */
function stepsFor({ email }: Pick<SignedInPerson, 'email'>): WorkspaceStep[] {
  return email === null ? ['company', 'start'] : ['company', 'you', 'start'];
}

/** The part of the window the steps mount into: `#root`, the viewer's look, React, WorkspaceSteps and the address. */
type StepsHost = PageHost<{ readonly WorkspaceSteps: (props: WorkspaceStepsProps) => ReactElement }> & {
  readonly location: { readonly host: string; readonly hash: string; assign(url: string): void };
};

/** What the steps need: who makes the workspace, those the browser entered, the server that makes it, and where a failure goes. */
interface StepsDeps {
  readonly person: Pick<SignedInPerson, 'name' | 'email' | 'picture'>;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  /** The copy's own address, when the steps are opened at a workspace's. */
  readonly copyAddress?: string | undefined;
  /** The page leaving the steps leads to, the view they were opened from unless given. */
  readonly leavesTo?: string;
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
 * Mount the steps into `#root`, in the viewer's language and theme; the workspace made opens from its start.
 *
 * @remarks
 * What follows the new address is as in the addresses the copy gives, since the steps may be opened at a workspace's own
 * (`acme.vikha.local`), whose first part is not the new one's; when those are not known, the copy's own address as the
 * session said it, else the host opened.
 */
export function mountSteps(
  window: StepsHost,
  { person, rows, copyAddress, leavesTo, source, reporter }: StepsDeps,
): void {
  const { host, hash } = window.location;
  const own = copyAddress === undefined ? host : new URL(copyAddress).host;
  const go = (url: string): void => {
    window.location.assign(url);
  };
  const props: WorkspaceStepsProps = {
    steps: stepsFor(person),
    ending: endingOf(rows) ?? `.${own}`,
    person: { name: person.name, picture: person.picture },
    onCheckAddress: (address) => askAddress({ source, reporter }, address),
    onFinish: ({ name, address, start, person: face }) => {
      const seen = face === null ? null : faceOf(face, person.picture);
      return addWorkspace({ source, reporter, go }, { name, address, start, person: seen });
    },
    onCancel: () => {
      go(leavesTo ?? `/${hash}`);
    },
  };
  mountInLook(window, () => window.React.createElement(window.Vikha.WorkspaceSteps, props));
}
