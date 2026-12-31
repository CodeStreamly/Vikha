// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What everyone who reads and writes one workspace's folder of tasks shares, however many times its parts are made.
 *
 * @remarks
 * A workspace's parts are made again at every change of it, over the same folder, while a pull begun by the parts
 * before may still be writing there.
 */
import { Serial } from '@vikha/domain';
import type { Moment } from '../application/ports.ts';
import { SureWord } from '../application/sureWord.ts';

/** The turns taken over a folder: one pull at a time, and one bringing it level with the copy that lasts. */
export class FolderLine {
  /** The pulls into the folder, each with what is kept of it. */
  readonly pulls = new Serial();
  /** The folder brought level, one at a time; a pull that has begun is not waited for here. */
  readonly levels = new Serial();
  /** How sure it is that the folder stands at the last pull kept. */
  readonly word: SureWord;
  /** Whether a pull writes the folder now. */
  isPulling = false;
  /** The number of the pull whose tasks are read from the folder; while one is being written, still of the one before. */
  stands = 0;

  /** The turns over a folder nobody writes yet, by this clock. */
  constructor(moment: Moment) {
    this.word = new SureWord(moment);
  }
}
