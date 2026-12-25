-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261224103621_night_switch: puts the switch of the copy's night updates back into the settings of the copy's
-- first workspace, where the version before reads it, and drops night_switches.
-- Settings that already say the same are left as they are; settings that say otherwise get autoUpdate set, the rest of
-- the document kept and its version raised by one, so a page open over the older one is told they changed. A first
-- workspace nobody saved settings in gets a row only for a switch turned off, since none there means on.
-- Lost: who turned the switch and when, which settings do not say. It stops while the switch is off and the copy has no
-- first workspace to say so in: the version before would update such a copy at night.

do $$
begin
    if exists (select 1 from public.night_switches where not is_on)
        and not exists (select 1 from public.copy_marks where first_workspace_id is not null)
    then
        raise exception 'night_switches keeps the night updates off, and the copy has no first workspace whose settings could say so';
    end if;
end $$;

with kept as (
    select
        first_workspace_id as workspace_id,
        coalesce((select is_on from public.night_switches), true) as is_on
    from public.copy_marks
    where first_workspace_id is not null
)

insert into public.settings as held (id, workspace_id, value)
select 1, kept.workspace_id, jsonb_build_object('autoUpdate', kept.is_on)
from kept
where not kept.is_on
    or exists (select 1 from public.settings where settings.workspace_id = kept.workspace_id)
on conflict (workspace_id, id) do update
set value = held.value || excluded.value, version = held.version + 1, updated_at = now()
where (held.value -> 'autoUpdate' is not distinct from 'false'::jsonb)
    <> (excluded.value -> 'autoUpdate' is not distinct from 'false'::jsonb);

drop table public.night_switches;
