// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Settings → Connections as GanttApp's props: the copy's MCP address, the clients connected to it, and their save. */
import type { GanttAppProps, McpState } from '../../../design-system/index.d.ts';

/**
 * GanttApp's `mcp` and `onMcpSave`, or none when the server could not list the clients, so Settings shows no
 * Connections part rather than an empty one.
 */
export function connectionProps(
  mcp: McpState | null,
  onSave: (next: McpState) => Promise<McpState>,
): Pick<GanttAppProps, 'mcp' | 'onMcpSave'> {
  return mcp === null ? {} : { mcp, onMcpSave: onSave };
}
