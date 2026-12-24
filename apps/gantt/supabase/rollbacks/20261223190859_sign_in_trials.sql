-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261223190859_sign_in_trials: drops the client on trial, and of the client in use when it was set and who
-- passed its trial; the client itself stays and signs people in. It stops while a client is on trial (its secret is
-- shown nowhere, so it could not be entered again) or a trial passed (who passed it is written nowhere else), naming
-- which. Dropping the columns takes an ACCESS EXCLUSIVE lock on copy_sign_in and rewrites no row; the check over them
-- goes first.

do $$
begin
    if exists (select 1 from public.sign_in_trials) then
        raise exception 'sign_in_trials keeps a sign-in client on trial; its secret would be lost';
    end if;
    if exists (select 1 from public.copy_sign_in where tested_at is not null) then
        raise exception 'copy_sign_in keeps who passed the trial of the client in use; it would be lost';
    end if;
end
$$;

drop table public.sign_in_trials;

alter table public.copy_sign_in
    drop constraint copy_sign_in_tested_whole,
    drop column tested_at,
    drop column tested_email,
    drop column tested_name,
    drop column set_at;
