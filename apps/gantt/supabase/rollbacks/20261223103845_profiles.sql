-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223103845_profiles: drops the table of the names and photos people are known by, with its key. It refuses
-- while anybody chose either, since the photo a person put in would be lost; the dump holds it. An account's photo alone
-- is dropped, since the account gives it again. Dropping takes an ACCESS EXCLUSIVE lock
-- on the table.

do $$
begin
    if exists (select from public.profiles where name is not null or picture_choice <> 'account') then
        raise exception 'profiles holds a name or a photo a person chose; keep this migration while any exists';
    end if;
end
$$;

drop table if exists public.profiles;
