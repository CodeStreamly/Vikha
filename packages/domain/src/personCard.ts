// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A person's card: how they are reached and what they do, the agreement they work under, and who changed either.
 *
 * @remarks
 * The contacts are for everyone who sees people. The agreement is for those who see money too and for the person: the
 * server leaves it out of the card of anyone else. The weeks they work (`workingWeek.ts`), the
 * country whose public holidays are theirs (`holidays.ts`) and their days of leave a year (`leaveDays.ts`) are saved with it.
 */
import type { Change, LogEntry } from './history.ts';

/** The kinds of agreement a person works under. */
export const CONTRACT_KINDS = ['none', 'contractor', 'employee', 'other'] as const;

/** How a person is reached and what they do, each empty while nobody said; the time zone by its IANA name. */
export interface CardContacts {
  role: string;
  email: string;
  chat: string;
  tz: string;
}

/** The agreement a person works under: its kind, its first and last day (`YYYY-MM-DD`, null: none said), and its terms in words. */
export interface CardAgreement {
  contract: (typeof CONTRACT_KINDS)[number];
  contractFrom: string | null;
  contractTo: string | null;
  terms: string;
}

/** The fields of the agreement, as a card names them. */
export const AGREEMENT_FIELDS = [
  'contract',
  'contractFrom',
  'contractTo',
  'terms',
] as const satisfies readonly (keyof CardAgreement)[];

/** The hours of each day of a person's week, Monday first (0: not worked), from a day until the next week set for them. */
export interface PersonWeek {
  /** `YYYY-MM-DD`. */
  from: string;
  hours: number[];
}

/** The country whose public holidays are a person's days off from a day until the next one set; null: the workspace's. */
export interface PersonCountry {
  /** `YYYY-MM-DD`. */
  from: string;
  country: string | null;
}

/** How many days of leave a person has in a calendar year. */
export interface PersonLeave {
  days: number;
}

/** What is set for a person with their card; absent until something is, and for one who may not see it. */
export interface PersonSet {
  /** The working weeks, the earliest first; none: Monday to Friday. */
  weeks?: PersonWeek[];
  /** Whose public holidays are theirs, the earliest first; none: the workspace's. */
  countries?: PersonCountry[];
  /** Their days of leave a year; null: not counted. */
  leave?: PersonLeave | null;
}

/** One change of a card. */
export interface CardLine extends LogEntry<'person.edit'> {
  /** Set on a line that tells nothing of the agreement; the design system leaves out the others for who sees no money. */
  money?: false;
}

/** What the page sends with a change of a card. */
export type CardChange = Change<'person.edit'>;

/** A person's card; the agreement only for one it is sent to. */
export interface PersonCard extends CardContacts, Partial<CardAgreement> {
  log: CardLine[];
}
