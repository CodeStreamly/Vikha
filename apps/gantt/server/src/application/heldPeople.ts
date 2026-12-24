// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The stores of what people keep in Vikha about people, over whichever workspace the copy holds at each call. */
import type { PartsHolder } from './copyParts.ts';
import type { PeopleStores } from './ports.ts';

/** The stores of whichever workspace the copy holds at each call. */
export function heldPeople(copy: PartsHolder): PeopleStores {
  return {
    timeOff: {
      all: () => copy.parts().timeOff.all(),
      add: (begun) => copy.parts().timeOff.add(begun),
      move: (opened, move) => copy.parts().timeOff.move(opened, move),
    },
    cards: {
      all: () => copy.parts().cards.all(),
      change: (opened, change) => copy.parts().cards.change(opened, change),
    },
    notes: {
      of: (author) => copy.parts().notes.of(author),
      keep: (author, person, note) => copy.parts().notes.keep(author, person, note),
    },
  };
}
