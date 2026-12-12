---
id: VK-59
created: 2026-12-12
needs: []
milestone: Foundation
design: none
---

# The CLA and the open-core licences, done the way the sources do it

**Why.** The owner chose the open-core model as Papermark runs it (`.claude/rules/product.md` → Business and licence):
the core under AGPL-3.0, paid features in `ee/` under a commercial licence, CodeStreamly's hosted Vikha as the paid
service. `CLA.md` is an adaptation of the Apache ICLA v2.0 with no promise back to contributors, no version, and a
signing line taken from a GitHub action that is archived. It has to match the practice of the projects that run this
model before the first outside contribution.

**What the sources do** (read 12 Dec 2026):

- Apache ICLA (https://www.apache.org/licenses/icla.pdf, now V2.2) and the contributor agreements page
  (https://www.apache.org/licenses/contributor-agreements.html): a non-exclusive licence, present and future
  contributions, a separate corporate agreement, a signature record with name, e-mail and date.
- Element (https://static.element.io/legal/contributor-license-agreement.pdf, AGPL-3.0 plus a proprietary licence):
  the Apache text with a named legal entity, a version and date, a contact address, and an outbound promise: the
  contribution may go under the proprietary licence provided it also stays under an OSI-approved licence.
- Papermark (https://github.com/mfts/papermark: `LICENSE`, `ee/LICENSE.md`, `CLA.md`): AGPL-3.0 outside `ee/`;
  `ee/` under a commercial licence (production only with a subscription; development and testing allowed); a
  CLA that is a sublicensable, non-exclusive licence with a patent licence and a governing law.
- Project Harmony (https://contributoragreements.org/, https://harmonyagreements.org/guide): choose a governing law
  and exclude the CISG, a moral-rights section, an effective date so contributions made before signing are
  covered, an outbound option.
- The DCO (https://developercertificate.org/) gives no right to relicense, so it cannot replace a CLA here.
- Signing: the CLA Assistant GitHub App (https://github.com/cla-assistant/cla-assistant) records the account per
  CLA version, re-asks on a change, exports CSV, and takes a metadata form; `contributor-assistant/github-action`
  is archived (23 Mar 2026).

**Done when.**

1. `CLA.md` names CodeStreamly as a legal entity (form, country, number, address: the owner gives them), carries a
   version and date, an outbound promise in Element's wording (also available under AGPL-3.0 or another
   OSI-approved licence), coverage of contributions made before signing, a contact address, what personal data the
   signature keeps and where, and a plain sentence that the grant cannot be withdrawn for what was submitted.
2. The owner has decided, through AskUserQuestion: the governing law (or none, as Apache and Element), moral rights,
   and how a company signs (Grafana's account clause or a separate corporate CLA); the text follows his answers.
3. Signing runs through the CLA Assistant GitHub App on the repository, with bots allowlisted; `CONTRIBUTING.md`,
   `.github/PULL_REQUEST_TEMPLATE.md` and `Docs/Going-public.md` say the same.
4. `ee/LICENSE.md` exists with CodeStreamly's commercial licence in Papermark's shape, and the root `LICENSE` says
   which folders it covers; nothing is in `ee/` yet.
5. The owner approves the final texts through AskUserQuestion. Not legal advice: `Docs/Going-public.md` keeps the
   step to have them read by a lawyer before the repository is public.
