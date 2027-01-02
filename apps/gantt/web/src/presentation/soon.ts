// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the design system draws and Vikha cannot do yet, told to GanttApp (its `soon`). */
import type { SoonName } from '../../../design-system/index.d.ts';

/**
 * The acts Vikha cannot do yet: each stands at its own place, inactive, with the mark «Soon».
 *
 * @remarks
 * An act named alone has no callback handed to GanttApp. One with a dot is a part of a callback that is handed: the
 * callback's other acts are saved as ever, and a part of the workspace's settings stands as it is saved. An act is
 * taken out of the list by the change that makes it work.
 *
 * @knownIssue scope - each act of the list is shown and cannot be done: the server has no way to keep it (VH-328)
 */
export const SOON: SoonName[] = [
  'onStageSave',
  'onWaitSave',
  'links.waiting',
  'item.move',
  'project.pages',
  'project.presale',
  'timeOff.end',
  'timeOff.open',
  'timeOff.sickSelf',
  'work.links',
  'work.typeNote',
  'payment.forecast',
  'invoice.add',
  'invoice.edit',
  'invoice.delete',
  'invoice.restore',
  'settings.people',
  'settings.fields',
  'settings.resolutions',
  'settings.waiting',
  'settings.keyDay',
  'settings.connectors',
  'settings.code',
  'settings.assistant',
  'settings.openAway',
  'settings.offChain',
];
