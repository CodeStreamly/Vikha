// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When a workspace is entered by its owner's account alone (#768): every state of the rule, one row each.
 *
 * @remarks
 * Ola owns Acme by her name; `ola@acme.example` is her account.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isByAccountAlone, type SignInNow } from '../../src/domain/accountAlone.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { WorkspaceSettings } from '../../src/domain/workspace.ts';
import { makeEmail } from '../factories.ts';
import { makeOwnersPass } from '../signInClients.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The address of Ola's name, and the one of her account. */
const [OLA, ACCOUNT] = [nameEmail('Ola'), makeEmail('ola')];

/** Whom the sign-in in use lets in: anyone, Acme's accounts, or another company's. */
const [ANYONE, ACMES, LUMENS] = [
  { kind: 'anyone' },
  { kind: 'company', domain: 'acme.example' },
  { kind: 'company', domain: 'lumen.example' },
] as const;

/** Ola's settings, owned by her name with her account beside it unless a row says otherwise. */
function makeOlas(over: Partial<WorkspaceSettings> = {}): WorkspaceSettings {
  return makeWorkspaceSettings({ owner: OLA, ownerAccount: ACCOUNT, ...over });
}

/** The copy on its own machine, letting these accounts in. */
function makeNow(audience: SignInNow['audience'], isOnOwnMachine = true): SignInNow {
  return { isOnOwnMachine, audience };
}

/** Ola's settings with a pass of the sign-in's test, by this account of this company. */
function makePassed(domain: string | null, email = ACCOUNT): WorkspaceSettings {
  return makeOlas({ signInPass: makeOwnersPass({ email, domain }) });
}

test.for([
  ['AC1: an account beside the name, anyone let in', makeOlas(), makeNow(ANYONE), true],
  ['AC1: an owner by an account alone', makeWorkspaceSettings({ owner: ACCOUNT }), makeNow(ACMES), true],
  ['AC1: the account’s own company let in, by its address', makeOlas(), makeNow(ACMES), true],
  ['AC1: the company the account passed as let in', makePassed('lumen.example'), makeNow(LUMENS), true],
  ['AC1: one of two accounts let in', makeOlas({ owner: 'ola@lumen.example' }), makeNow(LUMENS), true],
  ['AC4: a name alone', makeWorkspaceSettings({ owner: OLA }), makeNow(ANYONE), false],
  ['AC4: no owner yet', makeWorkspaceSettings(), makeNow(ANYONE), false],
  ['AC5: nobody let in by an account', makeOlas(), makeNow(null), false],
  ['AC5: another company let in', makeOlas(), makeNow(LUMENS), false],
  ['AC5: a company let in, the account of none by its pass', makePassed(null), makeNow(ACMES), false],
  ['AC5: a pass of another account', makePassed('lumen.example', makeEmail('zoe')), makeNow(LUMENS), false],
  ['AC6: a name given back', makeOlas({ ownerName: nameEmail('Dana') }), makeNow(ANYONE), false],
  ['AC1: a copy on a server', makeOlas(), makeNow(ANYONE, false), false],
] as const)('by the account alone, %s', ([, settings, now, isAlone]) => {
  assert.equal(isByAccountAlone(settings, now), isAlone);
});
