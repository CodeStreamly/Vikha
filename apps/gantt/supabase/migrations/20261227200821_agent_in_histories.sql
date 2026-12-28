-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A line in the history of a payment, a procurement, a project, time off or a person's card names the agent that made
-- the change, as a task's does (#815). One column of each, null where a person made it.
-- Till now only the words of a line said so: they started «Agent on behalf of <person>:» or «Agent:». Such lines get the
-- agent here, their words left as they were said; no other line is changed.
-- Adding a column with no default rewrites nothing; its check scans the table, and the ACCESS EXCLUSIVE lock of ALTER
-- TABLE holds everybody else off each table until this migration's transaction ends (PostgreSQL 17: ALTER TABLE). The
-- tables hold few rows, so the check is made at once and not left NOT VALID. A check that comes to null passes.
-- The way back is supabase/rollbacks/ under the same name; it stops while a line names an agent its words do not.

alter table payment_log
    add column agent text check (agent <> '');
comment on column payment_log.agent is 'The agent that made the change for by_person; null when that person did.';

alter table cost_log
    add column agent text check (agent <> '');
comment on column cost_log.agent is 'The agent that made the change for by_person; null when that person did.';

alter table project_log
    add column agent text check (agent <> '');
comment on column project_log.agent is 'The agent that made the change for by_person; null when that person did.';

alter table time_off_log
    add column agent text check (agent <> '');
comment on column time_off_log.agent is 'The agent that made the change for by_person; null when that person did.';

alter table person_card_log
    add column agent text check (agent <> '');
comment on column person_card_log.agent is 'The agent that made the change for by_person; null when that person did.';

update payment_log set agent = 'Agent' where summary ~ '^Agent( on behalf of .+)?: ';
update cost_log set agent = 'Agent' where summary ~ '^Agent( on behalf of .+)?: ';
update project_log set agent = 'Agent' where summary ~ '^Agent( on behalf of .+)?: ';
update time_off_log set agent = 'Agent' where summary ~ '^Agent( on behalf of .+)?: ';
update person_card_log set agent = 'Agent' where summary ~ '^Agent( on behalf of .+)?: ';
