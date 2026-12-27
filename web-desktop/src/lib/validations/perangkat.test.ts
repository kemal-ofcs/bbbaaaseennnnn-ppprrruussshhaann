import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ALASAN_TOLAK_BAWAAN,
  alasanCabutSchema,
  PESAN_ALASAN_CABUT,
  SQL_CABUT_PERANGKAT,
  SQL_DAFTAR_PERANGKAT,
  SQL_PULIHKAN_PERANGKAT,
  SQL_SETUJUI_PERANGKAT,
  SQL_TOLAK_PERANGKAT,
} from "./perangkat";

// Vektor kembar `alasan_cabut_3_sampai_200_karakter` di `perangkat.rs`.
describe("alasan cabut", () => {
  test("3–200 karakter setelah trim", () => {
    for (const salah of ["", "  ", "ab", " ab ", "x".repeat(201)]) {
      expect(alasanCabutSchema.safeParse(salah).success).toBe(false);
    }
    expect(alasanCabutSchema.parse("  HP hilang  ")).toBe("HP hilang");
    expect(alasanCabutSchema.safeParse("é".repeat(200)).success).toBe(true);
  });
});

// Salinan Mobile tidak membawa berkas Rust desktop; di sana dilewati.
let rust = "";
try {
  rust = readFileSync(
    join(import.meta.dir, "../../../src-tauri/src/desktop/perangkat.rs"),
    "utf8",
  );
} catch {
  rust = "";
}

describe("kembaran Rust", () => {
  test.skipIf(!rust)("SQL dan pesan dieja sama persis", () => {
    for (const teks of [
      SQL_DAFTAR_PERANGKAT,
      SQL_SETUJUI_PERANGKAT,
      SQL_TOLAK_PERANGKAT,
      SQL_CABUT_PERANGKAT,
      SQL_PULIHKAN_PERANGKAT,
      PESAN_ALASAN_CABUT,
      ALASAN_TOLAK_BAWAAN,
    ]) {
      expect(rust).toContain(`"${teks}"`);
    }
  });
});
