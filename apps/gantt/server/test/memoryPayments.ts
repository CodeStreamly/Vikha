// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Payments kept in memory as our database keeps them: each at its version, a line of the log with every change.
 */
import { randomUUID } from 'node:crypto';
import type { PaymentOut } from '@vikha/domain';
import type { Assignment, Opened, PaymentsStore, PaymentStep, TermsStep } from '../src/application/ports.ts';
import { addedId, isAddedHere } from '../src/domain/addingPayment.ts';
import { unchangedSince } from '../src/domain/conflict.ts';
import type { Imported } from '../src/domain/importing.ts';
import { withFile, withTaken } from '../src/domain/planningRates.ts';
import type { StandingStep } from '../src/domain/standing.ts';
import type {
  NewPayment,
  StoredFinance,
  StoredPayment,
  StoredReceipt,
  StoredStep,
  StoredTerms,
} from '../src/domain/stored.ts';

/** Things kept in memory by id: every one, or one. */
export class MemoryStore<Thing> {
  readonly stored = new Map<string, Thing>();

  /** Every one kept. */
  all(): Promise<Thing[]> {
    return Promise.resolve([...this.stored.values()]);
  }

  /** One kept, or null. */
  get(id: string): Promise<Thing | null> {
    return Promise.resolve(this.stored.get(id) ?? null);
  }
}

/** What an assignment makes of the projects known. */
type Naming = Parameters<PaymentsStore['keepAssigned']>[2];

/** Payments in memory. */
export class MemoryPayments extends MemoryStore<StoredPayment> implements PaymentsStore {
  fin: StoredFinance | null = null;
  /** Where an assignment remembers a name; nowhere unless set. */
  names: ((naming: Naming) => Promise<void>) | null = null;

  /** The finance settings kept. */
  finance(): Promise<StoredFinance | null> {
    return Promise.resolve(this.fin);
  }

  /** The rates kept beside those there, which stay; the settings then. */
  keepRates(taken: StoredFinance): Promise<StoredFinance> {
    this.fin = this.fin === null ? taken : withTaken(this.fin, taken);
    return Promise.resolve(this.fin);
  }

  /** The receipts replaced and the entry logged, when nobody changed the payment since it was opened. */
  async keepReceipts(opened: Opened, received: readonly StoredReceipt[], step: PaymentStep): Promise<StoredPayment> {
    return this.#changed(opened, { received }, step);
  }

  /** The payment's own terms replaced and the entry logged with those before it, when nobody changed it since. */
  async keepTerms(opened: Opened, terms: StoredTerms, step: TermsStep): Promise<StoredPayment> {
    return this.#changed(opened, terms, step, 'question');
  }

  /** What was said of the payment's money logged, when nobody changed it since it was opened. */
  async keepSaid(opened: Opened, step: StoredStep): Promise<StoredPayment> {
    return this.#changed(opened, {}, step);
  }

  /** The project named and the terms replaced, when nobody changed the payment since; neither when either is refused. */
  async keepAssigned(opened: Opened, { terms, step }: Assignment, naming: Naming): Promise<StoredPayment> {
    unchangedSince(this.stored.get(opened.id)?.log ?? [], opened.seen, 'payment');
    await this.names?.(naming);
    return this.keepTerms(opened, terms, step);
  }

  /** The payment kept under an id of its own, and the settings when there are none, or since when there are payments. */
  add(payment: NewPayment, starting: StoredFinance): Promise<StoredPayment> {
    this.fin = { ...(this.fin ?? starting), since: this.fin?.since ?? starting.since };
    const kept = { ...payment, id: addedId(randomUUID()) };
    this.stored.set(kept.id, kept);
    return Promise.resolve(kept);
  }

  /** The payment taken out or put back and the entry logged, when nobody changed it since it was opened. */
  async keepOut(opened: Opened, out: PaymentOut | null, step: StandingStep): Promise<StoredPayment> {
    return this.#changed(opened, out === null ? {} : { out }, step, 'out');
  }

  /** The payments not held yet added, and the settings of the first file. */
  load(got: Imported, since: string): Promise<string[]> {
    const isFirstFile = [...this.stored.keys()].every(isAddedHere);
    const given = { reporting: 'USD', rates: got.rates, rateSources: {}, paidShare: got.paidShare, since };
    this.fin = isFirstFile || this.fin === null ? withFile(given, this.fin) : this.fin;
    const added = got.payments.filter((p) => !this.stored.has(p.id));
    for (const p of added) this.stored.set(p.id, p);
    return Promise.resolve(added.map((p) => p.id));
  }

  /**
   * The payment with these fields replaced, the one named gone unless it is among them, and the step added to its log;
   * refused when it changed since it was opened.
   */
  #changed(
    { id, seen }: Opened,
    fields: Partial<StoredPayment>,
    step: StoredStep,
    replaced?: 'question' | 'out',
  ): StoredPayment {
    const held = this.stored.get(id);
    if (held === undefined) throw new RangeError(`no payment ${id}`);
    unchangedSince(held.log, seen, 'payment');
    const { question, out, ...rest } = held;
    const next = {
      ...rest,
      ...(question === undefined || replaced === 'question' ? {} : { question }),
      ...(out === undefined || replaced === 'out' ? {} : { out }),
      ...{ ...fields, log: [...held.log, step] },
    };
    this.stored.set(id, next);
    return next;
  }
}
