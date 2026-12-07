# Backup and restore test (PR-5)

**Automated test:** `tests/unit/backup.test.ts` (part of `npm test`, runs in CI on every push).

Steps it performs, the same an operator would:
1. Start from a fresh database, import the sample legacy files.
2. A supplier submits a price (`Nickel surcharge up 9%` for item 100009).
3. `npm run backup -- --out bk.sqlite` (online SQLite backup, safe while the app runs).
4. Disaster: the database file and its WAL files are deleted.
5. `npm run restore -- --from bk.sqlite`.
6. Check: the submission is there with the same reason.

Result on 7 December 2026: **passed** (submission present after restore). The restore also applies any newer
migrations, so a backup taken before an upgrade can be restored after it.

Manual run for the demo:
```bash
npm run backup -- --out /tmp/before.sqlite
# stop the app, then:
npm run restore -- --from /tmp/before.sqlite
npm start
```
