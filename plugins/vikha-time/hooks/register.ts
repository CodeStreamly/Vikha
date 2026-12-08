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

async function branchOf($: Engine, cwd: string): Promise<string> {
  const r = await $.process
    .run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeoutMs: 5000 })
    .catch(() => null);
  return r !== null && r.exitCode === 0 ? r.stdout.trim() : '';
}

async function taskOf($: Engine, cwd: string, branch: string): Promise<string> {
  const taken = await $.store.get(`task:${cwd}`);
  if (typeof taken === 'string' && taken !== '') return taken;
  return KEY.exec(branch)?.[1] ?? '';
}

async function readRows($: Engine): Promise<Row[]> {
  const text = await $.fs.read(await file($)).catch(() => '');
  return text
    .split('\n')
    .filter((l) => l.trim() !== '')
    .map(parseRow);
}

/** One line of the file as a row: the file holds only rows `log` wrote, so JSON.parse's `any` stops here. */
function parseRow(line: string): Row {
  const row: unknown = JSON.parse(line);
  return row as Row;
}

async function log($: Engine, ev: string): Promise<void> {
  const cwd = await $.session.cwd();
  const branch = await branchOf($, cwd);
  const row: Row = { t: new Date().toISOString(), ev, cwd, branch, task: await taskOf($, cwd, branch) };
  const path = await file($);
  await $.process.run(['mkdir', '-p', path.slice(0, path.lastIndexOf('/'))]);
  const old = await $.fs.read(path).catch(() => '');
  await $.fs.write(path, old + JSON.stringify(row) + '\n');
}

/** Minutes per task for one day (local date YYYY-MM-DD), per working folder. */
export function summary(rows: Row[], day: string): Map<string, number> {
  const out = new Map<string, number>();
  const byCwd = new Map<string, Row[]>();
  for (const r of rows) {
    if (new Date(r.t).toLocaleDateString('sv') !== day) continue;
    byCwd.set(r.cwd, [...(byCwd.get(r.cwd) ?? []), r]);
  }
  for (const [cwd, list] of byCwd) {
    let open: Row | null = null;
    let lastEnd: Row | null = null;
    for (const r of list) {
      if (r.ev === 'turn.start') {
        if (lastEnd !== null) {
          const gap = (Date.parse(r.t) - Date.parse(lastEnd.t)) / 60000;
          if (gap < IDLE_MIN) add(out, cwd, lastEnd.task, gap);
        }
        open = r;
        lastEnd = null;
      } else if (r.ev === 'turn.end' && open !== null) {
        add(out, cwd, open.task, (Date.parse(r.t) - Date.parse(open.t)) / 60000);
        open = null;
        lastEnd = r;
      } else if (r.ev === 'pause' || r.ev === 'session.end') {
        lastEnd = null;
      }
    }
  }
  return out;
}

function add(out: Map<string, number>, cwd: string, task: string, min: number): void {
  const key = `${task || 'no task'}  (${cwd.split('/').pop() ?? cwd})`;
  out.set(key, (out.get(key) ?? 0) + Math.max(0, min));
}

/** Minutes as hours and minutes: `1 h 05 min`. */
const hm = (min: number): string =>
  `${String(Math.floor(min / 60))} h ${String(Math.round(min % 60)).padStart(2, '0')} min`;

/** The hooks: record each turn and session, and the commands `/take`, `/pause` and `/time`. */
export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'take',
      description: 'Time goes to this task (e.g. /take CR-749); empty: back to the branch',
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
    const r = await next(e);
    await log($, 'session.start').catch(() => undefined);
    return r;
  });

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await log($, 'turn.start').catch(() => undefined);
    return next(e);
  });

  on('turn.complete', async ($, e, next) => {
    const r = await next(e);
    if (e.agentId === undefined) await log($, 'turn.end').catch(() => undefined);
    return r;
  });

  on('session.end', async ($, e, next) => {
    await log($, 'session.end').catch(() => undefined);
    return next(e);
  });

  on('command.run', { command: 'take' }, async ($, e) => {
    const cwd = await $.session.cwd();
    const key = e.args.trim().toUpperCase();
    await $.store.set(`task:${cwd}`, key);
    await log($, 'take').catch(() => undefined);
    return {
      text: key ? `Time goes to ${key}.` : 'Task cleared: time goes to the key in the branch name, if there is one.',
    };
  });

  on('command.run', { command: 'pause' }, async ($) => {
    await log($, 'pause').catch(() => undefined);
    return { text: 'Paused: the time until the next prompt is not counted.' };
  });

  on('command.run', { command: 'time' }, async ($) => {
    const day = new Date().toLocaleDateString('sv');
    const sums = summary(await readRows($), day);
    if (sums.size === 0) return { text: `No time recorded for ${day} yet.` };
    const total = [...sums.values()].reduce((a, b) => a + b, 0);
    const lines = [...sums].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${hm(v).padStart(12)}  ${k}`);
    return { text: [`Today, ${day}:`, ...lines, `${hm(total).padStart(12)}  total`].join('\n') };
  });
};
