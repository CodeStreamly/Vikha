// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The own words of the workspace's delete page, drawn outside the chart, in each language.
 *
 * @remarks
 * Russian and Ukrainian are written as code points, so this file stays English only (`scripts/checks/english.py`).
 *
 * @knownIssue design - these words live here, not in the design system's dictionary where every other word of the
 * page is, project/dialogs/ask-2026-12-18-workspace-delete.json (#308)
 */
import type { Lang } from '../../../design-system/index.d.ts';

/** A page's words in one language, one under each key. */
type Words<Key extends string> = Readonly<Record<Key, string>>;

/** What the delete page says around the name: the window's title, the lead, the field's label and the button. */
type DeleteWords = Words<'title' | 'lead' | 'label' | 'submit'>;

/** The page's words by language. */
export const DELETE_WORDS: Readonly<Record<Lang, DeleteWords>> = {
  en: {
    title: 'Delete the workspace for good',
    lead:
      'Its plan, money, people, settings and connections are deleted, and nothing can bring them back. You are ' +
      'signed out after; the next person to sign in gets a demo workspace.',
    label: "The workspace's name",
    submit: 'Delete for good',
  },
  ru: {
    title:
      '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u043e ' +
      '\u043d\u0430\u0432\u0441\u0435\u0433\u0434\u0430',
    lead:
      '\u0415\u0433\u043e \u043f\u043b\u0430\u043d, \u0434\u0435\u043d\u044c\u0433\u0438, \u043b\u044e\u0434\u0438, ' +
      '\u043d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 \u0438 \u043f\u043e\u0434\u043a\u043b\u044e\u0447\u0435\u043d\u0438\u044f ' +
      '\u0431\u0443\u0434\u0443\u0442 \u0443\u0434\u0430\u043b\u0435\u043d\u044b, \u0438 \u0432\u0435\u0440\u043d\u0443\u0442\u044c ' +
      '\u0438\u0445 \u0431\u0443\u0434\u0435\u0442 \u043d\u0435\u043b\u044c\u0437\u044f. \u041f\u043e\u0441\u043b\u0435 ' +
      '\u044d\u0442\u043e\u0433\u043e \u0432\u044b \u0432\u044b\u0439\u0434\u0435\u0442\u0435; ' +
      '\u0441\u043b\u0435\u0434\u0443\u044e\u0449\u0438\u0439, \u043a\u0442\u043e \u0432\u043e\u0439\u0434\u0451\u0442, ' +
      '\u043f\u043e\u043b\u0443\u0447\u0438\u0442 \u0434\u0435\u043c\u043e-\u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u043e.',
    label:
      '\u041d\u0430\u0437\u0432\u0430\u043d\u0438\u0435 \u043f\u0440\u043e\u0441\u0442\u0440\u0430\u043d\u0441\u0442\u0432\u0430',
    submit: '\u0423\u0434\u0430\u043b\u0438\u0442\u044c \u043d\u0430\u0432\u0441\u0435\u0433\u0434\u0430',
  },
  uk: {
    title:
      '\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438 \u043f\u0440\u043e\u0441\u0442\u0456\u0440 \u043d\u0430\u0437\u0430\u0432\u0436\u0434\u0438',
    lead:
      '\u0419\u043e\u0433\u043e \u043f\u043b\u0430\u043d, \u0433\u0440\u043e\u0448\u0456, \u043b\u044e\u0434\u0438, ' +
      '\u043d\u0430\u043b\u0430\u0448\u0442\u0443\u0432\u0430\u043d\u043d\u044f \u0439 \u043f\u0456\u0434\u043a\u043b\u044e\u0447\u0435\u043d\u043d\u044f ' +
      '\u0431\u0443\u0434\u0435 \u0432\u0438\u0434\u0430\u043b\u0435\u043d\u043e, \u0456 \u043f\u043e\u0432\u0435\u0440\u043d\u0443\u0442\u0438 ' +
      '\u0457\u0445 \u043d\u0435 \u0432\u0434\u0430\u0441\u0442\u044c\u0441\u044f. \u041f\u0456\u0441\u043b\u044f ' +
      '\u0446\u044c\u043e\u0433\u043e \u0432\u0438 \u0432\u0438\u0439\u0434\u0435\u0442\u0435; ' +
      '\u043d\u0430\u0441\u0442\u0443\u043f\u043d\u0438\u0439, \u0445\u0442\u043e \u0443\u0432\u0456\u0439\u0434\u0435, ' +
      '\u043e\u0442\u0440\u0438\u043c\u0430\u0454 \u0434\u0435\u043c\u043e-\u043f\u0440\u043e\u0441\u0442\u0456\u0440.',
    label: '\u041d\u0430\u0437\u0432\u0430 \u043f\u0440\u043e\u0441\u0442\u043e\u0440\u0443',
    submit: '\u0412\u0438\u0434\u0430\u043b\u0438\u0442\u0438 \u043d\u0430\u0437\u0430\u0432\u0436\u0434\u0438',
  },
};
