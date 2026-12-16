// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The domain reads no clock: what day it is comes in through a port (dependency-cruiser checks it imports no I/O).
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'vitest';

/** The domain's folder. */
const DOMAIN = new URL('../../src/domain/', import.meta.url).pathname;

test.each(readdirSync(DOMAIN).sort())('the domain reads no clock: %s', (name) => {
  const text = readFileSync(`${DOMAIN}${name}`, 'utf8');
  assert.doesNotMatch(text, /new Date\(\)|Date\.now|performance\.now/u);
});
