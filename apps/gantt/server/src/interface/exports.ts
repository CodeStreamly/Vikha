// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `GET /api/export`: the workspace as a file to keep, or one project of it with `?project=<id>`, holding what the
 * person asking may see (`domain/exporting.ts`).
 *
 * @remarks
 * For anyone who may see the chart (`rights.ts`): the file tells them nothing the page does not. Answers: 200 with the
 * file as an attachment, 400 a query that asks for anything else, 403 not allowed, 404 a project not among those the
 * person sees, 422 a copy that holds no workspace. What is written is read back first (`exportFile.ts`), so no file
 * leaves that an import could not read, nor any field that has no place in one.
 */
import type { Hono } from 'hono';
import { z } from 'zod';
import type { WorkspaceExport } from '@vikha/domain';
import type { ReadingAsker } from '../application/author.ts';
import { exportSources, exportWorkspace } from '../application/exporting.ts';
import { UnknownProjectError } from '../domain/exporting.ts';
import { RefusedError } from '../domain/recording.ts';
import { json, type Bound, type Ctx } from './answering.ts';
import { heldIn, type Held } from './attached.ts';
import { firstLine } from './bodies.ts';
import { exportRead } from './exportFile.ts';
import { servicesIn } from './requestWorkspace.ts';
import { askerIn } from './rights.ts';
import type { Services } from './services.ts';

/** What an export asks for: a project by its id, or nothing for the whole workspace; anything else is refused. */
const ASKED = z.strictObject({
  project: z
    .string()
    .regex(/^[a-z0-9]+$/u, "a project's id")
    .exactOptional(),
});

/** An exported file, its name, and how much it holds. */
interface Exported {
  readonly file: WorkspaceExport;
  readonly name: string;
  readonly held: Held;
}

/**
 * The file of the project (null: of the workspace) for this reader, named by what it is of and the day.
 *
 * @throws RefusedError when the copy holds no workspace; UnknownProjectError for a project the reader does not see.
 */
export async function exportFor(services: Services, project: string | null, reader: ReadingAsker): Promise<Exported> {
  const sources = exportSources(services);
  const file = exportRead(JSON.stringify(await exportWorkspace(sources, project, reader)));
  const name = `vikha-${project ?? 'workspace'}-${sources.clock.today()}.json`;
  return { file, name, held: heldIn(file) };
}

/** The file of the project (null: of the workspace) as an attachment. */
async function exportedFile(c: Ctx, services: Services, project: string | null): Promise<Response> {
  const { file, name } = await exportFor(services, project, askerIn(c, services));
  const answer = json(c, 200, file);
  answer.headers.set('Content-Disposition', `attachment; filename="${name}"`);
  return answer;
}

/** The export's answer, or why there is none; an error nobody expected goes on, one of the written file included. */
async function exportAnswered(c: Ctx, services: Services): Promise<Response> {
  const asked = ASKED.safeParse(c.req.query());
  if (!asked.success) return json(c, 400, { error: firstLine(asked.error) });
  try {
    return await exportedFile(c, services, asked.data.project ?? null);
  } catch (error: unknown) {
    if (!(error instanceof RefusedError)) throw error;
    return json(c, error instanceof UnknownProjectError ? 404 : 422, { error: error.message });
  }
}

/** `GET /api/export`. */
export function exportRoutes(app: Hono<Bound>): void {
  app.get('/api/export', (c) => exportAnswered(c, servicesIn(c)));
}
