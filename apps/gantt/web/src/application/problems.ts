// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Where «Report a problem» leads for every member: the owner's choice, read apart from the workspace's settings, which
 * only some may view.
 *
 * @remarks
 * GanttApp follows the setup's own choice where the viewer has the setup (`workspaceSetup.ts`), this one for everyone
 * else.
 */
import type { WorkspaceProblems } from '@vikha/domain';
import { LastRead } from './again.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/** The server's answer to where problems go (`GET /api/workspace/problems`). */
export interface ProblemsSource {
  /** The owner's choice; rejects when the server cannot be reached, refuses, or answers a choice the page cannot read. */
  read(): Promise<WorkspaceProblems>;
}

/**
 * Where problems go, as last read.
 *
 * @invariant While the owner's choice is not known, problems go nowhere: a report is never offered to GitHub, a public
 * place, on a guess.
 */
export class ProblemsKeeper {
  readonly #problems: LastRead<WorkspaceProblems>;

  /** Over the server's answer; nothing is read yet. */
  constructor(source: ProblemsSource) {
    this.#problems = new LastRead<WorkspaceProblems>(() => source.read(), { to: 'off' });
  }

  /** Where problems go now. */
  shown(): WorkspaceProblems {
    return this.#problems.value();
  }

  /**
   * Read the choice for the page's first draw; a failure is reported.
   *
   * @remarks
   * After a failure the next {@link ProblemsKeeper.again} brings the choice: following changes reads once at its start.
   */
  async open(reporter: ErrorReporter): Promise<void> {
    const take = await orReported(() => this.again(), reporter, { action: 'read where problems go' });
    take?.();
  }

  /** Read the choice again, rejecting as the source does with the last one kept; what is returned takes it up. */
  again(): Promise<() => void> {
    return this.#problems.again();
  }
}
