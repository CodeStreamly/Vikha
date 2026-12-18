// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Settings → Connections as GanttApp's props: the clients and their save while the server could list them, nothing
 * while it could not.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { McpState } from '../../../../design-system/index.d.ts';
import { connectionProps } from '../../../src/presentation/connections.ts';

const STATE: McpState = { url: 'https://vikha.acme.example/mcp', clients: [] };

void test('the clients the server listed go to GanttApp with the save that changes them', async () => {
  const saved: McpState[] = [];
  const props = connectionProps(STATE, (next) => {
    saved.push(next);
    return Promise.resolve(next);
  });
  await props.onMcpSave?.(STATE);
  assert.deepEqual([props.mcp, saved], [{ url: 'https://vikha.acme.example/mcp', clients: [] }, [STATE]]);
});

void test('clients the server could not list leave Settings without a Connections part', () => {
  assert.deepEqual(
    connectionProps(null, () => Promise.reject(new Error('unused'))),
    {},
  );
});
