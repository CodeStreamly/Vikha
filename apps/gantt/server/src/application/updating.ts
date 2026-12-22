// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The updater's use case: one update at a time, only to a published release or edge build newer than the copy runs,
 * its progress kept for the app to read.
 *
 * @remarks
 * The updater checks the version itself, whatever the app checked: it alone holds the Docker socket, so it trusts
 * no caller's word that a version is safe to run.
 */
import { isEdgeTag, isUnpublished, LOCAL, type Build } from '../domain/channels.ts';
import { RefusedError } from '../domain/recording.ts';
import { IDLE, stepOf, updateRefusal, type UpdateProgress, type UpdateState } from '../domain/updates.ts';
import { refusalOf } from './channels.ts';
import type { BuildFeed, ErrorReporter, ReleaseFeed, RunningVersion, Upgrade } from './ports.ts';

/** The most lines of the steps' output kept for the page. */
export const KEPT_LINES = 200;

/**
 * What the runner works with: the releases, the builds behind the tags, the build the updater itself is (made with the
 * app's), the copy's version, the steps, and where an unexpected failure goes.
 */
interface Runner {
  readonly feed: ReleaseFeed;
  readonly builds: BuildFeed;
  readonly own: Build;
  readonly running: RunningVersion;
  readonly upgrade: Upgrade;
  readonly reporter: ErrorReporter;
}

/** Updates of the copy, one at a time. */
export class UpdateRunner {
  /** The background run of the last update started, settled once it ends; tests wait on it. */
  done: Promise<void> = Promise.resolve();

  readonly #with: Runner;
  #progress: UpdateProgress = IDLE;
  /** Set from a request's first check to its run's end, so two requests never overlap. */
  #busy = false;

  /** The runner over these ports; nothing runs yet. */
  constructor(runner: Runner) {
    this.#with = runner;
  }

  /** Where the last update stands. */
  progress(): UpdateProgress {
    return { ...this.#progress, lines: [...this.#progress.lines] };
  }

  /**
   * Start the update to the version and answer at once; the steps go on in the background.
   *
   * @throws RefusedError while another update runs, or when the version is not a published release or edge build
   * newer than the running one.
   */
  async request(target: string): Promise<UpdateProgress> {
    if (this.#busy) throw new RefusedError('an update is already being checked or run');
    this.#busy = true;
    let from: string;
    try {
      from = await this.#check(target);
    } catch (error: unknown) {
      this.#busy = false;
      throw error;
    }
    this.#progress = { state: 'running', target, from, step: null, lines: [] };
    const started = this.progress();
    this.done = this.#run(target).finally(() => {
      this.#busy = false;
    });
    return started;
  }

  /**
   * The version the copy runs, once the target is checked against it and the releases published.
   *
   * @throws RefusedError when it may not run.
   */
  async #check(target: string): Promise<string> {
    const [published, running] = await Promise.all([this.#with.feed.versions(), this.#with.running.read()]);
    const refusal = await this.#refusal(target, running, published);
    if (refusal !== null) throw new RefusedError(refusal);
    return running;
  }

  /**
   * Why the target may not run over the running tag, or null: between releases by their numbers, else by the builds
   * the two tags name.
   */
  async #refusal(target: string, running: string, published: readonly string[]): Promise<string | null> {
    if (!isEdgeTag(target) && !isEdgeTag(running) && running !== LOCAL)
      return updateRefusal({ target, running, published });
    const { builds } = this.#with;
    const build = await this.#build(running);
    if (build === null) return `the running ${running} is not a published build`;
    return refusalOf(target, { running: build, published, builds });
  }

  /**
   * The build the running tag names: the registry's word, or for a copy on its own machine's build, which no registry
   * knows, the updater's own build, made from the same tree; null when neither says.
   */
  async #build(running: string): Promise<Build | null> {
    const { builds, own } = this.#with;
    if (running !== LOCAL) return builds.build(running);
    return isUnpublished(own) ? own : null;
  }

  /** The steps to the end, their lines kept; a failure to run them at all is reported and said. */
  async #run(target: string): Promise<void> {
    try {
      const end = await this.#with.upgrade.run(target, (line) => {
        this.#say(line);
      });
      this.#end(end);
    } catch (error: unknown) {
      this.#with.reporter.report(error, { source: 'updater', target });
      this.#say(`the update could not run: ${error instanceof Error ? error.message : String(error)}`);
      this.#end('failed');
    }
  }

  /** The run ended this way. */
  #end(state: UpdateState): void {
    this.#progress = { ...this.#progress, state };
  }

  /** Keep a line, the last ones only; a line that announces a step moves the progress to it. */
  #say(line: string): void {
    const step = stepOf(line) ?? this.#progress.step;
    this.#progress = { ...this.#progress, step, lines: [...this.#progress.lines, line].slice(-KEPT_LINES) };
  }
}
