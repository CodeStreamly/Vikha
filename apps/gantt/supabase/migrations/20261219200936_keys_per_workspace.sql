-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Each workspace keys its own rows (#244, stage 2b-i): the one-row tables (settings, finance, agent_key) and the text
-- ids (payments PL-1, procurements CO-001) get a key on (workspace_id, id) beside their key on the id alone, and every
-- write the server makes names it from now on. The key on the id alone, and the keys of the rows a payment or a
-- procurement owns, move to the workspace in the stage that makes workspace_id required: there each is put back under
-- its own name on (workspace_id, ...). Nothing is removed or rewritten here.
-- Each key is a unique constraint with nulls not distinct, so a copy that holds no workspace yet (its rows name none
-- until then) still keeps one row per id. Every migration runs in the app's one transaction, so the index is built in
-- it, not concurrently: a brief ACCESS EXCLUSIVE lock per table, on tables of a few thousand rows at most. The way back
-- takes these constraints away (`rollbacks/`).

alter table settings add constraint settings_workspace_id_id_key unique nulls not distinct (workspace_id, id);
alter table finance add constraint finance_workspace_id_id_key unique nulls not distinct (workspace_id, id);
alter table agent_key add constraint agent_key_workspace_id_id_key unique nulls not distinct (workspace_id, id);
alter table payments add constraint payments_workspace_id_id_key unique nulls not distinct (workspace_id, id);
alter table costs add constraint costs_workspace_id_id_key unique nulls not distinct (workspace_id, id);
