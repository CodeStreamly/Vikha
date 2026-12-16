// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings document: validated as the design system keeps it, and kept small.
 *
 * @remarks
 * Their meaning and bounds are the design system's (GanttSettings.clamp); the server keeps the document as given,
 * within a size limit. One set for everyone who opens the chart; the language and the theme stay in each browser.
 */
import type { SettingValue, Settings } from '@vikha/domain';
import { z } from 'zod';

/** The most a settings document may take as JSON; the design system's is a few hundred bytes a project. */
const SETTINGS_BYTES = 16 * 1024;

/** One value of the settings. */
const VALUE: z.ZodType<SettingValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(VALUE), z.record(z.string(), VALUE)]),
);

/** The settings document. */
const SETTINGS: z.ZodType<Settings> = z.record(z.string(), VALUE);

/**
 * A settings document as kept or sent.
 *
 * @throws zod's error when it is not one; a RangeError when it is too large.
 */
export function settingsOf(value: unknown): Settings {
  const settings = SETTINGS.parse(value);
  if (Buffer.byteLength(JSON.stringify(settings)) > SETTINGS_BYTES) throw new RangeError('settings too large');
  return settings;
}

/** The same, from the JSON text the page sends; a SyntaxError when it is not JSON. */
export function settingsText(text: string): Settings {
  const value: unknown = JSON.parse(text);
  return settingsOf(value);
}
