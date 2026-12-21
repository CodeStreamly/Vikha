-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261220210335_update_channel: drops the copy's update channel and narrows night_updates' version check
-- back to a release's version. It stops while a person's choice of channel is kept (it would be lost, and the copy
-- would follow Stable without anyone choosing it) or while the last night update brought an edge build (the narrow
-- check could not hold it), naming which. Nothing is lost otherwise.

do $$
begin
    if exists (select 1 from public.update_channels) then
        raise exception 'update_channels keeps a person''s choice of channel; it would be lost';
    end if;
    if exists (select 1 from public.night_updates where version !~ '^[0-9]+\.[0-9]+\.[0-9]+$') then
        raise exception 'night_updates records a night update of an edge build; the narrow check could not hold it';
    end if;
end $$;

alter table public.night_updates
    drop constraint night_updates_version_check,
    add constraint night_updates_version_check check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$');

drop table public.update_channels;
