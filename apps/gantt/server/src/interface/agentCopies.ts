// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * `save_copy`: a link to one file of the data, which the agent saves for its person without a browser; and its word that
 * it has a file of everything whole, which makes it the last backup, as the page says of «Save backup».
 *
 * @remarks
 * The file is made when the link is opened (`fileLinks.ts`), so the answer tells what there is to save now and the file
 * tells its own moment. The link is a text of the answer and no resource of the protocol: a client that reads resources
 * by itself would open it, and it opens once.
 *
 * @security whoever asks for a file - of the workspace or a project of it, what their person is shown there; of
 *   everything, the copy's owner alone, and no client that may only read: it holds more than such a client reads
 */
import { z } from 'zod';
import { NoLongerInError } from '../application/author.ts';
import type { FileLink } from '../application/fileLinkPorts.ts';
import type { FileLinks } from '../application/fileLinks.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { RefusedError } from '../domain/recording.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { readerOf, type Caller } from './agentAnswers.ts';
import { READ_ONLY } from './agentReach.ts';
import { projectSaid } from './agentRecords.ts';
import { ADDS, tool } from './agentToolSpec.ts';
import { momentTold, type Held } from './attached.ts';
import { exportFor } from './exports.ts';
import { LINK_PATH } from './fileLinks.ts';
import type { Services } from './services.ts';

/** What a copy is asked of. */
const ASKED = z.object({
  of: z.enum(['workspace', 'project', 'everything']),
  project: z.string().min(1).max(200).optional().describe('Its id or name, for a copy of one project'),
  saved: z.iso.datetime({ precision: 3 }).optional().describe('The `at` of a file of everything you have whole'),
});

/** Why a call that names a project for another file, or none for a project's, is refused. */
const MISNAMED = 'A project is named for a copy of one project, and for no other';

/** Why a call that says another file than one of everything is saved is refused. */
const MISSAID = 'Only a file of everything is said to be saved, by its moment';

/** Why a moment is not kept as the last backup's. */
const NEVER = 'No file of everything was given with this moment in the last day: ask for a new link and save it again';

/** What is answered where the workspace was deleted while it was asked. */
const DELETED = 'The workspace was deleted meanwhile, so no copy of it can be saved';

/** Refuse all of the data to anybody but the copy's owner, through a client that may do more than read. */
async function everythingTheirs({ ownsAll, mayPropose }: Caller): Promise<void> {
  if (!(await ownsAll())) throw new NotOwnerError(copyOwnersOnly('saves all of its data'));
  if (!mayPropose) throw new RefusedError(READ_ONLY);
}

/** How much there is to save of everything, for the copy's owner. */
async function everythingHeld(services: Services, caller: Caller): Promise<Held> {
  await everythingTheirs(caller);
  return services.backup.counts();
}

/** The secret of a new link and when it ends; refused in words where the workspace was deleted meanwhile. */
async function madeFor(services: Services, link: Omit<FileLink, 'workspace'>): ReturnType<FileLinks['make']> {
  const workspace = services.workspace.held();
  if (workspace === null) throw new NoLongerInError(DELETED);
  try {
    return await services.fileLinks.make({ ...link, workspace: workspace.id });
  } catch (error: unknown) {
    throw error instanceof RefusedError ? new NoLongerInError(DELETED, { cause: error }) : error;
  }
}

/** A new link to the file asked for, and how much there is to save. */
async function linked(
  services: Services,
  { of, project: said }: Omit<z.infer<typeof ASKED>, 'saved'>,
  asking: Caller,
): Promise<unknown> {
  if ((of === 'project') !== (said !== undefined)) throw new RefusedError(MISNAMED);
  const project = said === undefined ? null : await projectSaid(services, said, asking);
  const caller = project === null ? asking : await asking.again();
  const held =
    of === 'everything'
      ? await everythingHeld(services, caller)
      : (await exportFor(services, project, readerOf(caller))).held;
  const { secret, until } = await madeFor(services, { of, project, ...caller.through });
  const link = new URL(LINK_PATH, caller.entry);
  link.searchParams.set('key', secret);
  const times = { at: momentTold(services.moment.seconds()), until: momentTold(until) };
  const { items: tasks, payments, people } = held;
  return { link: link.href, ...times, tasks, payments, people };
}

/** The moment of a file of everything that the agent has whole, kept as the last backup's; the last one's then. */
async function keptAsLast(services: Services, saved: string, caller: Caller): Promise<unknown> {
  await everythingTheirs(caller);
  if (!(await services.fileLinks.hasGiven(saved))) throw new RefusedError(NEVER);
  return { lastBackup: await services.backup.kept(saved) };
}

/** What the call asks for: a link, or a file it has kept as the last backup. */
async function asked(services: Services, { saved, ...sent }: z.infer<typeof ASKED>, caller: Caller): Promise<unknown> {
  if (saved === undefined) return linked(services, sent, caller);
  if (sent.of !== 'everything' || sent.project !== undefined) throw new RefusedError(MISSAID);
  return keptAsLast(services, saved, caller);
}

/** `save_copy`. */
export const COPIES = tool({
  name: 'save_copy',
  title: 'Save a copy of the data to a file',
  description:
    'Gives a link to one file: of the workspace or one project, as the person may see it, or of everything this Vikha ' +
    'holds, for its owner alone. It opens once, within ten minutes, for whoever has it: show it to nobody. Save it with ' +
    '`curl -f -D - -o FILE LINK`. The copy is whole when curl ends without an error and FILE has the bytes that the ' +
    'header X-Vikha-Backup tells; else delete FILE and ask again. Once a file of everything is whole, call again with ' +
    'the `at` of that header as `saved`: only then is it the last backup. Payments null: not shown to the person.',
  hints: ADDS,
  isForReaders: true,
  input: ASKED,
  run: asked,
});
