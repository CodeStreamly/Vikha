// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The default error reporter: one JSON line on stderr per report, scrubbed (`application/scrub.ts`).
 */
import type { ErrorReporter } from '../../application/ports.ts';
import { scrub, scrubbedContext } from '../../application/scrub.ts';
import { stamp, writeLine, type LineSink } from '../../common/jsonLines.ts';

/** A frame of a V8 stack: `at name (file:line:column)` or `at file:line:column`. */
const FRAME = /^\s*at (?:(?<name>.+?) \()?(?<file>.+?):(?<line>\d+):\d+\)?$/u;

/** The type name of anything thrown: its class for an error, else `Error`. */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.constructor.name : 'Error';
}

/** The words of what is no error: the message a library put into an object of its own, else the whole of it as text. */
function toldText(told: unknown): string {
  if (typeof told !== 'object' || told === null) return String(told);
  return 'message' in told && typeof told.message === 'string' ? told.message : JSON.stringify(told);
}

/** The message of anything thrown, as text, with that of what caused it. */
export function errorText(error: unknown): string {
  if (!(error instanceof Error)) return toldText(error);
  return error.cause === undefined ? error.message : `${error.message}, caused by: ${errorText(error.cause)}`;
}

/**
 * The stack of the error, one scrubbed line per frame as `file:line in name`, innermost last.
 *
 * @remarks
 * An error with no stack (a value thrown that is not an error) has no frames.
 */
export function frames(error: unknown): string[] {
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  const found = stack.split('\n').map((line) => FRAME.exec(line)?.groups);
  return found
    .filter((groups) => groups !== undefined)
    .map(({ file, line, name }) => scrub(`${String(file)}:${String(line)} in ${name ?? '<module>'}`))
    .reverse();
}

/** Writes each report as one JSON line: time, level, request id, error type, message, frames, context. */
export class StderrReporter implements ErrorReporter {
  readonly #sink: LineSink;

  /** A reporter writing to this sink, stderr by default. */
  constructor(sink: LineSink = process.stderr) {
    this.#sink = sink;
  }

  /** Write the report. */
  report(error: unknown, context: Readonly<Record<string, string>>): void {
    writeLine(
      {
        time: stamp(),
        level: 'error',
        request_id: context['request_id'] ?? '',
        error: errorName(error),
        message: scrub(errorText(error)),
        frames: frames(error),
        context: scrubbedContext(context),
      },
      this.#sink,
    );
  }
}
