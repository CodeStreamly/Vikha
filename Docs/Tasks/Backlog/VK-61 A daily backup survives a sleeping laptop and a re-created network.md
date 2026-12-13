---
id: VK-61
created: 2026-12-13
needs: []
milestone: Foundation
design: none
---

# A daily backup survives a sleeping laptop and a re-created network

**Why.** Read on 13 Dec 2026: no daily dump was written on either install after 11 Dec.

- The development `backup` container stopped on 11 Dec 19:31 UTC with «failed to set up container networking:
  network ... not found» (exit 128). It joins the local Supabase's network, which `supabase start` re-creates; the
  restart policy does not bring a container back from that.
- The team copy's `backup` service slept `sleep 86400` between dumps. Docker's VM on a Mac does not count the time
  the laptop sleeps, so a day-long sleep may never end on a laptop that sleeps every night.

**What.**

1. The backup loop reads the calendar date every 10 minutes and dumps once per new day (both compose files, held
   equal by `scripts/checks/tests/test_backup_service.py`; the test with a stub clock is
   `test_a_new_calendar_day_brings_its_dump_however_long_the_wait_slept`). Done in the working tree on 13 Dec.
2. The team copy gets the fix only from a release (`deploy/compose.yaml` ships with the image's release).
3. The development backup comes back by itself after `supabase start` re-creates the network: check in Docker's
   docs how a container that joins an external network is restarted, then make it so (or say in `workflow.md` →
   Running it to run `docker compose up -d` after `supabase start`).
4. A stale backup is seen: a check (in `scripts/backups.sh` or the page's settings) says when the newest dump is
   older than two days.

**Done when.**

- After a night with the laptop asleep, both installs have that day's dump.
- After `supabase stop` and `supabase start`, the development backup runs again without a hand.
- The gate is green.
