-- SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
-- SPDX-License-Identifier: AGPL-3.0-only
-- Undoes 20261217122948_pgboss_schema: drops pg-boss's functions, tables and type, the newest first. Destructive for
-- the queues only: waiting and finished background jobs go, none of the workspace's data. Dropping `job` drops its
-- partitions with it (job_common and each queue's own, made by create_queue at run time), and dropping `queue_stats`
-- drops its daily partitions. Run with the app stopped: each drop takes an ACCESS EXCLUSIVE lock.

drop function if exists public.delete_queue(text);
drop function if exists public.create_queue(text, jsonb);
drop table if exists public.instance;
drop table if exists public.job_dependency;
drop table if exists public.queue_stats;
drop table if exists public.warning;
drop table if exists public.job;
drop function if exists public.job_table_run_async(text, integer, text, text, text);
drop function if exists public.job_table_run(text, text, text);
drop function if exists public.job_table_format(text, text);
drop table if exists public.bam;
drop table if exists public.subscription;
drop table if exists public.schedule;
drop table if exists public.queue;
drop table if exists public.version;
drop function if exists public.job_now();
drop type if exists public.job_state;
