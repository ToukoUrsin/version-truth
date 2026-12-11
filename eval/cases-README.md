# Baseline test set: is issue X's bug present on YugabyteDB release R?

Built 2026-12-11T06:43Z from public sources only. No method code was looked at; no LLM was used.

## Counts
- 281 distinct yugabyte-db issues, 890 (issue, release) pairs: 445 present, 445 absent.
- Pairs per release line (one present + one absent each): 2025.1 54, 2024.2 92, 2.20 46, 2024.1 53, 2025.2 131, 2026.1 69.
- P chosen by reporter-named version: 20 pairs; by date rule: 425.
- 81 distinct releases used.

## Sources
- Release notes: yugabyte/yugabyte-db at commit 0762b425de56083ece083c724431195187059169, docs/content/stable/releases/ybdb-releases/{end-of-life/v2.20.md, end-of-life/v2024.1.md, v2024.2.md, v2025.1.md, v2025.2.md, v2026.1.md}, read via raw.githubusercontent.com. Each `## vX.Y.Z.W - date` heading is a release; every `{{<issue N>}}` under a "Bug fix(es)" heading in that section counts as "N fixed in X.Y.Z.W". Items under Improvements / New features are not used.
- Issues: data/yb-issues.jsonl (30,674 issues).
- `source` in each row = notes file:line of the fix entry in F (the first fixed release of that line); present rows also name the rule that chose P.

## How built
1. Kept issues that (a) are in a Bug fixes list of a 2.20 / 2024.1 / 2024.2 / 2025.1 / 2025.2 / 2026.1 release; (b) have a line starting with SELECT/INSERT/CREATE/UPDATE/DELETE (optionally after a psql prompt like `yugabyte=#`) in title, body or comments; (c) contain none of (case-insensitive substring over title+body+comments): concurrent, two sessions, session 1, multi-node, rf=3, xcluster, kill, restart the tserver, plus my extras rf 3, replication factor 3, replication_factor=3, 3 node, three node, session 2, multiple sessions, second session.
   Funnel: 1943 issues in 2.20+ bug-fix lists -> 534 with SQL -> 394 after text rule -> 281 with at least one usable (P, F) pair.
2. Per issue and per release line where it is listed: F = lowest version in that line listing it (must have a tarball). P = newest tarball release in the same line with version < F, and >= the lowest version in that line the reporter names in title/body (if any, and below F); else released after createdAt - 180 days. Line skipped when no P exists (e.g. fix first listed in the line's .0.0 release). Pairs: (absent, F), (present, P). An issue fixed in several lines gets a pair per line.
3. Optional later-line "absent" rows were not added.
4. Only releases whose tarball https://downloads.yugabyte.com/releases/<ver>/yugabyte-<ver>-b<build>-linux-x86_64.tar.gz answered HEAD 200 (build from the notes' Build line / release-downloads shortcode) are used.
   - HEAD 200 (97): 2.20.1.3, 2.20.10.0, 2.20.11.0, 2.20.11.1, 2.20.12.0, 2.20.2.0, 2.20.2.1, 2.20.2.2, 2.20.2.3, 2.20.2.4, 2.20.3.1, 2.20.4.0, 2.20.4.1, 2.20.5.0, 2.20.6.0, 2.20.7.0, 2.20.7.1, 2.20.7.2, 2.20.8.0, 2.20.8.1, 2.20.9.0, 2024.1.0.0, 2024.1.1.0, 2024.1.2.0, 2024.1.3.0, 2024.1.3.1, 2024.1.4.0, 2024.1.5.0, 2024.1.6.0, 2024.1.6.1, 2024.2.0.0, 2024.2.1.0, 2024.2.10.0, 2024.2.11.0, 2024.2.2.0, 2024.2.2.1, 2024.2.2.2, 2024.2.2.3, 2024.2.2.4, 2024.2.2.5, 2024.2.3.0, 2024.2.3.1, 2024.2.3.2, 2024.2.3.3, 2024.2.4.0, 2024.2.4.1, 2024.2.4.2, 2024.2.5.0, 2024.2.5.1, 2024.2.6.0, 2024.2.6.1, 2024.2.6.2, 2024.2.7.0, 2024.2.7.1, 2024.2.7.2, 2024.2.7.3, 2024.2.8.0, 2024.2.9.0, 2024.2.9.1, 2025.1.0.0, 2025.1.0.1, 2025.1.1.1, 2025.1.1.2, 2025.1.2.0, 2025.1.2.1, 2025.1.2.2, 2025.1.3.0, 2025.1.3.1, 2025.1.3.2, 2025.1.4.0, 2025.2.0.0, 2025.2.0.1, 2025.2.1.0, 2025.2.2.1, 2025.2.2.2, 2025.2.3.0, 2025.2.3.1, 2025.2.3.2, 2025.2.4.0, 2025.2.4.1, 2025.2.5.1, 2025.2.5.2, 2025.2.6.0, 2025.2.7.0, 2025.2.8.0, 2025.2.8.1, 2025.2.9.0, 2025.2.9.1, 2026.1.0.0, 2026.1.0.1, 2026.1.1.0, 2026.1.1.1, 2026.1.1.2, 2026.1.2.0, 2026.1.3.0, 2026.1.3.1, 2026.1.3.2
   - Not available: 2.20.3.0 (nobuild), 2.20.1.2 (404), 2.20.1.1 (404), 2.20.1.0 (404), 2.20.0.2 (404), 2.20.0.1 (404), 2.20.0.0 (404), 2025.2.2.0 (nobuild) (2.20.3.0 and 2025.2.2.0 have no build number in the notes).

## Known label noise
- "present" is inferred, not tested: the bug may have been introduced after P (or only exist on another line/platform/build flags), so some "present" rows are really absent. P is the release right before F, which limits but does not remove this.
- Notes can be wrong or partial: a listed issue may be fixed only in part, a fix may land earlier than the first release that lists it (P would then be absent), or a later regression can reintroduce it.
- Some kept issues are not reproducible from SQL on a single node (DocDB internals, backups, planner cost, memory, timing, randgen crashes needing specific data, macOS-only crashes); the text filter is crude. Labels still follow the notes.
- Reporter-version detection is a regex on <line>.N.N in title/body; versions written differently (e.g. 2.20.1, 2024.1-b123) fall back to the date rule.
