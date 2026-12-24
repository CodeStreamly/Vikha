// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The shared settings, one set for everyone in the workspace, as the design system keeps them. */

/** A value of the shared settings: what JSON can hold. */
export type SettingValue = string | number | boolean | null | SettingValue[] | { [key: string]: SettingValue };

/** The shared settings as the design system keeps them, one set for everyone. */
export type Settings = Record<string, SettingValue>;
