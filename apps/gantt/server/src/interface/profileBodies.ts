// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A person's own name and photo, as the page sends them: changed in their settings, or where Vikha first asks for them. */
import { z } from 'zod';
import { LOGO, MAX_ICON } from '../common/workspaceSettings.ts';
import { PICTURE_TYPES, type Picture, type ProfileChange } from '../domain/profile.ts';

/** The largest photo, in bytes: 1 MB. */
const MAX_PICTURE = 1024 * 1024;

/** The largest body taken: a photo of that size as its `data:` address, and a little for the rest. */
export const PROFILE_LIMIT = Math.ceil(MAX_ICON / 1024 + 1) * 1024;

/** The longest name, as the page's field takes it. */
const MAX_NAME = 80;

/** The photo a `data:` address holds, checked by its type, its first bytes and its size; undefined for any other text. */
function pictureIn(address: string): Picture | undefined {
  const type = PICTURE_TYPES.find((one) => address.startsWith(`data:${one};`));
  if (type === undefined || !LOGO.safeParse(address).success) return undefined;
  const bytes = Buffer.from(address.slice(address.indexOf(',') + 1), 'base64');
  return bytes.length > MAX_PICTURE ? undefined : { type, bytes };
}

/** The photo as the page sends it: put in, null for none, `account` for the account's again. */
const PICTURE = z
  .string()
  .nullable()
  .transform((sent, given) => {
    if (sent === null) return 'none' as const;
    const picture = sent === 'account' ? sent : pictureIn(sent);
    if (picture !== undefined) return picture;
    given.addIssue({ code: 'custom', message: 'a PNG, JPEG or WebP picture of at most 1 MB' });
    return z.NEVER;
  });

/** The person of the plan it is about; null for one the plan does not name. */
const PERSON = z.string().min(1).max(200).nullable();

/** A name as the person types it. */
const NAME = z.string().trim().min(1).max(MAX_NAME);

/** The name and the photo together, as whoever makes a workspace sends them. */
export const FACE = z.object({ name: NAME, picture: PICTURE }).strict();

/** A change of either, or of both. */
const PROFILE_SAVE = z
  .object({ person: PERSON, name: NAME.optional(), picture: PICTURE.optional() })
  .strict()
  .refine(({ name, picture }) => name !== undefined || picture !== undefined, 'a name, a picture or both');

/**
 * What the page sends to change a person's name or photo: whose, and the change.
 *
 * @throws SyntaxError for a text that is no JSON; ZodError for a wrong value.
 */
export function profileSave(text: string): { readonly person: string | null; readonly change: ProfileChange } {
  const { person, ...change } = PROFILE_SAVE.parse(JSON.parse(text));
  return { person, change };
}
