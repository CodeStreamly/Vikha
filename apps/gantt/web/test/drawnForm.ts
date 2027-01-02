// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The design system with what GanttApp hands the form of a task kept in sight, for tests that save a form. */
import type { ItemFormProps } from '../../design-system/index.d.ts';
import { openDesignSystem } from './designSystem.ts';

/** The form of a task drawn last. */
interface DrawnForm {
  /** What GanttApp gave it; null before one is drawn. */
  given: ItemFormProps | null;
}

/** The design system, and the form it draws last. */
export async function openWithForm(): Promise<{
  readonly design: Awaited<ReturnType<typeof openDesignSystem>>;
  readonly form: DrawnForm;
}> {
  const design = await openDesignSystem();
  const { ItemForm: drawForm } = design;
  const form: DrawnForm = { given: null };
  design.ItemForm = (props) => {
    form.given = props;
    return drawForm(props);
  };
  return { design, form };
}
