// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a change of a project says of itself in its history: each thing that changed, from what to what.
 */
import type { FormerName, ProjectBefore, ProjectNaming } from '@vikha/domain';
import { isAmong, isSameName } from './projectNames.ts';

/** The former names of the first that are not the same in the second, as the summary lists them. */
function namesBeside(names: readonly FormerName[], others: readonly FormerName[]): string {
  const more = names.filter(({ name, until }) => !others.some((one) => one.name === name && one.until === until));
  return more.map(({ name }) => `«${name}»`).join(', ');
}

/** What is said of the name a renamed project leaves when it may not keep it; nothing when it keeps it. */
function leftOutOf(was: ProjectNaming, { name, formerNames }: ProjectNaming): string[] {
  const isKept = isSameName(was.name, name) || isAmong(formerNames, was.name);
  return isKept ? [] : [`«${was.name}» not kept among the former names, as it leads to another project`];
}

/** What changed of an own project's days, in words. */
function daysBeside(was: ProjectBefore, is: ProjectBefore): string[] {
  const deadline = (one: ProjectBefore): string => one.deadline ?? 'none';
  return [
    ...(is.start === was.start ? [] : [`start ${String(was.start)} → ${String(is.start)}`]),
    ...(deadline(is) === deadline(was) ? [] : [`deadline ${deadline(was)} → ${deadline(is)}`]),
  ];
}

/** What changed from the first to the second, in words: what the project is called and an own one's days. */
export function changesOf(was: ProjectBefore, is: ProjectBefore): string[] {
  const code = (naming: ProjectNaming): string => (naming.code === null ? 'none' : `«${naming.code}»`);
  const added = namesBeside(is.formerNames, was.formerNames);
  const removed = namesBeside(was.formerNames, is.formerNames);
  return [
    ...(is.name === was.name ? [] : [`name «${was.name}» → «${is.name}»`]),
    ...(is.code === was.code ? [] : [`code ${code(was)} → ${code(is)}`]),
    ...(added === '' ? [] : [`former names added: ${added}`]),
    ...(removed === '' ? [] : [`former names removed: ${removed}`]),
    ...daysBeside(was, is),
    ...leftOutOf(was, is),
  ];
}
