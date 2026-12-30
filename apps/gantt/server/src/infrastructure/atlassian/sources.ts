// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The task source and the priorities built from the tracker's settings the composition root read: Jira mirrored into
 * the cache when the account is set, else the cache alone.
 */
import type { TrackerProjects } from '@vikha/domain';
import type { Priorities, TaskSource } from '../../application/ports.ts';
import type { TrackerAccounts } from '../../application/trackerPorts.ts';
import { publicOnly, trackerSend } from '../publicAddress.ts';
import { minuteIn } from '../zone.ts';
import { JiraAccounts } from './accounts.ts';
import { NoCredentials, NothingChosen, type JiraCache } from './cache.ts';
import { ConfluencePriorities } from './confluence.ts';
import { JiraApi } from './jira.ts';
import { JiraMirror } from './mirror.ts';
import type { TrackerShape } from './shape.ts';

/** The tracker's account and the projects it is read for. */
export interface TrackerAccount {
  readonly site: string;
  readonly email: string;
  readonly token: string;
  readonly projects: TrackerProjects;
}

/** The cache the tasks are mirrored into, the page that ranks the projects (empty: none), the site's shape. */
interface TrackerPlaces {
  readonly cache: JiraCache;
  readonly page: string;
  readonly shape: TrackerShape;
}

/** The accounts of Jira sites, reached as the tasks are: at public addresses only. */
export function trackerAccounts(): TrackerAccounts {
  return new JiraAccounts(publicOnly(trackerSend));
}

/** Jira mirrored into the cache, and the priorities page, when the account is set and a project of it chosen; else the cache alone. */
export function trackerSources(
  given: TrackerAccount | null,
  { cache, page, shape }: TrackerPlaces,
  zone: string,
): readonly [TaskSource, Priorities | null] {
  if (given === null) return [new NoCredentials(cache, shape), null];
  const { projects, ...signedIn } = given;
  if (projects.length === 0) return [new NothingChosen(cache, shape), null];
  const account = { ...signedIn, send: publicOnly(trackerSend) };
  const minute = (): string => minuteIn(new Date(), zone);
  return [
    new JiraMirror(new JiraApi(account, projects, shape), cache, minute),
    page === '' ? null : new ConfluencePriorities(account, page),
  ];
}
