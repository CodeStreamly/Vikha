// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The first visit to a workspace a person joined by an invitation (`/?new=person`): the design system's JoinPage asks
 * how their teammates will see them, filled in from their sign-in, then the workspace opens.
 *
 * @remarks
 * The server ends a sign-in begun on an invitation here (`FIRST_VISIT` in its `domain/invitation.ts`), and so does
 * joining at once. Left without an answer, they are in all the same, and set both in their settings.
 */
import type { ReactElement } from 'react';
import type { JoinPageProps } from '../../../design-system/index.d.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { keepFace, type ProfileStore } from '../application/profile.ts';
import type { SignedInPerson } from '../application/session.ts';
import type { WorkspaceRow } from '../application/workspaces.ts';
import { START } from './signIn.ts';
import { mountInLook, type PageHost } from './viewersLook.ts';

/** Where whoever joined arrives. */
export const FIRST_VISIT = '/?new=person';

/** The part of the window the page mounts into: `#root`, the viewer's look, React, JoinPage and the address. */
type FirstVisitHost = PageHost<{ readonly JoinPage: (props: JoinPageProps) => ReactElement }> & {
  readonly location: { assign(url: string): void };
};

/** What the page needs: who joined, the workspaces they are in, where their name is kept and where a failure goes. */
interface FirstVisitDeps {
  readonly person: SignedInPerson;
  /** Null when they could not be read. */
  readonly rows: readonly WorkspaceRow[] | null;
  readonly store: Pick<ProfileStore, 'keep'>;
  readonly reporter: ErrorReporter;
}

/** Whether the page's address asks for the first visit. */
export function isFirstVisit(search: string): boolean {
  return new URLSearchParams(search).get('new') === 'person';
}

/**
 * Mount the page into `#root`, in the viewer's language and theme; the workspace opens once their name is kept.
 *
 * @remarks
 * With no workspace known to be open there is nothing to welcome them to, so the copy opens and says what is wrong.
 */
export function mountFirstVisit(window: FirstVisitHost, { person, rows, store, reporter }: FirstVisitDeps): void {
  const joined = rows?.find((row) => row.current);
  if (joined === undefined) {
    window.location.assign(START);
    return;
  }
  const props: JoinPageProps = {
    workspace: { name: joined.name },
    person: { name: person.name, picture: person.picture },
    onJoin: async (face) => {
      await keepFace({ store, reporter }, person, face);
      window.location.assign(START);
    },
  };
  mountInLook(window, () => window.React.createElement(window.Vikha.JoinPage, props));
}
