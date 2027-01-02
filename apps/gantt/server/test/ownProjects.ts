// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Test data of a project made in Vikha itself: «Harbor» as kept, as asked for and as the tracker calls one of its own.
 *
 * @remarks
 * The defaults are pinned by `test/smoke/projectFactories.test.ts`.
 */
import type { ProjectChange, ProjectsSeen } from '@vikha/domain';
import type { ProjectAsked } from '../src/domain/makingProjects.ts';
import type { PickAsked, TrackerProjectFound } from '../src/domain/pickedProjects.ts';
import type { KnownProject, ProjectStep } from '../src/domain/projects.ts';
import { without } from '../src/domain/recording.ts';
import type { ProjectShown } from '../src/domain/projectShown.ts';
import type { SourcedTask } from '../src/domain/tasks.ts';
import { makeKnown, makeProjectChange, originTasks, type Renaming } from './projects.ts';
import { makeRights, rightsByEach } from './rights.ts';
import { askerWith } from './savers.ts';
import type { SavingAsker } from '../src/application/author.ts';

/** «Harbor», made in Vikha, from 7 Dec 2026 to 26 Feb 2027. */
export function makeHarbor(over: Partial<KnownProject> = {}): KnownProject {
  const own = { start: '2026-12-07', deadline: '2027-02-26' };
  return makeKnown({ id: 'harbor', name: 'Harbor', sources: [], own, ...over });
}

/** «Harbor» as the page asks for it: no code, no former name. */
export function makeAsked(over: Partial<ProjectAsked> = {}): ProjectAsked {
  const days = { start: '2026-12-07', deadline: '2027-02-26' };
  return { name: 'Harbor', code: null, formerNames: [], ...days, ...over };
}

/** «Harbor» as the tracker has it: its key, its name and the id Vikha keeps for it. */
export function makeFound(over: Partial<TrackerProjectFound> = {}): TrackerProjectFound {
  return { key: 'HRB', name: 'Harbor', source: 't-9', ...over };
}

/** The tracker's «Harbor» as the page asks for it with nothing typed. */
export function makePickAsked(over: Partial<PickAsked> = {}): PickAsked {
  return { name: '', code: null, formerNames: [], ...over };
}

/** «Harbor» kept together with the tracker's. */
export function makeKeptPick(over: Partial<KnownProject> = {}): KnownProject {
  const sources = [{ id: 't-9', name: 'Harbor', key: 'HRB' }];
  return makeKnown({ id: 'harbor', name: 'Harbor', sources, code: 'HRB', ...over });
}

/** «Harbor» as an agent says it, coded `HRB`, for pm-1, as agreed. */
export function makeHarborSaid(): Readonly<Record<string, unknown>> {
  return { name: 'Harbor', code: 'hrb', start: '2026-12-07', deadline: '2027-02-26', by: 'pm-1', comment: 'agreed' };
}

/** The change that makes a project, by pm-1, with no reason; any of it may be given. */
export function makeAdding(over: Partial<ProjectChange> = {}): ProjectChange {
  return makeProjectChange('project.add', { comment: '', ...over });
}

/** The line that made «Harbor», with this reason (none unless given). */
export function makeMade(comment = ''): ProjectStep {
  const summary = 'New project «Harbor»: start 2026-12-07; deadline 2027-02-26';
  return { ...makeAdding({ comment, summary }), at: '2026-12-03T14:05' };
}

/** Dana, who sees every project unless given these. */
export function makeMaker(projects: ProjectsSeen = 'all'): SavingAsker {
  return askerWith(makeRights({ projects }), 'Dana@acme.example');
}

/** Dana, who sees the money of every project and makes the plan of the website alone. */
export function makePlannerOfSite(): SavingAsker {
  const ground = { projects: [{ id: 'acmewebsite', team: [] }], people: [] };
  const rows = [
    [{ plan: { do: ['see', 'create'], whose: 'projects' } }, ['acmewebsite']],
    [{ payments: { do: ['see'], whose: 'projects' } }, 'all'],
  ] as const;
  return { ...makeMaker(), rights: rightsByEach(rows, ground) };
}

/** «Harbor» made in this copy, any of it asked otherwise. */
export function harborMade({ naming }: Renaming, over: Partial<ProjectAsked> = {}): Promise<ProjectShown> {
  return naming.add(makeMaker(), makeAsked(over), makeAdding());
}

/** The website's tasks, and one of a project of the tracker's own called this, under its id there when given one. */
export function tasksBeside(name: string, id?: string): SourcedTask[] {
  return originTasks('Acme — Website').map((task) => {
    if (task.item.key !== 'AC-6') return task;
    const bare = without(task, ['origin']);
    return { ...bare, project: name, ...(id === undefined ? {} : { origin: { id, readAs: name } }) };
  });
}
