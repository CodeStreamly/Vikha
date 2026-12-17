// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The entry point: `node src/main.ts` serves the chart until SIGTERM or SIGINT; `import-payments` and
 * `authorize-calendar` are commands run once.
 */
import { text } from 'node:stream/consumers';
import { main } from './commands.ts';

const stopping = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    stopping.abort();
  });
}
const say = (line: string): void => {
  process.stderr.write(`${line}\n`);
};
const input = (): Promise<string> => text(process.stdin);
const print = (answer: string): void => {
  process.stdout.write(answer);
};
process.exitCode = await main(process.argv.slice(2), { env: process.env, say, stop: stopping.signal, input, print });
