-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20270101183429_links_between_tasks: brings task_links up to the links as they are now, then drops kept_links
-- and the columns of task_log that tell of a link. It refuses while there is something the version before has no words
-- for, which would be lost or not read there: a line of a history about a link, a link there of any kind but
-- startAfterEnd, and one where a tracker's task holds the other.
--
-- What task_links gets: a row for each link made since, the task that waits named by its key now, after the rows its
-- holder has; and a row goes when its link was taken away since. A row kept_links was filled from, or settled with, stays
-- as it was. Lost: who made or took away a link and when, where no line of a history says it, and the links taken away,
-- which the version before keeps nowhere.
--
-- Dropping takes an ACCESS EXCLUSIVE lock on kept_links, and on workspaces and tasks, whose foreign keys go with it, and
-- on task_log (PostgreSQL 17: DROP TABLE, ALTER TABLE), all until the transaction ends.

do $$
begin
    if exists (select from public.task_log where field = 'link') then
        raise exception 'task_log tells of links made or taken away; keep this migration while it does';
    end if;
    if exists (
        select from public.kept_links
        where removed_at is null and (kind <> 'startAfterEnd' or to_task_id is null)
    ) then
        raise exception 'kept_links holds a link task_links cannot say; keep this migration while it does';
    end if;
end
$$;

-- A row of task_links goes when a link of its two tasks was taken away and the link it says is not there.
with said as (
    select former.id, former.workspace_id, waits.task_id as from_task_id,
        case when waits.task_id is null then former.blocks_key end as from_key, former.task_id as to_task_id
    from public.task_links as former
    left join public.task_keys as waits
        on waits.workspace_id = former.workspace_id and waits.task_key = former.blocks_key
)
delete from public.task_links
using said
where task_links.id = said.id
    and exists (
        select from public.kept_links as gone
        where gone.workspace_id = said.workspace_id and gone.kind = 'startAfterEnd' and gone.removed_at is not null
            and (
                (gone.to_task_id = said.to_task_id
                    and (gone.from_task_id = said.from_task_id or gone.from_key = said.from_key))
                or (gone.to_task_id = said.from_task_id and gone.from_task_id = said.to_task_id)
            )
    )
    and not exists (
        select from public.kept_links as link
        where link.workspace_id = said.workspace_id and link.removed_at is null
            and link.to_task_id = said.to_task_id
            and (link.from_task_id = said.from_task_id or link.from_key = said.from_key)
    );

insert into public.task_links (workspace_id, task_id, blocks_key, position)
select link.workspace_id, link.to_task_id, coalesce(present.task_key, link.from_key),
    (
        select coalesce(max(theirs.position) + 1, 0) from public.task_links as theirs
        where theirs.workspace_id = link.workspace_id and theirs.task_id = link.to_task_id
    ) + row_number() over (partition by link.workspace_id, link.to_task_id order by link.place) - 1
from public.kept_links as link
left join public.task_keys as present
    on present.workspace_id = link.workspace_id and present.task_id = link.from_task_id and present.is_present
where link.removed_at is null
    and not exists (
        select from public.task_links as former
        left join public.task_keys as waits
            on waits.workspace_id = former.workspace_id and waits.task_key = former.blocks_key
        where former.workspace_id = link.workspace_id and former.task_id = link.to_task_id
            and (waits.task_id = link.from_task_id or (waits.task_id is null and former.blocks_key = link.from_key))
    );

drop table if exists public.kept_links;
comment on table public.task_links is 'One task that waits for a task kept in Vikha.';

alter table public.task_log
    drop constraint if exists task_log_link_told,
    drop column if exists link_id,
    drop column if exists link_kind,
    drop column if exists link_name,
    drop column if exists link_side,
    drop column if exists stood;
