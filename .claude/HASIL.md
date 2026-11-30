# HASIL.md — hasil `bun run check`

- Waktu: 2026-11-30 07:35 WIB
- Commit: 54117d3 (+ 150 berkas berubah, belum commit)
- Perintah: `bun run check` (root)
- Exit code: 0
- Status: **LULUS**
- Log penuh: `.claude/check.log`

## Gate yang gagal
| Gate | Status |
| :--- | :--- |
| `audit:schema` (`scripts/schema-audit.ts`) | Lulus |
| `audit:contract` (`.agents/skills/absensi-sppg-rules/scripts/audit-sync-contract.ts`) | Lulus |
| `audit:docs` (`.agents/skills/absensi-sppg-rules/scripts/audit-docs.ts`) | Lulus |
| `audit:kontras` (`scripts/audit-kontras.ts`) | Lulus |
| `audit:command-guard` (`scripts/audit-command-guard.ts`) | Lulus |
| `audit:route-auth` (`scripts/audit-route-auth.ts`) | Lulus |
| `web-desktop` (`lint` + `typecheck` + `bun test` + `cargo test`) | Lulus |
| `mobile` (`lint` + `typecheck` + `bun test` + `cargo test`) | Lulus |

## Galat (maks 10, urutan kemunculan)
Tidak ada.

## Catatan
- `audit:schema`: 109 tabel wajib di kedua jalur, 752 kolom pada 68 tabel snapshot, 102 tabel dipromosikan dan 10 dikecualikan.
- `audit:contract`: 94 route kanonik, 68 tabel snapshot.
- `audit:command-guard`: 636 command terdaftar, 0 melanggar. `audit:route-auth`: 200 handler, 0 melanggar.
- `web-desktop`: `biome check .` 683 berkas, `cargo test` 493 passed (0 failed).
- `mobile`: `biome check .` 500 berkas, `cargo test` 496 passed (0 failed).
- Sebelum check: antislop (6 berkas, lihat `.claude/ANTISLOP.md`), `biome format --write` per workspace (1 berkas web-desktop dirapikan), `bun run sync:mobile`.
