// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The plugin `vikha-time`: the agent's working time per task, recorded to a local file.
 *
 * @remarks
 * It only records: every event of the main loop goes to `~/.vikha/time/events.jsonl`, and nothing is sent anywhere.
 * Active time runs from a prompt to the end of the agent's turn, plus the person's reading and thinking before the
 * next prompt when that gap is shorter than `IDLE_MIN` minutes. The task is the one taken with `/take`, else the key
 * in the branch name.
 */
import type { EngineInterface as Engine, Register } from 'claude-code';

/** A gap between turns this long or longer is a break, not reading time. */
const IDLE_MIN = 15;

/** A task key in a branch name. */
const KEY = /\b([A-Z][A-Z0-9]+-\d+)\b/;

/** One event as the file keeps it: when, what, in which folder, on which branch, for which task. */
interface Row {
  t: string;
  ev: string;
  cwd: string;
  branch: string;
  task: string;
}

/** The file the events go to, in the person's home folder. */
const file = async ($: Engine): Promise<string> => `${(await $.env.get('HOME')) ?? ''}/.vikha/time/events.jsonl`;

/**
 * Hand a failure to the debug log and give null, so a hook that only records never stops the agent's turn.
 *
 * @remarks
 * The line names the step that failed and the error; nothing leaves this machine.
 */
function debugged($: Engine, step: string, error: unknown): null {
  $.ui.log(`vikha-time: ${step} failed: ${String(error)}`, { to: 'debug' });
  return null;
}

async function branchOf($: Engine, cwd: string): Promise<string> {
  const r = await $.process
    .run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeoutMs: 5000 })
    .catch((error: unknown) => debugged($, 'git branch', error));
  return r?.exitCode === 0 ? r.stdout.trim() : '';
}

async function taskOf($: Engine, cwd: string, branch: string): Promise<string> {
  const taken = await $.store.get(`task:${cwd}`);
  if (typeof taken === 'string' && taken !== '') return taken;
  return KEY.exec(branch)?.[1] ?? '';
}

/** The file's text, or empty when it cannot be read yet (the first event of all creates it). */
async function readFile($: Engine, path: string): Promise<string> {
  return (await $.fs.read(path).catch((error: unknown) => debugged($, `reading ${path}`, error))) ?? '';
}

async function readRows($: Engine): Promise<Row[]> {
  const text = await readFile($, await file($));
  return text
    .split('\n')
    .filter((l) => l.trim() !== '')
    .flatMap(parseRow);
}

/** Whether a parsed line holds every field of a row as text. */
function isRow(value: unknown): value is Row {
  if (typeof value !== 'object' || value === null) return false;
  const fields: Record<string, unknown> = { ...value };
  return ['t', 'ev', 'cwd', 'branch', 'task'].every((name) => typeof fields[name] === 'string');
}

/** One line of the file as a row, or none when the line is not one `log` wrote. */
function parseRow(line: string): Row[] {
  const row: unknown = JSON.parse(line);
  return isRow(row) ? [row] : [];
}

async function log($: Engine, ev: string): Promise<void> {
  const cwd = await $.session.cwd();
  const branch = await branchOf($, cwd);
  const row: Row = { t: new Date().toISOString(), ev, cwd, branch, task: await taskOf($, cwd, branch) };
  const path = await file($);
  await $.process.run(['mkdir', '-p', path.slice(0, path.lastIndexOf('/'))]);
  const before = await readFile($, path);
  await $.fs.write(path, before + JSON.stringify(row) + '\n');
}

/** Record an event; a failure goes to the debug log, and the agent's turn goes on. */
async function record($: Engine, ev: string): Promise<void> {
  await log($, ev).catch((error: unknown) => debugged($, `recording ${ev}`, error));
}

/** Time spent: minutes on a task. */
type Spend = (task: string, min: number) => void;

/** Where a folder's events stand: the turn running, and the end of the last turn while reading time may follow. */
interface Clock {
  readonly open: Row | null;
  readonly lastEnd: Row | null;
}

/** Minutes from one event to a later one. */
const minutes = (from: Row, to: Row): number => (Date.parse(to.t) - Date.parse(from.t)) / 60000;

/** The reading time before a turn starts: the gap since the last turn ended, when it is shorter than a break. */
function readingGap(lastEnd: Row | null, start: Row, spend: Spend): void {
  if (lastEnd === null) return;
  const gap = minutes(lastEnd, start);
  if (gap < IDLE_MIN) spend(lastEnd.task, gap);
}

/** The clock after one event, spending the time the event closes. */
function step(clock: Clock, r: Row, spend: Spend): Clock {
  if (r.ev === 'turn.start') {
    readingGap(clock.lastEnd, r, spend);
    return { open: r, lastEnd: null };
  }
  if (r.ev === 'turn.end' && clock.open !== null) {
    spend(clock.open.task, minutes(clock.open, r));
    return { open: null, lastEnd: r };
  }
  if (r.ev === 'pause' || r.ev === 'session.end') return { ...clock, lastEnd: null };
  return clock;
}

/** The events of one day, by working folder. */
function byFolder(rows: Row[], day: string): Map<string, Row[]> {
  const folders = new Map<string, Row[]>();
  for (const r of rows.filter((row) => new Date(row.t).toLocaleDateString('sv') === day)) {
    folders.set(r.cwd, [...(folders.get(r.cwd) ?? []), r]);
  }
  return folders;
}

/** Minutes per task for one day (local date YYYY-MM-DD), per working folder. */
export function summary(rows: Row[], day: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const [cwd, list] of byFolder(rows, day)) {
    const key = (task: string): string => `${task || 'no task'}  (${cwd.split('/').pop() ?? cwd})`;
    const spend: Spend = (task, min) => out.set(key(task), (out.get(key(task)) ?? 0) + Math.max(0, min));
    list.reduce<Clock>((clock, r) => step(clock, r, spend), { open: null, lastEnd: null });
  }
  return out;
}

/** Minutes as hours and minutes: `1 h 05 min`. */
const hm = (min: number): string =>
  `${String(Math.floor(min / 60))} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;

/** The answer of `/time`: today's minutes per task, the longest first, and the total. */
function todayText(rows: Row[], day: string): string {
  const sums = summary(rows, day);
  if (sums.size === 0) return `No time recorded for ${day} yet.`;
  const total = [...sums.values()].reduce((a, b) => a + b, 0);
  const lines = [...sums].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${hm(v).padStart(12)}  ${k}`);
  return [`Today, ${day}:`, ...lines, `${hm(total).padStart(12)}  total`].join('\n');
}

/** The commands `/take`, `/pause` and `/time`, registered when a session starts. */
async function registerCommands($: Engine): Promise<void> {
  await $.command.register({
    name: 'take',
    description: 'Time goes to this task (e.g. /take ACME-749); empty: back to the branch',
    argumentHint: '[task key]',
    immediate: true,
  });
  await $.command.register({
    name: 'pause',
    description: 'A pause: the gap until the next prompt is not counted',
    immediate: true,
  });
  await $.command.register({
    name: 'time',
    description: "Today's time per task from the agent's work",
    immediate: true,
  });
}

/** The hooks: record each turn and session, and the commands `/take`, `/pause` and `/time`. */
export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await registerCommands($);
    const r = await next(e);
    await record($, 'session.start');
    return r;
  });

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await record($, 'turn.start');
    return next(e);
  });

  on('turn.complete', async ($, e, next) => {
    const r = await next(e);
    if (e.agentId === undefined) await record($, 'turn.end');
    return r;
  });

  on('session.end', async ($, e, next) => {
    await record($, 'session.end');
    return next(e);
  });

  on('command.run', { command: 'take' }, async ($, e) => {
    const cwd = await $.session.cwd();
    const key = e.args.trim().toUpperCase();
    await $.store.set(`task:${cwd}`, key);
    await record($, 'take');
    return {
      text: key ? `Time goes to ${key}.` : 'Task cleared: time goes to the key in the branch name, if there is one.',
    };
  });

  on('command.run', { command: 'pause' }, async ($) => {
    await record($, 'pause');
    return { text: 'Paused: the time until the next prompt is not counted.' };
  });

  on('command.run', { command: 'time' }, async ($) => {
    const day = new Date().toLocaleDateString('sv');
    return { text: todayText(await readRows($), day) };
  });
};
