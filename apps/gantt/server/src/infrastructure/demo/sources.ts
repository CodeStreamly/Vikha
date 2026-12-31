// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The demo studio's own files: `studio.json` (its people, tools, other costs, members, rates and the photos some of
 * them put in, each a PNG beside it) and `pools.json` (the kinds of project it takes on, each with its milestones,
 * tasks, contractor and subscriptions), read and checked once.
 *
 * @remarks
 * Every name in them is invented (`product/`); the clients and vendors a project meets are Faker's
 * (`random.ts`). Rows are tuples, so the files stay short and free of repeated keys.
 */
import { readFileSync } from 'node:fs';
import { COST_CATEGORIES } from '@vikha/domain';
import { z } from 'zod';

/** What a person does on a project: the PM's seat sends invoices and runs reviews. */
const ROLE = z.enum(['pm', 'designer', 'developer']);

/** A role in the studio. */
export type Role = z.infer<typeof ROLE>;

/** A person: id, name, email, weekly hours (none for the PM's seat) and role. */
const PERSON = z.tuple([z.string(), z.string(), z.string(), z.number().int().positive().nullable(), ROLE]);

/** What every cost of the studio begins with, from its first day: title, vendor, USD and billing. */
const PAID = [z.string(), z.string(), z.number().positive(), z.enum(['month', 'year'])] as const;

/** Another cost of the studio: what every one begins with, its category and owner. */
const OVERHEAD = z.tuple([...PAID, z.enum(COST_CATEGORIES), z.string()]);

/** A tool the studio pays for: what every cost begins with, its seats and owner. */
const TOOL = z.tuple([...PAID, z.number(), z.string()]);

/** A member besides the owner: email, their id on the team, role, and the kinds of project they see (null: all). */
const MEMBER = z.tuple([
  z.string(),
  z.string(),
  z.enum(['manager', 'member', 'finance', 'client']),
  z.array(z.string()).nullable(),
]);

/** The studio as `studio.json` holds it. */
const STUDIO_FILE = z.strictObject({
  columns: z.record(z.string(), z.string()),
  timezone: z.string(),
  seat: z.string(),
  hourlyRate: z.number().int().min(1),
  effort: z.number().min(1),
  people: z.array(PERSON).min(1),
  rates: z.record(z.string(), z.number().positive()),
  paidShare: z.number().positive().max(1),
  tools: z.array(TOOL),
  overheads: z.array(OVERHEAD),
  members: z.array(MEMBER),
  /** The people who put in a photo: email and its file. */
  photos: z.array(z.tuple([z.string(), z.string().regex(/^[a-z]+\.png$/u)])),
  /** The project whose client came by a referral, and the fee's share of the project's total. */
  referral: z.tuple([z.number().int().positive(), z.number().positive()]),
});

/** A task of a milestone: title, the role that does it, and the hours it is estimated at. */
const TASK = z.tuple([z.string(), ROLE, z.number().int().positive()]);

/** A milestone: title, weeks, and its tasks. */
const MILESTONE = z.tuple([z.string(), z.number().int().positive(), z.array(TASK).min(1)]);

/** A subscription a project needs: title, vendor, USD a month, from which milestone, to which (null: open). */
const SUBSCRIPTION = z.tuple([
  z.string(),
  z.string(),
  z.number().positive(),
  z.number().int().nonnegative(),
  z.number().int().nonnegative().nullable(),
]);

/** A kind of project: label, milestones, a contractor once (title, USD, at which milestone), subscriptions. */
const KIND = z.tuple([
  z.string(),
  z.array(MILESTONE).min(2),
  z.tuple([z.string(), z.number().positive(), z.number().int().nonnegative()]),
  z.array(SUBSCRIPTION),
]);

/** The kinds of project as `pools.json` holds them. */
const POOLS_FILE = z.strictObject({ columns: z.record(z.string(), z.string()), kinds: z.array(KIND).min(1) });

/** The studio's file. */
type StudioFile = z.infer<typeof STUDIO_FILE>;

/** A kind of project, as its pool holds it. */
export type ProjectKind = z.infer<typeof KIND>;

/** The files, read and checked once, on first use. */
const read: { studio?: StudioFile; kinds?: readonly ProjectKind[] } = {};

/** The JSON file beside this module. */
function fileBeside(name: string): unknown {
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
}

/** The photo in this file beside this module. */
export function photoBeside(name: string): Uint8Array {
  return readFileSync(new URL(name, import.meta.url));
}

/** The studio's file, checked. */
export function studioFile(): StudioFile {
  read.studio ??= STUDIO_FILE.parse(fileBeside('studio.json'));
  return read.studio;
}

/** The kinds of project the studio takes on, checked. */
export function projectKinds(): readonly ProjectKind[] {
  read.kinds ??= POOLS_FILE.parse(fileBeside('pools.json')).kinds;
  return read.kinds;
}
