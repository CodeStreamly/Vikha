// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The workspace's settings → AI and agents → Agent key as GanttApp's prop, on its owner's page alone (#417). */
import type { AgentKeyMade, AgentKeyState } from '@vikha/domain';
import type { AgentKeyHost, GanttAppProps } from '../../../design-system/index.d.ts';
import { AgentKeyRefusedError, type AgentKeySource } from '../application/agentKey.ts';
import { NoAccessError } from '../application/noAccess.ts';
import type { ErrorReporter } from '../application/ports.ts';

/** What the key's part needs: the server's keys, the workspace (null: the person does not own it), and the page. */
export interface KeyDeps {
  readonly source: AgentKeySource;
  readonly workspace: string | null;
  readonly reporter: ErrorReporter;
  readonly redraw: () => void;
}

/** The key's part of an open page: when it is first read, its prop at each draw, reading it again. */
interface KeyHere {
  readonly opened: Promise<void>;
  readonly props: () => Pick<GanttAppProps, 'agentKey'>;
  readonly again: () => Promise<void>;
}

/** Whether the person has no key to manage here any more: the workspace is another's, or gone. */
function isOver(error: unknown): boolean {
  return error instanceof AgentKeyRefusedError && (error.kind === 'notOwner' || error.kind === 'gone');
}

/** Whether the server said no to the person, so reading the state again would tell nothing more. */
function isShut(error: unknown): boolean {
  return error instanceof NoAccessError || isOver(error);
}

/** The state of an answer, without the key it may hold: the page keeps no key. */
function stateIn({ state, set, mark, address }: AgentKeyState): AgentKeyState {
  return { state, set, mark, address };
}

/** An act at the server's keys, on the workspace's key with this mark; null for none. */
type Act<A extends AgentKeyState> = (workspace: string, seen: string | null) => Promise<A>;

/** The key's state on the page as last read or answered, and the acts that change it. */
class KeyOnPage {
  readonly #deps: KeyDeps & { readonly workspace: string };
  #state: AgentKeyState | null = null;
  /** How many reads were begun. */
  #begun = 0;
  /** The first read still to be shown: one begun before it tells of an earlier time than the state shown. */
  #next = 0;

  /** Not read yet. */
  constructor(deps: KeyDeps & { readonly workspace: string }) {
    this.#deps = deps;
  }

  /**
   * Read the state again and draw it; a person who may not see it any more has no such part, and any other failure is
   * reported and leaves it as it was.
   */
  async read(): Promise<void> {
    if (await this.#reread()) this.#deps.redraw();
  }

  /** GanttApp's prop as it stands now, each act on the key as this draw shows it; none until the state is in. */
  prop(): AgentKeyHost | null {
    const { source } = this.#deps;
    const drawn = this.#state;
    if (drawn === null) return null;
    const { state, set, address, mark } = drawn;
    const made = async (act: Act<AgentKeyMade>): Promise<{ key: string }> => ({
      key: (await this.#acted(mark, act)).key,
    });
    return {
      ...{ state, set, address },
      onIssue: () => made((id, mark) => source.issue(id, mark)),
      onReplace: () => made((id, mark) => source.replace(id, mark)),
      onRemove: () => this.#acted(mark, (id, seen) => source.remove(id, seen)),
    };
  }

  /**
   * Do the act on the key the person saw, and draw the state after it before it is answered.
   *
   * @remarks
   * A refusal goes to GanttApp, which says why. Of any other failure it is not known whether the act was done, so it
   * is reported, and GanttApp is given no reason, which it says as that. The page may be behind then, and when the key
   * was changed meanwhile, so the state is read again. It is not drawn at once: GanttApp says the reason in the row of
   * the state it was pressed in, which goes with that state. The next draw shows it, and so does pressing again on the
   * state shown before it, which the server refuses.
   */
  async #acted<A extends AgentKeyState>(seen: string | null, act: Act<A>): Promise<A> {
    const isBehind = seen !== this.#state?.mark;
    try {
      const answer = await act(this.#deps.workspace, seen);
      this.#next = this.#begun + 1;
      this.#state = stateIn(answer);
      this.#deps.redraw();
      return answer;
    } catch (error: unknown) {
      if (isShut(error)) throw error;
      await this.#reread();
      if (isBehind) this.#deps.redraw();
      if (error instanceof AgentKeyRefusedError) throw error;
      this.#deps.reporter.report(error, { action: 'change the agent key' });
      throw new Error('', { cause: error });
    }
  }

  /** Read the state again and keep it, undrawn; whether it was read. */
  async #reread(): Promise<boolean> {
    const { source, workspace, reporter } = this.#deps;
    const turn = (this.#begun += 1);
    try {
      const read = await source.read(workspace);
      if (turn < this.#next) return false;
      this.#next = turn + 1;
      this.#state = read;
      return true;
    } catch (error: unknown) {
      if (isOver(error)) this.#state = null;
      else reporter.report(error, { action: 'read the agent key' });
      return isOver(error);
    }
  }
}

/** The key's part of this page; nothing is asked and nothing shown when the person owns no open workspace. */
export function openAgentKey({ workspace, ...deps }: KeyDeps): KeyHere {
  if (workspace === null) return { opened: Promise.resolve(), props: () => ({}), again: () => Promise.resolve() };
  const key = new KeyOnPage({ ...deps, workspace });
  const opened = key.read();
  return {
    opened,
    props: () => {
      const agentKey = key.prop();
      return agentKey === null ? {} : { agentKey };
    },
    again: async () => {
      await opened;
      if (key.prop() !== null) await key.read();
    },
  };
}
