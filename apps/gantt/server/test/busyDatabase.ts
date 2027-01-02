// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Work asked by Dana of a database too busy to answer one of its questions: its first, its second, and so on; and what
 * came of the work each time.
 *
 * @remarks
 * The workspace is `test/oneRight.ts`'s, its stores in memory. A call of a store is one question, whoever asks it, and
 * so is a reading of the plan: what either asks itself within one is not another, as in one transaction. A question
 * left unanswered keeps nothing. A reading after a save draws the plan again. The questions of the plan drawn again
 * within a save are always answered: that one that is not costs the save nothing is told in
 * `test/unit/keptSaves.test.ts`.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import { StoreAwayError } from '../src/application/ports.ts';
import { PlanService } from '../src/application/refresh.ts';
import { NoCredentials } from '../src/infrastructure/atlassian/cachedItems.ts';
import { CALLED } from './agent.ts';
import { callWith, isErrorOf, readCall } from './authorizing.ts';
import { MemoryCards, MemoryNotes } from './cards.ts';
import type { Prepared } from './changingWorks.ts';
import { MemoryDecisions } from './decisions.ts';
import { MemoryKept } from './memoryKept.ts';
import { MemoryMembers } from './memoryMembers.ts';
import { MemoryStore } from './memoryPayments.ts';
import { MemorySettings } from './memorySettings.ts';
import { MemoryTasks } from './memoryTasks.ts';
import { MemoryWork } from './memoryWork.ts';
import { MemoryWorkspaces } from './memoryWorkspaces.ts';
import { danaWith, EVERYTHING, type Answered, type DanaServed } from './oneRight.ts';
import { MemoryProfiles } from './profiles.ts';
import { MemoryProjects } from './projects.ts';
import { MemoryCosts, MemoryPayments } from './support.ts';
import { makeSigned } from './taskingAgent.ts';
import { MemoryTimeOff } from './timeOff.ts';
import { askedOnPage, keptNow, type Asking, type Outcome } from './waitingSaves.ts';

/** The questions of a piece of work. */
interface Questions {
  /** How many it asked so far. */
  asked: number;
  /** Whether the plan is being drawn again after its save. */
  isDrawing: boolean;
  /** The number of the one left unanswered, from one. */
  readonly busyAt: number;
}

/** The questions of the work a call is a part of; null inside one of them, and where nothing is counted. */
const counted = new AsyncLocalStorage<Questions | null>();

/** The stores whose calls are the work's questions. */
const STORES = [
  ...[MemoryStore, MemoryPayments, MemoryCosts, MemoryKept, MemoryTimeOff, MemoryCards, MemoryNotes],
  ...[MemoryProjects, MemoryTasks, MemoryWork, MemoryDecisions, MemoryProfiles, MemorySettings],
  ...[MemoryMembers, MemoryWorkspaces],
];

/** More questions than any work asks. */
const MOST_QUESTIONS = 40;

/** What this answers when it is asked by this name, counted among the questions of the work and left out where it is busy. */
function asQuestion(of: object, name: string): void {
  const answer: unknown = Reflect.get(of, name);
  if (name === 'constructor' || typeof answer !== 'function') return;
  Reflect.set(of, name, function asked(this: unknown, ...args: readonly unknown[]): unknown {
    const answering = (): unknown => Reflect.apply(answer, this, args);
    const questions = counted.getStore() ?? null;
    if (questions === null || questions.isDrawing) return answering();
    questions.asked += 1;
    if (questions.asked === questions.busyAt) return Promise.reject(new StoreAwayError('The database is busy'));
    return counted.run(null, answering);
  });
}

/** The same of all that a store is asked. */
function asQuestions(store: object): void {
  for (const name of Object.getOwnPropertyNames(store)) asQuestion(store, name);
}

/** The number of the last save that the plan is drawn again after. */
let lastSave = 0;

Reflect.set(NoCredentials.prototype, 'standing', () => Promise.resolve(lastSave));
for (const { prototype } of STORES) asQuestions(prototype);
for (const reading of ['last', 'ground']) asQuestion(PlanService.prototype, reading);

/** Count each save this plan is drawn again after, the questions of that drawing always answered. */
function drawnAnswered(plan: DanaServed['kept']['plan']): void {
  const [rebuiltAfter, reloadPayments] = [plan.rebuiltAfter.bind(plan), plan.reloadPayments.bind(plan)];
  plan.reloadPayments = () => counted.run(null, reloadPayments);
  plan.rebuiltAfter = async (save, heldStill) => {
    const questions = counted.getStore() ?? { isDrawing: false };
    const saved = await rebuiltAfter(async (atHand) => {
      const kept = await save(atHand);
      lastSave += 1;
      questions.isDrawing = true;
      return kept;
    }, heldStill);
    questions.isDrawing = false;
    return saved;
  };
}

/** Dana, who may do everything, in a workspace where this was done before. */
async function danaAfter(before: Prepared['before']): Promise<DanaServed> {
  const dana = await danaWith(EVERYTHING);
  asQuestions(dana.members.roles);
  await before?.(dana.kept);
  drawnAnswered(dana.kept.plan);
  return dana;
}

/** What is kept in Dana's workspace, by its plan. */
const keptBy = (dana: DanaServed): Promise<string> => keptNow(dana, () => dana.kept.plan.last());

/** What comes of what is asked, each different outcome once: a question of it left unanswered, each in turn, then none. */
async function outcomesBusy({ before, ask }: Asking): Promise<readonly Outcome[]> {
  const found = new Map<string, Outcome>();
  let dana = await danaAfter(before);
  const atFirst = await keptBy(dana);
  for (let busyAt = 1; busyAt <= MOST_QUESTIONS; busyAt += 1) {
    const questions = { asked: 0, isDrawing: false, busyAt };
    const served = dana;
    const answer = await counted.run(questions, () => ask(served));
    const isKept = (await keptBy(dana)) !== atFirst;
    found.set(JSON.stringify([answer, isKept]), [answer, isKept]);
    if (questions.asked < busyAt) return [...found.values()];
    if (isKept) dana = await danaAfter(before);
  }
  throw new Error('The work asks more questions than are tried');
}

/** What an entry for clients answers a call: what the tool said, or why the call was not let to it. */
const CALL = z.union([z.object({ result: CALLED }), z.object({ error: z.string() })]);

/** What Dana's agent is answered to this call, by the tool or by the entry before it. */
async function called(dana: DanaServed, [name, args]: Prepared['tool']): Promise<Answered> {
  const [status, body] = await readCall(await dana.fetch(callWith('secret-2', name, { ...args, ...makeSigned(name) })));
  const answer = CALL.parse(body);
  if ('error' in answer) return [status, answer.error];
  return isErrorOf(body) === true ? (answer.result.content[0]?.text ?? '') : 'done';
}

/** What comes of the work on the page while the database is busy, each different outcome once. */
export const onBusyPage = (work: Pick<Prepared, 'page' | 'before'>): Promise<readonly Outcome[]> =>
  outcomesBusy(askedOnPage(work));

/** What comes of the work asked by Dana's agent while the database is busy, each different outcome once. */
export const byBusyAgent = ({ tool, ...work }: Pick<Prepared, 'tool' | 'before'>): Promise<readonly Outcome[]> =>
  outcomesBusy({ ...work, ask: (dana) => called(dana, tool) });
