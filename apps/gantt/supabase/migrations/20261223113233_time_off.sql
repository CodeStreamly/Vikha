-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Time off is kept in Vikha (#423): a person asks, one who may edit time off decides, and every step stays in its
-- history. Two new tables:
-- - time_off: one row a time off, as it stands now: whose, its days, the hours when it is part of one day, the kind, the
--   note, and where it stands. It is never deleted by hand: one taken back is 'withdrawn'.
-- - time_off_log: one row a step, append only, at its place in the time off's history; a step that changed the days,
--   the hours, the kind or the note keeps those before it.
-- No row is added and nothing kept is read or changed. Each foreign key to workspaces takes a SHARE ROW EXCLUSIVE lock
-- on it, which lets reads through, until this migration's transaction ends; the tables are empty, so there is nothing to
-- check. A time off goes with its workspace, and its history with it (on delete cascade). The unique key on the
-- workspace and the id serves the reads of a workspace, the cascade and the history's foreign key, which names both, so
-- no line is of another workspace's time off. The hours are checked against a whole day only: how long the person's own
-- working day is, is the app's to know. Row level security is on with no policy, which refuses every role but the owner
-- of the tables, the app's role. The way back (rollbacks/) stops while any time off is kept.

create table time_off (
    id           uuid         primary key default gen_random_uuid(),
    workspace_id uuid         not null references workspaces (id) on delete cascade,
    person       text         not null check (person <> ''),
    first_day    date         not null,
    last_day     date         not null,
    hours        numeric(4, 2) check (hours > 0 and hours <= 24),
    kind         text         not null check (kind in ('leave', 'sick', 'unpaid', 'other')),
    note         text         not null,
    state        text         not null check (state in ('asked', 'approved', 'declined', 'withdrawn')),
    reason       text         not null,
    asked_on     date         not null,
    decided_by   text         check (decided_by <> ''),
    created_at   timestamptz  not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, id),
    constraint time_off_days_in_order check (last_day >= first_day),
    constraint time_off_hours_of_one_day check (hours is null or first_day = last_day),
    constraint time_off_reason_of_a_decline check ((state = 'declined') = (reason <> '')),
    constraint time_off_decided_by_somebody check (
        case state when 'asked' then decided_by is null when 'withdrawn' then true else decided_by is not null end
    )
);
comment on table time_off is 'One time off of a person as it stands now: asked for, approved, declined or taken back.';
comment on column time_off.person is 'The person''s id on the chart.';
comment on column time_off.hours is 'The hours away when it is part of one day; null for whole days.';
comment on column time_off.reason is 'Why it was declined; empty for any other.';
comment on column time_off.asked_on is 'The day it was asked for or entered, in the team''s time zone.';
comment on column time_off.decided_by is 'Who decided on it last, by their id on the chart; null while nobody did.';

create table time_off_log (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    time_off_id  uuid        not null,
    position     integer     not null check (position >= 0),
    at           timestamp   not null,
    by_person    text        not null check (by_person <> ''),
    action       text        not null check (
        action in (
            'timeOff.ask', 'timeOff.add', 'timeOff.approve', 'timeOff.decline', 'timeOff.edit', 'timeOff.withdraw'
        )
    ),
    summary      text        not null check (summary <> ''),
    comment      text        not null,
    terms_before jsonb       check (jsonb_typeof(terms_before) = 'object'),
    created_at   timestamptz not null default now(),
    unique (workspace_id, time_off_id, position),
    foreign key (workspace_id, time_off_id) references time_off (workspace_id, id) on delete cascade,
    constraint time_off_log_terms_of_an_edit check ((action = 'timeOff.edit') = (terms_before is not null))
);
comment on table time_off_log is 'One step of a time off: asked for, entered, decided on, changed or taken back, by whom and when.';
comment on column time_off_log.position is 'The line''s place in the time off''s history, from 0.';
comment on column time_off_log.at is 'When, in the team''s time zone, to the minute.';
comment on column time_off_log.terms_before is
    'The days, the hours, the kind and the note before a change of them, as JSON; null on any other line.';

alter table time_off enable row level security;
alter table time_off_log enable row level security;
