-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- An AI client's grant carries the person who allowed it (#296): their sign-in email, by which the agent reads with
-- that person's current access, and their name as it was at the consent, which the history shows («Agent on behalf
-- of <name>»). A one-time code carries the same until it starts its grant.
-- Touches agent_codes and agent_grants: two nullable columns each, without a default, so no table rewrite; the check
-- scans the rows already there (all null, so it holds) under the ACCESS EXCLUSIVE lock of this file. Every grant
-- already there keeps no person and works with the owner's access, as before, until someone allows its client again.
-- The way back drops the columns; it refuses while a grant or a code names a person (`rollbacks/`).

alter table agent_codes
    add column person_email text,
    add column person_name  text,
    add constraint agent_codes_person_check check (
        (person_email is null and person_name is null)
        or (person_email = lower(person_email) and char_length(person_email) between 3 and 320
            and char_length(person_name) between 1 and 200)
    );
comment on column agent_codes.person_email is 'The sign-in email of the person who allowed the client; null on a copy without sign-in.';
comment on column agent_codes.person_name is 'That person''s name at the consent; null with no person.';

alter table agent_grants
    add column person_email text,
    add column person_name  text,
    add constraint agent_grants_person_check check (
        (person_email is null and person_name is null)
        or (person_email = lower(person_email) and char_length(person_email) between 3 and 320
            and char_length(person_name) between 1 and 200)
    );
comment on column agent_grants.person_email is 'The sign-in email of the person who allowed the client, whose access its agent reads with; null for a grant made before grants carried a person (the owner''s access).';
comment on column agent_grants.person_name is 'That person''s name at the consent, as the history shows it; null with no person.';
