// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * ESLint for the shared domain: the page's type-checked TypeScript, its comment rules and its size limits.
 *
 * @remarks
 * The blocks come from the page's lint folder (`apps/gantt/web/lint/`), so every TypeScript package of the repository
 * holds the same rules; what they hold and why is `.claude/rules/code-documentation.md`.
 */
import { packageConfig } from '../../apps/gantt/web/lint/config.ts';

export default packageConfig(import.meta.dirname);
