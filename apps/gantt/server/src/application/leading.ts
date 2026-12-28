// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The words before a line of a history whose summary the server writes itself: whose agent made the change.
 *
 * @knownIssue defect - the page writes its own words for a line about money, a card or a day off, so there it names the
 * person alone and not that an agent made the change (#815)
 */

/** A change with the words before its line in the history; none when a person made it on the page. */
export type Led<Changing> = Changing & { readonly lead?: string };
