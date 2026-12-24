-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- A person's card is kept in Vikha (#12): how they are reached and what they do, the agreement they work under, every
-- change of either, and the notes a colleague keeps on them for themself. Three new tables:
-- - person_cards: one row a person, as their card stands now. A person nobody said anything of has none.
-- - person_card_log: one row a change, append only, at its place in the card's history, with what the changed fields
--   were before: who may read a line depends on whether it touched the agreement.
-- - person_notes: one row a note, by its author's address and whom it is on; an emptied note is deleted by its author.
-- No row is added and nothing kept is read or changed. Each foreign key to workspaces takes a SHARE ROW EXCLUSIVE lock
-- on it, which lets reads through, until this migration's transaction ends; the tables are empty, so there is nothing
-- to check. A card and a note go with their workspace, and a card's history with the card (on delete cascade). The
-- unique keys serve the reads of a workspace and the cascades. Row level security is on with no policy, which refuses
-- every role but the owner of the tables, the app's role; who is sent the agreement or a note is the app's to judge.
-- The way back (rollbacks/) stops while any card or note is kept.

create table person_cards (
    id            uuid        primary key default gen_random_uuid(),
    workspace_id  uuid        not null references workspaces (id) on delete cascade,
    person        text        not null check (person <> ''),
    role          text        not null,
    email         text        not null,
    chat          text        not null,
    time_zone     text        not null,
    contract      text        not null check (contract in ('none', 'contractor', 'employee', 'other')),
    contract_from date,
    contract_to   date,
    terms         text        not null,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz,
    unique (workspace_id, person),
    constraint person_cards_days_in_order check (contract_to >= contract_from),
    constraint person_cards_days_of_an_agreement check (
        contract <> 'none' or (contract_from is null and contract_to is null)
    )
);
comment on table person_cards is 'The card of one person as it stands now: how they are reached and what they agreed to.';
comment on column person_cards.person is 'The person''s id on the chart.';
comment on column person_cards.role is 'What they do, in words; empty while nobody said.';
comment on column person_cards.chat is 'How they are reached in a messenger; empty while nobody said.';
comment on column person_cards.time_zone is 'The IANA name of their time zone; empty while nobody said.';
comment on column person_cards.contract is
    'The kind of their agreement; it, its days and its terms are only for who sees money and for the person.';

create table person_card_log (
    id            uuid        primary key default gen_random_uuid(),
    workspace_id  uuid        not null references workspaces (id) on delete cascade,
    person        text        not null,
    position      integer     not null check (position >= 0),
    at            timestamp   not null,
    by_person     text        not null check (by_person <> ''),
    action        text        not null check (action = 'person.edit'),
    summary       text        not null check (summary <> ''),
    comment       text        not null,
    fields_before jsonb       not null check (jsonb_typeof(fields_before) = 'object'),
    created_at    timestamptz not null default now(),
    unique (workspace_id, person, position),
    foreign key (workspace_id, person) references person_cards (workspace_id, person) on delete cascade
);
comment on table person_card_log is 'One change of a person''s card, by whom, when and why.';
comment on column person_card_log.position is 'The line''s place in the card''s history, from 0.';
comment on column person_card_log.at is 'When, in the team''s time zone, to the minute.';
comment on column person_card_log.fields_before is 'Each field the change gave a new value, as it was before, as JSON.';

create table person_notes (
    id           uuid        primary key default gen_random_uuid(),
    workspace_id uuid        not null references workspaces (id) on delete cascade,
    author       text        not null check (author <> '' and author = lower(author)),
    person       text        not null check (person <> ''),
    note         text        not null check (note <> ''),
    written_at   timestamp   not null,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz,
    unique (workspace_id, author, person)
);
comment on table person_notes is 'One note a member keeps on a person for themself alone.';
comment on column person_notes.author is 'The address its author signs in with, in lower case.';
comment on column person_notes.person is 'Whom it is on, by their id on the chart.';
comment on column person_notes.written_at is 'When it was last written, in the team''s time zone, to the minute.';

alter table person_cards enable row level security;
alter table person_card_log enable row level security;
alter table person_notes enable row level security;
