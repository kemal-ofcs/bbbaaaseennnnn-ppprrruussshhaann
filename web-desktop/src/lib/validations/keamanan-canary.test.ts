import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COOLDOWN_KEAMANAN_DETIK,
  type EventLogKeamanan,
  formatLogKeamananJson,
  hashPendek8,
  idAntreanKeamananCooldown,
  idAntreanKeamananTunggal,
  isKejadianKeamananMendesak,
  KEJADIAN_KEAMANAN,
  type KejadianKeamanan,
  MAKS_CANARY_AKTIF,
  MAKS_CATATAN_CANARY,
  pesanKeamanan,
  SQL_CEK_CANARY_AKTIF,
  SQL_INSERT_LOG_KEAMANAN,
  SQL_LIST_CANARY,
  SQL_LIST_LOG_KEAMANAN,
  slotCooldown15Menit,
  type TingkatKeamanan,
  validasiCatatanCanary,
  validasiUsernameCanary,
} from "./keamanan-canary";
import vektor from "./keamanan-canary.vektor.json";

function bacaRustCanary() {
  const berkas = ["desktop", "mobile"]
    .map((dir) =>
      join(import.meta.dir, `../../../src-tauri/src/${dir}/keamanan_canary.rs`),
    )
    .find((path) => existsSync(path));
  expect(berkas).toBeDefined();
  return readFileSync(berkas as string, "utf8").replaceAll("\r\n", "\n");
}

describe("aturan murni keamanan-canary", () => {
  test("konstanta & validasi username/catatan cocok vektor kembar", () => {
    expect(MAKS_CANARY_AKTIF).toBe(5);
    expect(MAKS_CATATAN_CANARY).toBe(120);
    expect(COOLDOWN_KEAMANAN_DETIK).toBe(900);
    expect(KEJADIAN_KEAMANAN).toHaveLength(6);

    for (const kasus of vektor.usernameValid) {
      expect(validasiUsernameCanary(kasus.input)).toBe(kasus.expected);
    }
    for (const invalid of vektor.usernameInvalid) {
      expect(() => validasiUsernameCanary(invalid)).toThrow();
    }
    for (const kasus of vektor.catatanValid) {
      expect(validasiCatatanCanary(kasus.input)).toBe(kasus.expected);
    }
    expect(() => validasiCatatanCanary("a".repeat(121))).toThrow();
    expect(validasiCatatanCanary("é".repeat(120))).toBe("é".repeat(120));
  });

  test("hash FNV-1a, slot cooldown 15 menit, dan id antrean cocok vektor kembar", () => {
    for (const kasus of vektor.fnv1a) {
      expect(hashPendek8(kasus.input)).toBe(kasus.expected);
    }
    for (const kasus of vektor.cooldown) {
      expect(slotCooldown15Menit(kasus.epoch)).toBe(kasus.slot);
      expect(
        idAntreanKeamananCooldown(
          kasus.jenis as KejadianKeamanan,
          kasus.kunci,
          kasus.epoch,
        ),
      ).toBe(kasus.id);
    }
    for (const kasus of vektor.tunggal) {
      expect(
        idAntreanKeamananTunggal(
          kasus.jenis as KejadianKeamanan,
          kasus.idKejadian,
        ),
      ).toBe(kasus.expected);
    }
    expect(isKejadianKeamananMendesak("keamanan_canary")).toBe(true);
    expect(isKejadianKeamananMendesak("keamanan_brute_force")).toBe(true);
    expect(isKejadianKeamananMendesak("keamanan_login_superadmin")).toBe(true);
    expect(isKejadianKeamananMendesak("keamanan_db_lisensi")).toBe(true);
    expect(isKejadianKeamananMendesak("keamanan_ubah_akses")).toBe(false);
    expect(isKejadianKeamananMendesak("keamanan_perangkat")).toBe(false);
  });

  test("format log JSON 1 baris dan pesan Telegram bebas rahasia", () => {
    const lj = vektor.logJson;
    const baris = formatLogKeamananJson({
      event: lj.event as EventLogKeamanan,
      ip: lj.ip,
      jalur: lj.jalur,
      username: lj.username,
      ts: lj.ts,
    });
    expect(baris).toBe(lj.expected);
    expect(baris.includes("\n")).toBe(false);

    for (const kasus of vektor.pesan) {
      expect(
        pesanKeamanan({
          jenis: kasus.jenis as KejadianKeamanan,
          tingkat: kasus.tingkat as TingkatKeamanan,
          usernameTarget: kasus.usernameTarget,
          pelaku: kasus.pelaku,
          ipKlien: kasus.ipKlien,
          perangkat: kasus.perangkat,
          jalur: kasus.jalur,
          ringkasan: kasus.ringkasan,
        }),
      ).toBe(kasus.expected);
    }
  });

  test("SQL konstan TS identik dengan keamanan_canary.rs", () => {
    const rust = bacaRustCanary();
    for (const sql of [
      SQL_LIST_CANARY,
      SQL_CEK_CANARY_AKTIF,
      SQL_LIST_LOG_KEAMANAN,
      SQL_INSERT_LOG_KEAMANAN,
    ]) {
      expect(rust).toContain(`"${sql}"`);
    }
  });
});
