// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Vitest for the server: unit, interface, integration (against PostgreSQL), architecture and smoke tests, in random
 * order.
 *
 * @remarks
 * Coverage of `src/` is checked on every run. The floors are the measured coverage and only go up: when tests raise
 * it, raise the floor in the same change. Lines, statements and functions started at the Python server's floor,
 * 98.4, and are now what the tests measure. Branches have a floor of their own: V8 counts every `??`, `?.` and default
 * value as a branch, which coverage.py never did, so the Python number does not carry over. The entry point
 * (`src/main.ts`, a few lines that hand the process to `commands.ts`) is proven by the stage `image` (the image
 * starts and answers /health), not counted here.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    sequence: { shuffle: true },
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts'],
      reporter: ['text-summary'],
      thresholds: { lines: 99.6, statements: 98.9, functions: 98.5, branches: 89.3 },
    },
  },
});
