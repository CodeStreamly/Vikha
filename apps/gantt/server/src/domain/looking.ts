// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Who looks at what is kept on people: the rules of who sees a card, time off and public holidays read them so. */
import type { Access } from '@vikha/domain';

/** Who looks: their access, and who they are on the plan (null: nobody). */
export interface Looking {
  readonly access: Access;
  readonly person: string | null;
}
