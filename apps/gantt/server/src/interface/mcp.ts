// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The agent's entry: MCP over stateless Streamable HTTP at `/mcp`, behind the copy's agent key.
 *
 * @remarks
 * Each request gets a fresh server from {@link agentServer} (MCP 2026-07-28, and the 2025 revision served the same
 * stateless way), answered as one JSON body or, when the exchange needs it, an event stream. Without the key, or with another, it answers 401 with a Bearer
 * challenge and calls no tool.
 */
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Hono } from 'hono';
import { hasAgentKey } from './agentKey.ts';
import { agentServer } from './agentTools.ts';
import { json, type Bound } from './answering.ts';
import type { Services } from './services.ts';

/** `/mcp`, for an agent holding the copy's key. */
export function mcpRoutes(app: Hono<Bound>, services: Services): void {
  const handler = createMcpHandler(() => agentServer(services), {
    onerror: (error) => {
      services.reporter.report(error, { source: 'mcp' });
    },
  });
  app.all('/mcp', async (c) => {
    if (!(await hasAgentKey(c.req.header('Authorization'), services.agentKeys))) {
      const refused = json(c, 401, {
        error: 'An agent connects with the copy’s key: run the command agent-key on the copy',
      });
      refused.headers.set('WWW-Authenticate', 'Bearer realm="vikha"');
      return refused;
    }
    return handler.fetch(c.req.raw);
  });
}
