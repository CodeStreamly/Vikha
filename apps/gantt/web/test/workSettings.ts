// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The settings' «Tasks» open in the real GanttApp, over a server in memory: what it saves through is what the page wires,
 * and what it shows is read back.
 */
import assert from 'node:assert/strict';
import * as React from 'react';
import type { WorkLists, WorkStatus, WorkType } from '@vikha/domain';
import { entryCalled } from '@vikha/domain/testing';
import type { Opened } from '../src/application/loadPlan.ts';
import { setupOf } from '../src/application/setupParts.ts';
import { WorkKeeper } from '../src/application/work.ts';
import { mountPage } from '../src/presentation/ganttPage.ts';
import { workspaceSetupProps } from '../src/presentation/workspaceSetup.ts';
import { openDesignSystem } from './designSystem.ts';
import { makePageDeps } from './drawing.ts';
import { plan, reporter } from './fixtures.ts';
import { makePressedPage, stretchBrowser } from './pressing.ts';
import { makeWorkspaceView } from './settingUp.ts';
import { makeRights, makeSignedInHere } from './signingIn.ts';
import { makeOpenedWork, type FakeWorkStore } from './workLists.ts';

/** What GanttApp hands the part of its settings that lists the statuses or the types. */
interface PartProps {
  readonly data: { readonly work: WorkLists };
  readonly edit: {
    /** A draft as the form saves it, over the entry it was opened on: an added one has no id and none. */
    onSave(draft: object, list: string, seen: object | null): Promise<unknown>;
    onRemove(entry: object, list: string, to: string | null): Promise<unknown>;
  } | null;
}

/** The part's draw, and the last props GanttApp gave it. */
interface Part {
  readonly draw: (props: PartProps) => React.ReactElement;
  last: PartProps | null;
}

/** What a form saves: an entry's fields, with its id unless it is an added one. */
type Draft = Partial<Omit<WorkStatus & WorkType, 'id'>> & { readonly id: string | null };

/** The settings' «Tasks» open in the real GanttApp over a server. */
interface OpenSettings {
  /** The lists as the page shows them. */
  readonly shown: () => WorkLists;
  /** Save a draft as the part's form does, and wait until it is drawn; resolves with why it was refused, else null. */
  readonly save: (list: 'statuses' | 'types', draft: Draft) => Promise<unknown>;
  /** Remove the entry called this, its tasks going to the one with this id. */
  readonly remove: (list: 'statuses' | 'types', called: string, to?: string | null) => Promise<unknown>;
  readonly press: (words: string) => Promise<void>;
  readonly words: () => string;
}

const design = await openDesignSystem();

/** Whether the bundle has the part. */
function hasPart(value: object): value is { WorkRows: Part['draw'] } {
  return 'WorkRows' in value;
}

/** The part as the bundle draws it, with every props GanttApp gives it kept. */
function watchPart(): Part {
  if (!hasPart(design)) throw new Error('The design system has no WorkRows');
  const { WorkRows: draw } = design;
  const part: Part = { draw, last: null };
  design.WorkRows = (props) => {
    part.last = props;
    return draw(props);
  };
  return part;
}

const part = watchPart();

/** Takes the page opened last away: the part hears one page at a time. */
let leaveLast = (): Promise<void> => Promise.resolve();

/** What the part was given last. */
function given(): PartProps {
  assert.ok(part.last !== null, 'the settings show no such part');
  return part.last;
}

/** The entry the form of this draft was opened on; null for an added one. */
function openedOn(list: 'statuses' | 'types', { id }: Draft): object | null {
  return [...given().data.work[list]].find((entry) => entry.id === id) ?? null;
}

/** What becomes of a save: null once it is kept, else why it was refused. */
async function outcome(act: Promise<unknown> | undefined): Promise<unknown> {
  assert.ok(act !== undefined, 'the part only reads');
  return act.then(
    () => null,
    (error: unknown) => error,
  );
}

/** Which part of the settings is open, and whether the person may change them. */
interface Opening {
  readonly on?: string;
  readonly canEdit?: boolean;
}

/** The page over the store, drawn on what `render` draws; answers its draw of the lists as the server has them. */
function mountOver(store: FakeWorkStore, canEdit: boolean, render: (node: React.ReactElement) => void): () => void {
  const last = (): Promise<ReturnType<typeof plan>> => Promise.resolve({ ...plan(), work: store.lists });
  const redraw = (opened: Opened): void => {
    draw(opened, {});
  };
  const work = new WorkKeeper({ store, plan: { last }, draw: redraw, reporter: reporter() });
  const rights = makeRights(canEdit ? {} : { role: 'manager', access: { areas: { settings: 'view' } } });
  const setup = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const host = { document: { getElementById: () => ({}) }, React, Vikha: design };
  const draw = mountPage({
    ...makePageDeps({ ...host, ReactDOM: { createRoot: () => ({ render }) } }),
    onWorkSave: (lists, change) => work.save(lists, change),
    hearing: [work],
    workspace: () => setup,
    signedIn: makeSignedInHere({ role: canEdit ? 'owner' : 'member', rights }),
  });
  return () => {
    redraw(makeOpenedWork(store.lists));
  };
}

/** Open the settings on this part over the store, for the owner or for somebody who may only see them. */
export async function openWorkSettings(
  store: FakeWorkStore,
  { on = 'workstatuses', canEdit = true }: Opening = {},
): Promise<OpenSettings> {
  window.location.hash = `#/portfolio?setup=workspace:${on}`;
  await leaveLast();
  part.last = null;
  const page = await makePressedPage(design);
  leaveLast = page.leave;
  stretchBrowser();
  const open = mountOver(store, canEdit, page.draw);
  await page.settled(async () => {
    await Promise.resolve();
    open();
  });
  const done = async (act: () => Promise<unknown> | undefined): Promise<unknown> => {
    let why: unknown = null;
    await page.settled(async () => {
      why = await outcome(act());
    });
    return why;
  };
  return {
    shown: () => given().data.work,
    save: (list, draft) => done(() => given().edit?.onSave(draft, list, openedOn(list, draft))),
    remove: (list, called, to = null) =>
      done(() => given().edit?.onRemove(entryCalled(given().data.work, list, called), list, to)),
    press: page.press,
    words: page.words,
  };
}
