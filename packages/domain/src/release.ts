// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The product's last release, for the code that runs from a checkout and not from an image.
 *
 * @remarks
 * release-please writes `release.json` with `version.txt` at each release. It is a module of this folder, which the
 * development copy mounts whole, so `node --watch` reads the next release's number by itself; `version.txt` could
 * only be mounted alone, and a mount of one file keeps the one git has since replaced.
 */
import release from './release.json' with { type: 'json' };

/** The version of the last release: `0.13.2`. */
export const LAST_RELEASE: string = release.version;
