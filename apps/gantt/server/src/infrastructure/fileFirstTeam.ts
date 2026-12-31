// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The team of a workspace drafted from the environment: its team file while there is one, else the workspace's own copy. */
import type { TeamSource } from '../application/ports.ts';
import type { Team, TeamToml } from '../domain/team.ts';
import { teamFrom } from '../domain/team.ts';
import type { TomlTeamFile } from './files.ts';

/**
 * The team file as this server last kept it in the workspace, as JSON; null until it has.
 *
 * @remarks
 * One for the whole server, whatever parts are made again: the workspace's own team may be another server's file by
 * then, and two servers that each put their own back would never stop.
 */
export interface FiledTeam {
  text: string | null;
}

/** How a team is kept in the workspace, the team the workspace holds now, as JSON, and the file as last kept. */
interface TeamKeeping {
  readonly keep: (team: TeamToml) => Promise<void>;
  readonly held: string;
  readonly filed: FiledTeam;
}

/**
 * The team file while it is there, kept in the workspace each time it reads differently; the workspace's copy once
 * it is gone.
 *
 * @remarks
 * The file wins as an environment value does: a person taken out of it is out at once, and stays out after the file
 * is removed.
 */
export class FileFirstTeam implements TeamSource {
  readonly #file: TomlTeamFile;
  readonly #kept: TeamSource;
  readonly #keeping: TeamKeeping;

  /** This file over this workspace's copy, kept there this way. */
  constructor(file: TomlTeamFile, kept: TeamSource, keeping: TeamKeeping) {
    this.#file = file;
    this.#kept = kept;
    this.#keeping = keeping;
  }

  /** The team as the file says it, else as the workspace keeps it. */
  async read(): Promise<Team> {
    const document = this.#file.documentOrNull();
    if (document === null) return await this.#kept.read();
    const { keep, held, filed } = this.#keeping;
    const text = JSON.stringify(document);
    if (text !== (filed.text ?? held)) await keep(document);
    filed.text = text;
    return teamFrom(document);
  }
}
