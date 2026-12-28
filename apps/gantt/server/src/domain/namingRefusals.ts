// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The refusals of a change of what a project is called that a form words by itself: a name another project holds, a
 * code that is no key, and a line its history does not have.
 */
import { FieldRefusedError, RefusedError } from './recording.ts';

/** The project that holds a name: what it is called now, and whether the name is only one it had. */
interface NameHolder {
  readonly name: string;
  readonly isFormer: boolean;
}

/** A name, or a code, refused as another project has it or had it. */
export class NameTakenError extends FieldRefusedError {
  /** What the page knows the refusal by. */
  readonly kind: 'name-taken';
  /** The name refused. */
  readonly said: string;
  /** The project that holds it; null when the person sees none that does. */
  readonly holder: NameHolder | null;

  /** The refusal of this name in this field of the form. */
  constructor(field: string, said: string, holder: NameHolder | null) {
    super(field, `«${said}» is taken by ${holder === null ? 'another project' : `«${holder.name}»`}`);
    this.kind = 'name-taken';
    this.said = said;
    this.holder = holder;
  }
}

/** A code no key of tasks can start with, asked for a project kept in Vikha; or none, asked for one that has a key. */
export class KeyShapeError extends FieldRefusedError {
  /** What the page knows the refusal by. */
  readonly kind = 'key-shape';

  /** The refusal, with the words for one who reads them as they are. */
  constructor() {
    super('code', 'the key takes 2 to 10 Latin letters and digits, a letter first');
  }
}

/** A line to go back before that the project's history does not have. */
export class StepGoneError extends RefusedError {
  /** What the page knows the refusal by. */
  readonly kind = 'step-gone';

  /** The refusal, with the words for one who reads them as they are. */
  constructor() {
    super('The history has no such line: there is nothing to restore.');
  }
}
