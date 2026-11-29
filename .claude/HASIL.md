# HASIL.md — hasil `bun run check`

- Waktu: 2026-11-29 11:29 WIB
- Commit: 1fd75e0 (+ 4 berkas berubah, belum commit)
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
| `web-desktop` (`lint` + `typecheck` + `bun test` + `cargo test`) | Lulus |
| `mobile` (`lint` + `typecheck` + `bun test` + `cargo test`) | Lulus |

## Galat (maks 10, urutan kemunculan)
Tidak ada.

## Catatan
- `audit:contract`: 94 route kanonik, 68 tabel snapshot, `web-desktop` 310 command, `mobile` 316 command.
- `audit:kontras`: 1379 potongan className bertinta terang, 0 di atas latar berwarna.
- `web-desktop`: `biome check .` 671 berkas, `cargo test` 480 passed (0 failed).
- `mobile`: `biome check .` 491 berkas, `cargo test` 484 passed (0 failed).
