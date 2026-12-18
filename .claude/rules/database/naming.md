---
paths:
  - 'apps/*/supabase/migrations/**'
  - 'apps/*/server/src/infrastructure/database/**'
  - 'apps/*/server/test/integration/database.test.ts'
---

# Database names are snake_case with no reserved words

- `snake_case`, lowercase SQL keywords in new files, no reserved words.
- Tables are plural (`payments`, `receipts`); columns are singular; a foreign key is the singular table plus `_id`.
- Every new table has `COMMENT ON TABLE` saying what one row is.
