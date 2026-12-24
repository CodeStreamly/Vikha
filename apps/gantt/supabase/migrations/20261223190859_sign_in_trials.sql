-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- The owner sets up the copy's own sign-in client in Settings (#237): a client is kept on trial, where it signs nobody
-- in, until a sign-in with it passes; only then is it the one in use, the row of copy_sign_in.
-- * sign_in_trials: the client on trial, one row, the copy's and not a workspace's (no workspace_id, as copy_sign_in).
--   Its secret only sealed with the copy's key. attempt is this save's own id, another one at every save, so an answer
--   that comes late for a client replaced since changes nothing. failure says how its last trial failed, reason why in
--   English; both say nothing until one did.
-- * copy_sign_in: who passed the trial of the client in use and when, all three or none; and when it was set, which is
--   the moment of its save, before the trial. A client kept already was set when its row last changed.
-- No row is added or lost. Adding the columns takes an ACCESS EXCLUSIVE lock on copy_sign_in, which holds one row,
-- until this migration's transaction ends; now() is stable, so its one value fills set_at and no row is rewritten.
-- Creating a table locks only the table made. Row level security is on with no policy, which refuses every role but
-- the owner of the table, the app's role. The way back (rollbacks/) stops while a client is on trial or a trial passed.

create table sign_in_trials (
    id            smallint    primary key check (id = 1),
    attempt       uuid        not null default gen_random_uuid(),
    client_id     text        not null check (client_id <> ''),
    sealed_secret text        not null check (sealed_secret ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),
    audience      text        not null check (audience in ('company', 'anyone')),
    set_by        text        not null check (length(set_by) between 1 and 320),
    set_at        timestamptz not null default now(),
    failure       text        check (
        failure in ('cancelled', 'wrongSecret', 'otherCompany', 'unaccepted', 'otherAccount', 'failed')
    ),
    reason        text        not null default '',
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now(),
    constraint sign_in_trials_reason_of_failure check (failure is not null or reason = '')
);

comment on table sign_in_trials is
    'The copy''s sign-in client on trial: one row, its secret sealed, who set it and when, how its last trial failed. It signs nobody in.';

alter table sign_in_trials enable row level security;

alter table copy_sign_in
    add column set_at       timestamptz not null default now(),
    add column tested_name  text        check (tested_name <> ''),
    add column tested_email text        check (tested_email <> ''),
    add column tested_at    timestamptz,
    add constraint copy_sign_in_tested_whole check (num_nulls(tested_name, tested_email, tested_at) in (0, 3));

update copy_sign_in set set_at = updated_at;

comment on column copy_sign_in.set_at is 'When the client was saved, before its trial.';
comment on column copy_sign_in.tested_name is 'Who passed the client''s trial, as their account names them; null when nobody did.';
