import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  formatJamSlip,
  formatRupiahSlip,
  idAntreanOtomatis,
  klasifikasiGalatEmail,
  renderSlipEmail,
  SLIP_EMAIL_AMBIL_MENUNGGU_SQL,
  SLIP_EMAIL_AUDIT_MANUAL_SQL,
  SLIP_EMAIL_BACA_SETTING_SQL,
  SLIP_EMAIL_BAHAN_SLIP_SQL,
  SLIP_EMAIL_BATAL_SQL,
  SLIP_EMAIL_CEK_MENUNGGU_ITEM_SQL,
  SLIP_EMAIL_DETEKSI_PAID_SQL,
  SLIP_EMAIL_INSERT_ANTREAN_SQL,
  SLIP_EMAIL_INSTANSI_BAWAAN,
  SLIP_EMAIL_ITEM_RUN_SQL,
  SLIP_EMAIL_KLAIM_SQL,
  SLIP_EMAIL_KOP_SQL,
  SLIP_EMAIL_LEPAS_TUNDA_GLOBAL_SQL,
  SLIP_EMAIL_MAIL_CONFIG_RINGKAS_SQL,
  SLIP_EMAIL_PEMBUKA_BAWAAN,
  SLIP_EMAIL_PENUTUP_BAWAAN,
  SLIP_EMAIL_RIWAYAT_RUN_SQL,
  SLIP_EMAIL_RUN_STATUS_SQL,
  SLIP_EMAIL_SET_AKTIF_SEJAK_SQL,
  SLIP_EMAIL_SUBJEK_BAWAAN,
  SLIP_EMAIL_TANDAI_GAGAL_SQL,
  SLIP_EMAIL_TANDAI_TERKIRIM_SQL,
  SLIP_EMAIL_TANDAI_TUNDA_GLOBAL_SQL,
  SLIP_EMAIL_UPSERT_SETTING_SQL,
  statusSetelahGagalSlip,
  validasiPengaturanSlipEmail,
} from "./payroll-slip-email";
import vektor from "./slip-email.vektor.json";

const SQL_KEMBAR: Record<string, string> = {
  SLIP_EMAIL_BACA_SETTING_SQL,
  SLIP_EMAIL_UPSERT_SETTING_SQL,
  SLIP_EMAIL_SET_AKTIF_SEJAK_SQL,
  SLIP_EMAIL_DETEKSI_PAID_SQL,
  SLIP_EMAIL_INSERT_ANTREAN_SQL,
  SLIP_EMAIL_AMBIL_MENUNGGU_SQL,
  SLIP_EMAIL_KLAIM_SQL,
  SLIP_EMAIL_LEPAS_TUNDA_GLOBAL_SQL,
  SLIP_EMAIL_TANDAI_TERKIRIM_SQL,
  SLIP_EMAIL_TANDAI_GAGAL_SQL,
  SLIP_EMAIL_TANDAI_TUNDA_GLOBAL_SQL,
  SLIP_EMAIL_BATAL_SQL,
  SLIP_EMAIL_BAHAN_SLIP_SQL,
  SLIP_EMAIL_KOP_SQL,
  SLIP_EMAIL_RIWAYAT_RUN_SQL,
  SLIP_EMAIL_ITEM_RUN_SQL,
  SLIP_EMAIL_RUN_STATUS_SQL,
  SLIP_EMAIL_MAIL_CONFIG_RINGKAS_SQL,
  SLIP_EMAIL_CEK_MENUNGGU_ITEM_SQL,
  SLIP_EMAIL_AUDIT_MANUAL_SQL,
};

function normalisasiSpasi(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function bacaKonstantaRust(source: string, nama: string): string {
  const re = new RegExp(
    `pub const ${nama}:\\s*&str\\s*=\\s*"((?:\\\\.|[^"\\\\])*)"`,
  );
  const m = source.match(re);
  expect(m, `konstanta Rust ${nama} tidak ditemukan`).not.toBeNull();
  return JSON.parse(`"${m?.[1] ?? ""}"`) as string;
}

describe("slip email — aturan murni & vektor bersama", () => {
  test("validasi pengaturan dan template sesuai vektor", () => {
    for (const kasus of vektor.pengaturan) {
      const hasil = validasiPengaturanSlipEmail(kasus.draft);
      if ("galat" in kasus && kasus.galat) {
        expect(hasil, kasus.nama).toEqual({ ok: false, galat: kasus.galat });
      } else if ("hasil" in kasus && kasus.hasil) {
        expect(hasil, kasus.nama).toEqual({ ok: true, nilai: kasus.hasil });
      } else {
        throw new Error(`Kasus vektor tidak lengkap: ${kasus.nama}`);
      }
    }
  });

  test("klasifikasi galat HTTP dan batas percobaan sesuai vektor", () => {
    for (const kasus of vektor.galat) {
      const jenis = klasifikasiGalatEmail(kasus.statusCode, kasus.detail);
      expect(jenis, kasus.nama).toBe(kasus.jenis as typeof jenis);
      const next = statusSetelahGagalSlip(kasus.percobaanSebelumnya, jenis);
      expect(next, kasus.nama).toEqual({
        status: kasus.status as "Menunggu" | "Gagal",
        percobaan: kasus.percobaan,
        hentikanBatch: kasus.hentikanBatch,
      });
    }
  });

  test("format rupiah, jam, dan id antrean otomatis sesuai vektor", () => {
    for (const [nilai, harap] of vektor.rupiah) {
      expect(formatRupiahSlip(nilai as number)).toBe(harap as string);
    }
    for (const [nilai, harap] of vektor.jam) {
      expect(formatJamSlip(nilai as number)).toBe(harap as string);
    }
    expect(idAntreanOtomatis("  item-1  ")).toBe("auto:item-1");
  });

  test("renderSlipEmail menghasilkan teks & HTML aman untuk HOURLY dan FLAT_DAILY", () => {
    const hasil = renderSlipEmail(vektor.render.bahan);
    expect(hasil.subject).toBe(vektor.render.subjekHarapan);
    for (const wajib of vektor.render.teksHarusMemuat) {
      expect(hasil.text).toContain(wajib);
    }
    for (const dilarang of vektor.render.teksTidakBolehMemuat) {
      expect(hasil.text).not.toContain(dilarang);
    }
    for (const wajib of vektor.render.htmlHarusMemuat) {
      expect(hasil.html).toContain(wajib);
    }
    for (const dilarang of vektor.render.htmlTidakBolehMemuat) {
      expect(hasil.html).not.toContain(dilarang);
    }

    const flat = renderSlipEmail(vektor.renderFlatDaily.bahan);
    expect(flat.subject).toBe(vektor.renderFlatDaily.subjekHarapan);
    for (const wajib of vektor.renderFlatDaily.teksHarusMemuat) {
      expect(flat.text).toContain(wajib);
    }
  });

  test("konstanta dan SQL kembar identik harfiah dengan Rust Desktop & Mobile", () => {
    const jalurRust = [
      resolve(
        import.meta.dir,
        "../../../src-tauri/src/desktop/payroll_slip_email.rs",
      ),
      resolve(
        import.meta.dir,
        "../../../../mobile/src-tauri/src/mobile/payroll_slip_email.rs",
      ),
    ];
    for (const p of jalurRust) {
      if (!existsSync(p)) continue;
      const src = readFileSync(p, "utf8");
      for (const [nama, sql] of Object.entries(SQL_KEMBAR)) {
        expect(
          normalisasiSpasi(bacaKonstantaRust(src, nama)),
          `${nama} @ ${p}`,
        ).toBe(normalisasiSpasi(sql));
      }
      expect(bacaKonstantaRust(src, "SLIP_EMAIL_SUBJEK_BAWAAN")).toBe(
        SLIP_EMAIL_SUBJEK_BAWAAN,
      );
      expect(bacaKonstantaRust(src, "SLIP_EMAIL_PEMBUKA_BAWAAN")).toBe(
        SLIP_EMAIL_PEMBUKA_BAWAAN,
      );
      expect(bacaKonstantaRust(src, "SLIP_EMAIL_PENUTUP_BAWAAN")).toBe(
        SLIP_EMAIL_PENUTUP_BAWAAN,
      );
      expect(bacaKonstantaRust(src, "SLIP_EMAIL_INSTANSI_BAWAAN")).toBe(
        SLIP_EMAIL_INSTANSI_BAWAAN,
      );
    }
  });
});
