-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261222090013_copy_sign_in: drops the copy's own sign-in client, the accounts and their sessions. It stops
-- while a client is kept (its secret is shown nowhere, so it could not be entered again) or an account is (its address
-- would be free for another account), naming which. A session has no row without its account, so none is lost unseen.
-- The sessions go first: they reference the accounts.

do $$
begin
    if exists (select 1 from public.copy_sign_in) then
        raise exception 'copy_sign_in keeps the copy''s own sign-in client; its secret would be lost';
    end if;
    if exists (select 1 from public.sign_in_accounts) then
        raise exception 'sign_in_accounts keeps whose each address is; another account could come with it';
    end if;
end
$$;

drop table public.sign_in_sessions;
drop table public.sign_in_accounts;
drop table public.copy_sign_in;
