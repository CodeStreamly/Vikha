-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- What the team's calendar holds is taken into the time off kept in Vikha (#427), each event once for each person it is
-- of. Two new tables and one new column:
-- - calendars: one row a calendar the workspace's time off was read from, so its first reading is told from the later
--   ones: what was in it before is approved, what comes later waits for a decision.
-- - calendar_events: one row an event taken in for a person, and the time off it became.
-- - time_off.source: where time off came from when nobody entered it in Vikha. The rows kept before get null: people
--   entered them. The check of who decided is made again under its name, wider: time off that was in the calendar before
--   it was first read is approved with nobody who approved it.
-- No row is added and nothing kept is changed. Adding the column and its checks takes an ACCESS EXCLUSIVE lock on
-- time_off until this migration's transaction ends; the column has no default, so no row is rewritten, and the checks
-- read each row once. Each foreign key to workspaces and to time_off takes a SHARE ROW EXCLUSIVE lock on it, which lets
-- reads through; the new tables are empty, so there is nothing to check. An event taken in goes with its calendar, its
-- time off or its workspace (on delete cascade), and both of its keys name the workspace, so none is of another
-- workspace's. Row level security is on with no policy, which refuses every role but the owner of the tables, the app's
-- role. The way back (rollbacks/) stops while any calendar was read.

alter table time_off
    add column source text constraint time_off_source_known check (source in ('calendar')),
    drop constraint time_off_decided_by_somebody,
    add constraint time_off_decided_by_somebody check (
        case state
            when 'asked' then decided_by is null
            when 'withdrawn' then true
            when 'approved' then decided_by is not null or source is not null
            else decided_by is not null
        end
    );
comment on column time_off.source is
    'Where it came from when nobody entered it in Vikha: the team''s calendar; null for any other.';
comment on column time_off.decided_by is
    'Who decided on it last, by their id on the chart; null while nobody did, and for what was in the calendar first.';

create table calendars (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    calendar_key text        not null check (calendar_key <> ''),
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, calendar_key),
    unique (workspace_id, id)
);
comment on table calendars is 'One calendar the workspace''s time off was read from.';
comment on column calendars.calendar_key is
    'What tells it apart from the workspace''s other calendars: its id, or the digest of a secret address.';
comment on column calendars.updated_at is 'When something was last taken in from it after the first reading.';

create table calendar_events (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    calendar_id  uuid        not null,
    event        text        not null check (event <> ''),
    person       text        not null check (person <> ''),
    time_off_id  uuid        not null,
    created_at   timestamptz not null default now(),
    unique (workspace_id, calendar_id, event, person),
    foreign key (workspace_id, calendar_id) references calendars (workspace_id, id) on delete cascade,
    foreign key (workspace_id, time_off_id) references time_off (workspace_id, id) on delete cascade
);
comment on table calendar_events is 'One event of a calendar taken in for a person, and the time off it became.';
comment on column calendar_events.event is 'The event''s id in its calendar.';
comment on column calendar_events.person is 'The person''s id on the chart.';
create index calendar_events_time_off_id on calendar_events (workspace_id, time_off_id);

alter table calendars enable row level security;
alter table calendar_events enable row level security;
