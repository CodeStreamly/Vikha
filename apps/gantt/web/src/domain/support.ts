// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Where the author takes support: the one record «About Vikha» shows, so a new wallet is a change here alone. */
import type { VikhaSupport } from '../../../design-system/index.d.ts';

/**
 * The author's wallet: USDT on the TRC20 (Tron) network only.
 *
 * @remarks
 * The repository's README names the same wallet for people who read it on GitHub; `scripts/checks/tests/test_repository.py` keeps the two equal.
 */
export const SUPPORT: VikhaSupport = { coin: 'USDT', network: 'TRC20', address: 'TEU49Mb6DJFEyn7gmUHg25k1zEJonwyQV3' };
