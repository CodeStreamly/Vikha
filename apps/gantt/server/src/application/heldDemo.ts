// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo a server holds: filled with the invented studio as it is made, and caught up each later day it is read on.
 *
 * @remarks
 * What is put in goes through the use cases of the parts held (`demo.ts`); the plan they read meanwhile is not caught
 * up again.
 */
import { demoCaughtUp } from '../domain/demo.ts';
import { Catching, catchUpDemo, demoBehind, demoProblems, fillDemo } from './demo.ts';
import type { DemoContent } from './demoPorts.ts';
import type { HeldWorkspace } from './heldWorkspace.ts';
import type { TeamAccess } from './teamAccess.ts';
import type { Serial } from '@vikha/domain';

/** What a demo is put into: the workspace held, the line its changes run in, the studio, and who admits its members. */
interface DemoHolding {
  readonly held: HeldWorkspace;
  readonly line: Serial;
  readonly demo: DemoContent;
  readonly team: TeamAccess;
}

/** The demo held, if the workspace held is one. */
export class HeldDemo {
  readonly #in: DemoHolding;
  /** The runs putting a demo in now: the plan read meanwhile is not caught up again. */
  readonly #catching = new Catching();

  /** Over what holds the workspace. */
  constructor(holding: DemoHolding) {
    this.#in = holding;
  }

  /** A demo read on a later day than it was caught up to gets the studio's days between; anything else stays as it is. */
  async caughtUp(): Promise<void> {
    const { held, line } = this.#in;
    const upTo = held.parts().clock.today();
    if (this.#catching.isOn() || demoBehind(held.workspace(), upTo) === null) return;
    await this.#catching.run(() => line.run(() => this.#caughtUpTo(upTo)));
  }

  /** The kept demo with this id held once its owner chose where problems go, then filled, for a run already in the line. */
  async fill(id: string, by: { readonly made: string; readonly owner: string }): Promise<void> {
    const { held, demo, team } = this.#in;
    const [chosen, entry] = demoProblems(by.owner);
    await this.#catching.run(async () => {
      await held.change(id, (kept) => ({ workspace: chosen(kept, held.parts().fixed), entry }));
      await fillDemo({ parts: held.parts(), content: demo, team, ...by });
    });
  }

  /** The held demo, if still behind (the line may have deleted it), caught up: its books, time off, the day kept. */
  async #caughtUpTo(upTo: string): Promise<void> {
    const { held, demo, team } = this.#in;
    const behind = demoBehind(held.workspace(), upTo);
    if (behind === null) return;
    const { workspace, after } = behind;
    const admitting = { team, owner: workspace.settings.owner };
    await catchUpDemo({ parts: held.parts(), content: demo, span: { after, upTo } }, admitting);
    const studio = demo.team(upTo);
    await held.changeWithin(workspace.id, (kept) => {
      const next = demoCaughtUp(kept, studio, upTo);
      return next && { workspace: next, entry: null };
    });
    await held.parts().plans.refresh();
  }
}
