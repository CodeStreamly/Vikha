// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo's randomness: a Faker of its own, English only, seeded by the month and by what it decides, so the same
 * month always tells the same story.
 *
 * @remarks
 * Never Faker's shared instance, and never its relative dates: every day is counted by the studio's own calendar
 * (`calendar.ts`). A new Faker release may change what a seed gives (its guide, «Reproducible results»), which is
 * why the catalog pins it and the tests assert the rules, not the names.
 */
import { base, en, Faker } from '@faker-js/faker';

/** What a seeded Faker decides, each with its own sequence, so adding one never shifts another. */
export const SEEDS = { project: 1, timeOff: 2, money: 3 } as const;

/** A Faker for this month and this decision, the same on every call with the same pair. */
export function seeded(month: number, decision: number, part = 0): Faker {
  const faker = new Faker({ locale: [en, base] });
  faker.seed([month, decision, part]);
  return faker;
}

/** An invented company's name, one or two words, without Faker's commas. */
export function companyName(faker: Faker): string {
  return faker.company.name().replace(/,.*/u, '');
}
