// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The names, companies, emails, record ids, amounts and days of the tests' data, invented by one seeded generator and
 * reached by every package as `@vikha/domain/testing`, which gives the statuses, types and priorities of `workLists.ts`
 * and the task's form of `tasks.ts` too.
 *
 * @remarks
 * Faker in English alone, through its one-locale entry: it loads several times faster than the whole library, and the
 * page starts a process per test file. Nothing else in the repository draws from that instance. The generator starts
 * over before every test, so a test gets the same values alone, in any order and in a mutation run. A new Faker
 * release may give other values for a seed, so a test reads an invented value from the object it built.
 */
import { faker } from '@faker-js/faker/locale/en';

export { makeDraft, makeEstimated, makeFullDraft } from './tasks.ts';
export {
  entryCalled,
  makeChoice,
  makeLumenWork,
  makePriority,
  makeRanked,
  makeWorkStatus,
  makeWorkType,
} from './workLists.ts';

/** The last of the days a test's data falls on, counted from 0 on 1 Jan 2026: 31 Dec 2027. */
const LAST_DAY = 729;

/** The names and emails given since the generator started over. */
const given = new Set<string>();

/** How many record ids were given since then. */
let records = 0;

/** The seed of a run: `VIKHA_DATA_SEED` when set, else always the same number. */
function runSeed(): number {
  return Number(process.env['VIKHA_DATA_SEED'] ?? 20_261_223);
}

/** Starts over from the seed: the same values come again, record ids count from 1, no name or email is taken. */
export function startOver(seed = runSeed()): void {
  faker.seed(seed);
  given.clear();
  records = 0;
}

startOver();

/** A name or an email nobody was given since the generator started over: one already given is drawn again. */
function untaken(draw: () => string): string {
  let drawn = draw();
  while (given.has(drawn)) drawn = draw();
  given.add(drawn);
  return drawn;
}

/** A whole number from one to another, both included. */
function wholeNumber(min: number, max: number): number {
  return faker.number.int({ min, max });
}

/** A company's name, cut to its first founder or to a founder and a legal form. */
function companyName(): string {
  return faker.company.name().replace(/(?:,| - | and ).*/u, '');
}

/** A name as an address writes it: its letters in lower case, `joint` in place of anything else. */
function inAddress(name: string, joint: string): string {
  return name.toLowerCase().replaceAll(/[^a-z]+/gu, joint);
}

/** A person: a full name, and an email at a company under `.example`, a domain nobody can own. */
export function inventPerson(): { name: string; email: string } {
  const name = untaken(() => `${faker.person.firstName()} ${faker.person.lastName()}`);
  const email = untaken(() => `${inAddress(name, '.')}@${inAddress(companyName(), '-')}.example`);
  return { name, email };
}

/** A company's name, one or two words. */
export function inventCompany(): string {
  return untaken(companyName);
}

/** A record's id: this prefix, a hyphen and its number, one count for every prefix. */
export function inventRecordId(prefix: string): string {
  records += 1;
  return `${prefix}-${String(records)}`;
}

/** An amount of money in whole units, of three to five digits. */
export function inventAmount(): number {
  return wholeNumber(100, 99_999);
}

/** The ISO day this many days after 1 Jan 2026, counted in UTC. */
function dayAt(offset: number): string {
  return new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);
}

/** A day of 2026 or 2027. */
export function inventDay(): string {
  return dayAt(wholeNumber(0, LAST_DAY));
}

/** Three days of 2026 and 2027, each later than the one before. */
export function inventDays(): [string, string, string] {
  const first = wholeNumber(0, LAST_DAY - 2);
  const second = wholeNumber(first + 1, LAST_DAY - 1);
  return [dayAt(first), dayAt(second), dayAt(wholeNumber(second + 1, LAST_DAY))];
}

/** Every field of a value under its path (`received.0.amount`); an empty list or object is a field of its own. */
function fieldsOf(value: unknown, path: readonly string[] = []): [string, unknown][] {
  const inner: [string, unknown][] = typeof value === 'object' && value !== null ? Object.entries(value) : [];
  if (inner.length === 0) return [[path.join('.'), value]];
  return inner.flatMap(([key, field]) => fieldsOf(field, [...path, key]));
}

/**
 * The fields a factory fills alike under two seeds, by their path, with their values: what is typed in it.
 *
 * @remarks
 * A factory's smoke test states them, its fixed defaults and its references, so a name, an email, a company, a record
 * id, an amount or a day typed by hand is one field too many there. Record ids are counted, not drawn from the seed,
 * so one is given away before the second build. The generator starts over from the run's seed afterwards.
 */
export function sameUnderTwoSeeds(make: () => unknown): Record<string, unknown> {
  startOver(1);
  const first = fieldsOf(make());
  startOver(2);
  inventRecordId('ID');
  const second = new Map(fieldsOf(make()));
  startOver();
  return Object.fromEntries(
    first.filter(([path, value]) => second.has(path) && JSON.stringify(second.get(path)) === JSON.stringify(value)),
  );
}
