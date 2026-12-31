// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a payment says of itself, in the columns our database keeps it in and back: its terms with the amount or why
 * there is none, the question whether it comes, and how it was taken out.
 *
 * @remarks
 * A line of its log keeps the terms under the same names.
 */
import { AMOUNT_WHYS, moneyFromDecimal, OUT_KINDS, type PaymentOut, type PaymentQuestion } from '@vikha/domain';
import type { Selectable } from 'kysely';
import { z } from 'zod';
import { isMoney, type StoredAmount } from '../../domain/storedAmount.ts';
import type { StoredTerms } from '../../domain/stored.ts';
import { minuteOf } from './connection.ts';
import { moneyColumns } from './queries.ts';
import type { PaymentsTable } from './schema.ts';

/** Why a payment has no amount. */
export const WHY = z.enum(AMOUNT_WHYS);

/** How a payment is taken out. */
export const OUT_KIND = z.enum(OUT_KINDS);

/** The columns of the amount. */
type AmountColumns = Pick<Selectable<PaymentsTable>, 'amount' | 'currency' | 'amount_why' | 'awaited_since'>;

/** The columns of the question. */
type QuestionColumns = Pick<Selectable<PaymentsTable>, 'question_on' | 'question_by' | 'question_at'>;

/** The columns of how the payment was taken out. */
type OutColumns = Pick<Selectable<PaymentsTable>, 'out_kind' | 'out_comment' | 'out_by' | 'out_at'>;

/** The columns of the terms but the question. */
type TermsColumns = AmountColumns &
  Pick<Selectable<PaymentsTable>, 'project' | 'title' | 'due_by_contract' | 'terms_days'>;

/** The columns the amount is kept in, or why there is none. */
function amountColumns(amount: StoredAmount): AmountColumns {
  if (isMoney(amount)) return { ...moneyColumns(amount), amount_why: null, awaited_since: null };
  return { amount: null, currency: amount.currency, amount_why: amount.why, awaited_since: amount.since };
}

/** The amount these columns keep, or why there is none. */
function amountIn({ amount, currency, ...none }: AmountColumns): StoredAmount {
  if (amount !== null) return moneyFromDecimal(amount, currency);
  return { currency, why: WHY.parse(none.amount_why), since: none.awaited_since };
}

/** The columns a payment's terms are kept in, its question apart. */
export function termsColumns(terms: StoredTerms): TermsColumns {
  return {
    project: terms.project,
    title: terms.title,
    ...amountColumns(terms.amount),
    due_by_contract: terms.dueByContract,
    terms_days: terms.termsDays,
  };
}

/** The terms these columns keep, the question apart. */
export function termsIn(row: TermsColumns): Omit<StoredTerms, 'question'> {
  return {
    ...{ project: row.project, title: row.title, amount: amountIn(row) },
    ...{ dueByContract: row.due_by_contract, termsDays: row.terms_days },
  };
}

/** The columns the question is kept in; empty while there is none. */
export function questionColumns(question: PaymentQuestion | undefined): QuestionColumns {
  if (question === undefined) return { question_on: null, question_by: null, question_at: null };
  return { question_on: question.on, question_by: question.by, question_at: question.at };
}

/** The question these columns keep; nothing while there is none. */
export function questionIn({ question_on: on, question_by: by, question_at: at }: QuestionColumns): {
  question?: PaymentQuestion;
} {
  return on === null || by === null || at === null ? {} : { question: { on, by, at: minuteOf(at) } };
}

/** The columns that keep how the payment was taken out; empty while it stands. */
export function outColumns(out: PaymentOut | null): OutColumns {
  if (out === null) return { out_kind: null, out_comment: null, out_by: null, out_at: null };
  return { out_kind: out.kind, out_comment: out.comment, out_by: out.by, out_at: out.at };
}

/** How these columns say the payment was taken out; nothing while it stands. */
export function outIn({ out_kind: kind, out_comment: comment, out_by: by, out_at: at }: OutColumns): {
  out?: PaymentOut;
} {
  if (comment === null || by === null || at === null) return {};
  return { out: { kind: OUT_KIND.parse(kind), comment, by, at: minuteOf(at) } };
}
