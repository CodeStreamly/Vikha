// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** How a person reaches Vikha's developers: the one record «Help and feedback» and «About Vikha» read. */
import type { FeedbackHost } from '../../../design-system/index.d.ts';

/**
 * Vikha's public repository (its bug form, Discussions → Ideas, private vulnerability reporting), its documentation,
 * and the address SECURITY.md names for a security hole.
 *
 * @remarks
 * It names nothing of a workspace (where its problems go is added at each draw, `presentation/helpProps.ts`): the
 * design builds a report's details from the page's own version, clock and screen.
 * `scripts/checks/tests/test_repository.py` keeps `securityEmail` equal to SECURITY.md's address.
 */
export const FEEDBACK: FeedbackHost = {
  repo: 'https://github.com/CodeStreamly/Vikha',
  docs: 'https://docs.vikha.codestreamly.com',
  securityEmail: 'info@codestreamly.com',
};
