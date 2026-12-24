// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping a person's card: the save of its window (GanttApp's onPersonSave), for one who may edit people.
 *
 * @remarks
 * What is kept of it, and how much of it comes back, is the server's to say: the agreement is changed and shown only
 * where the viewer may see it.
 */
import type { GanttAppProps } from '../../../design-system/index.d.ts';

/** GanttApp's save of a person's card. */
type OnPersonSave = NonNullable<GanttAppProps['onPersonSave']>;

/** A person as the window hands them back, with the card it was opened with changed. */
export type WindowPerson = Parameters<OnPersonSave>[0];

/** The change as the window sends it: who, why and in words what. */
export type WindowCardChange = Parameters<OnPersonSave>[1];

/** Where people's cards are kept. */
export interface CardsStore {
  /** Keep the person's card as changed; resolves to the person as the viewer sees them, rejects with the reason to show. */
  save(person: WindowPerson, change: WindowCardChange): Promise<WindowPerson>;
}
