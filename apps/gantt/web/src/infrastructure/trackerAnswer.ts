// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The tracker in the server's answers: the projects the workspace reads, and what a check of its connection told. */
import type { TrackerProjects, TrackerSeen } from '@vikha/domain';
import { everyOf, fieldOf, textOf } from './serverAnswer.ts';

/** The projects a value chooses, every one or by their keys; null when it chooses none so. */
export function projectsOf(value: unknown): TrackerProjects | null {
  return value === 'all' ? value : everyOf(value, (key) => (typeof key === 'string' ? key : null));
}

/** A check's answer: what the tracker told, or the server's reason for refusing. */
interface SeenAnswer extends TrackerSeen {
  error?: string;
}

/** The name of a project a value holds beside its key; null when it lacks either. */
function projectNameOf(value: unknown): string | null {
  return textOf(value, 'key') === null ? null : textOf(value, 'name');
}

/** Whether an answer names whose account it is, and its projects. */
export function isSeen(answer: Partial<SeenAnswer>): answer is SeenAnswer {
  return textOf(answer, 'who') !== null && everyOf(fieldOf(answer, 'projects'), projectNameOf) !== null;
}
