// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invented values start over before every test of the shared domain's and the server's runs (Vitest's `setupFiles`
 * in both configs), so a test draws the same ones alone, in any order and in a mutation run.
 */
import { beforeEach } from 'vitest';
import { startOver } from './invented.ts';

beforeEach(() => {
  startOver();
});
