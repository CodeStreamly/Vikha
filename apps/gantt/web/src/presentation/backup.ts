// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * «Data and backups» of Settings as GanttApp's props: when all of the copy's data was last saved, and saving it, for the
 * copy's owner alone (#260).
 */
import { BackupKeeper, type BackupSource, type FilePlaces } from '../application/backup.ts';
import type { ErrorReporter } from '../application/ports.ts';
import type { VersionWatch } from '../application/versionWatch.ts';
import { versionProps, type PageBuild, type VersionProps } from './versionProps.ts';

/** What the page needs: the data at the server, the person's places for files, the design system's words, the clock. */
interface Around {
  readonly source: BackupSource;
  readonly places: FilePlaces;
  readonly words: Pick<Window['Vikha'], 'GanttI18n' | 'GanttSettings'>;
  readonly clock: () => Date;
  readonly reporter: ErrorReporter;
}

/** GanttApp's props of the copy as a whole: its version, and saving its data. */
export type CopyProps = VersionProps & ReturnType<BackupKeeper['props']>;

/** The part of the page about the copy as a whole: its data beside its version. */
interface CopyPart {
  /** Settles once the first draw can be made. */
  readonly opened: Promise<void>;
  /** The props of the version, as it is shown now on the page of this build, with those of the data. */
  readonly beside: (versions: Pick<VersionWatch, 'shown' | 'actions'>, page: PageBuild) => CopyProps;
}

/** The part, the last saving read only for one the copy may be theirs. */
export function openBackup({ words, clock, ...around }: Around, isOwner: boolean): CopyPart {
  const { timeZone: zone } = new Intl.DateTimeFormat().resolvedOptions();
  const keeper = new BackupKeeper({
    ...around,
    now: () => ({ at: clock(), zone }),
    calledOff: () => words.GanttI18n.make(words.GanttSettings.load().lang).t('src.state.cancelled'),
  });
  return {
    opened: isOwner ? keeper.open() : Promise.resolve(),
    beside: (versions, page) => ({
      ...versionProps(versions.shown(), page, isOwner ? versions.actions : null),
      ...keeper.props(),
    }),
  };
}
