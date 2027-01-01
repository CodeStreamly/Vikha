// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Time off for the page's tests, as the server keeps it. */
import type { SavedTimeOff } from '../src/application/timeOff.ts';

/** Three days Dana asked off, as kept: waiting since 3 Dec 2026. */
export function makeKeptTimeOff(): SavedTimeOff {
  const days = { id: 'off-1', person: 'dev-1', from: '2026-12-07', to: '2026-12-09', hours: null } as const;
  const asked = { state: 'asked', asked: '2026-12-03', by: null, source: null } as const;
  return { ...days, kind: 'leave', note: '', reason: '', ...asked };
}
