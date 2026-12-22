-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Each workspace keeps an address of its own (#385): workspaces.address, its own part only (`acme` of
-- https://acme.vikha.local), one label of a host name, unique in the copy and never null.
-- A workspace already kept gets one made from its name, the oldest first, as the server makes it
-- (server/src/domain/workspaceAddress.ts): Cyrillic letters as Latin ones, accents taken off, everything else a dash.
-- * A name with no Latin letter to give starts with `workspace` (`workspace`, `workspace-2026`).
-- * An address another workspace got before it, or one kept for Vikha itself, is followed by the first free number:
--   `acme-2`. The number goes after at most 57 characters, so it always fits in the 63.
-- The names, settings and tokens stay as they are; no row is deleted. lower() is asked under pg_c_utf8 (PostgreSQL 17),
-- so the result is the same whatever the database's own locale. Letters outside ASCII are written by their code points.
-- The rows go one by one since each address depends on the ones before it; a copy holds a handful. Every migration runs
-- in the app's one transaction: the table is held under an ACCESS EXCLUSIVE lock from the first statement to the
-- commit, so no workspace is made in between, and a failure leaves nothing behind.
-- The way back (rollbacks/) takes the column away; running this again makes the addresses from the names once more.

alter table workspaces add column address text;

do $$
declare
    latin constant jsonb := '{
        "\u0430": "a", "\u0431": "b", "\u0432": "v", "\u0433": "g", "\u0434": "d", "\u0435": "e", "\u0436": "zh",
        "\u0437": "z", "\u0438": "i", "\u0439": "y", "\u043a": "k", "\u043b": "l", "\u043c": "m", "\u043d": "n",
        "\u043e": "o", "\u043f": "p", "\u0440": "r", "\u0441": "s", "\u0442": "t", "\u0443": "u", "\u0444": "f",
        "\u0445": "kh", "\u0446": "ts", "\u0447": "ch", "\u0448": "sh", "\u0449": "shch", "\u044a": "", "\u044b": "y",
        "\u044c": "", "\u044d": "e", "\u044e": "yu", "\u044f": "ya", "\u0451": "e", "\u0454": "ye", "\u0456": "i",
        "\u0457": "yi", "\u0491": "g", "\u00df": "ss", "\u0142": "l", "\u00f8": "o", "\u0111": "d", "\u00e6": "ae",
        "\u0153": "oe", "\u0131": "i", "\u2019": "", "\u0027": ""
    }';
    -- a name with a letter only Ukrainian has reads these two its own way
    ukrainian constant jsonb := latin || '{"\u0433": "h", "\u0438": "y"}';
    reserved constant text[] := array[
        'www', 'app', 'api', 'mcp', 'admin', 'root', 'vikha', 'codestreamly', 'local', 'localhost', 'internal',
        'auth', 'oauth', 'sso', 'login', 'signin', 'sign-in', 'signup', 'sign-up', 'account', 'accounts', 'id',
        'mail', 'email', 'smtp', 'imap', 'pop', 'mx', 'ftp', 'ssh', 'vpn', 'dns', 'ns', 'ns1', 'ns2',
        'autoconfig', 'autodiscover', 'wpad', 'isatap', 'postmaster', 'hostmaster', 'webmaster', 'abuse', 'security',
        'static', 'assets', 'cdn', 'docs', 'help', 'support', 'status', 'health', 'blog',
        'billing', 'pay', 'dashboard', 'updates', 'updater', 'dev', 'test', 'stage', 'staging', 'beta'
    ];
    held      record;
    low       text;
    letters   jsonb;
    made      text;
    stem      text;
    candidate text;
    number    integer;
begin
    for held in select id, name from public.workspaces order by created_at, id loop
        low := normalize(lower(held.name collate pg_c_utf8), nfc);
        letters := case when low ~ '[\u0454\u0456\u0457\u0491]' then ukrainian else latin end;
        select coalesce(string_agg(coalesce(letters ->> letter, letter), '' order by place), '') into made
            from unnest(string_to_array(low, null)) with ordinality as each_letter (letter, place);
        made := regexp_replace(normalize(made, nfd), '[\u0300-\u036f]', '', 'g');
        made := trim(both '-' from left(regexp_replace(made, '[^a-z0-9]+', '-', 'g'), 63));
        if made !~ '[a-z]' then
            made := trim(both '-' from left('workspace-' || made, 57));
        end if;
        stem := trim(both '-' from left(made, 57));
        if stem !~ '[a-z]' then
            stem := trim(both '-' from left('workspace-' || made, 57));
        end if;
        candidate := made;
        number := 1;
        while candidate = any (reserved) or exists (select 1 from public.workspaces where address = candidate) loop
            number := number + 1;
            candidate := stem || '-' || number;
        end loop;
        update public.workspaces set address = candidate where id = held.id;
    end loop;
end
$$;

alter table workspaces alter column address set not null;
alter table workspaces add constraint workspaces_address_key unique (address);
alter table workspaces add constraint workspaces_address_check
    check (address ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' and address ~ '[a-z]');

comment on column workspaces.address is
    'The workspace''s own part of its address, one label of a host name: acme of https://acme.vikha.local.';
