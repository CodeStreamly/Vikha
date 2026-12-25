// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page opened over a copy's own sign-in (`copySignIn.ts`), and what GanttApp is handed of it. */
import type { CopySignIn } from '@vikha/domain';
import type { GoogleSignIn } from '../../design-system/index.d.ts';
import { openGoogleSignIn } from '../src/presentation/googleSignIn.ts';
import { FakeCopySignIn } from './copySignIn.ts';
import { reporter } from './fixtures.ts';

/** An open page: its server, where it sent the browser and when it was drawn again, in order, and what it reported. */
interface OpenedPage {
  readonly server: FakeCopySignIn;
  readonly steps: string[];
  readonly reports: ReturnType<typeof reporter>['reports'];
  readonly here: ReturnType<typeof openGoogleSignIn>;
}

/** The page opened where the server keeps this sign-in (null: not this person's to set up). */
export async function opened(kept: CopySignIn | null): Promise<OpenedPage> {
  const [server, steps, reports] = [new FakeCopySignIn(kept), [] as string[], reporter()];
  const here = openGoogleSignIn(server, {
    reporter: reports,
    go: (url) => void steps.push(`go ${url}`),
    redraw: () => void steps.push('redraw'),
  });
  await here.opened;
  return { server, steps, reports: reports.reports, here };
}

/** What GanttApp is handed of the sign-in, which this page is to be handed. */
export function handed({ here }: Pick<OpenedPage, 'here'>): GoogleSignIn {
  const { googleSignIn } = here.props();
  if (googleSignIn === undefined || googleSignIn === null) throw new Error('The page is handed no sign-in');
  return googleSignIn;
}
