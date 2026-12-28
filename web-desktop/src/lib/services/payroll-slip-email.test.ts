import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { type Client, createClient } from "@libsql/client";

mock.module("server-only", () => ({}));

import { initDatabaseSchema } from "@/lib/db-schema";

const {
  cancelQueuedSlipEmail,
  drainSlipEmailQueue,
  enqueueManualSlipEmails,
  getSlipEmailRunStatus,
  getSlipEmailSettings,
  saveSlipEmailSettings,
} = await import("@/lib/services/payroll-slip-email");

let db: Client;

async function tanamBatch(
  client: Client,
  runId: string,
  status: string,
  waktuPaid = "datetime('now')",
) {
  await client.batch(
    [
      {
        sql: `INSERT INTO master_data (id_unik, kode_karyawan, nama, divisi, id_shift, status_aktif, email)
              VALUES ('E1', 'K01', 'Budi Santoso', 'Operasional', 1, 'Aktif', 'budi@perusahaan.co.id'),
                     ('E2', 'K02', 'Siti Rahma', 'Gudang', 1, 'Aktif', '')
              ON CONFLICT(id_unik) DO NOTHING;`,
        args: [],
      },
      {
        sql: `INSERT INTO payroll_runs (id, idempotency_key, period_start, period_end, status, total_employees, total_gross_payout, total_net_payout, created_by)
              VALUES (?, ?, '2026-12-01', '2026-12-31', ?, 2, 6000000, 5800000, 'keuangan');`,
        args: [runId, runId, status],
      },
      {
        sql: `INSERT INTO payroll_items (
                id, payroll_run_id, id_karyawan, nama_karyawan, divisi, ptkp_status,
                salary_type, daily_rate, days_present,
                total_regular_hours, total_overtime_hours, total_overtime_index,
                total_holiday_hours, total_holiday_overtime_index,
                rate_per_hour, basic_salary, overtime_salary, gross_salary,
                total_allowances, total_deductions, bpjs_employee_total, bpjs_company_total,
                pph21_amount, net_salary, breakdown_snapshot
              ) VALUES
              (?, ?, 'E1', 'Budi Santoso', 'Operasional', 'TK/0', 'HOURLY', 0, 0, 160, 0, 0, 0, 0, 20000, 3000000, 0, 3000000, 0, 0, 100000, 0, 0, 2900000, '{}'),
              (?, ?, 'E2', 'Siti Rahma', 'Gudang', 'TK/0', 'FLAT_DAILY', 150000, 20, 0, 0, 0, 0, 0, 0, 3000000, 0, 3000000, 0, 0, 100000, 0, 0, 2900000, '{}');`,
        args: [`${runId}-i1`, runId, `${runId}-i2`, runId],
      },
      ...(status === "PAID"
        ? [
            {
              sql: `INSERT INTO payroll_audit_logs (id, payroll_run_id, action, old_status, new_status, performed_by, created_at)
                    VALUES (?, ?, 'TRANSITION_STATUS', 'APPROVED', 'PAID', 'keuangan', ${waktuPaid});`,
              args: [`aud-${runId}`, runId],
            },
          ]
        : []),
    ],
    "write",
  );
}

beforeEach(async () => {
  db = createClient({ url: "file::memory:" });
  await initDatabaseSchema(db);
});

afterEach(() => {
  db.close();
});

describe("services/payroll-slip-email", () => {
  test("sakelar bawaan mati dan menolak batch non-PAID", async () => {
    const s = await getSlipEmailSettings(db);
    expect(s.aktif).toBe(false);

    await tanamBatch(db, "PR-DRAFT", "DRAFT");
    await expect(
      enqueueManualSlipEmails(db, { runId: "PR-DRAFT" }, "admin"),
    ).rejects.toThrow("PAID");
  });

  test("run PAID lama sebelum aktif_sejak dilewati; run baru terdeteksi dan Tanpa Email dicatat", async () => {
    await tanamBatch(db, "PR-LAMA", "PAID", "datetime('now', '-2 days')");
    await saveSlipEmailSettings(
      db,
      {
        aktif: true,
        replyTo: "hrd@perusahaan.co.id",
        subjekTemplate: "",
        pesanPembuka: "",
        pesanPenutup: "",
      },
      "superadmin",
    );
    await tanamBatch(db, "PR-BARU", "PAID", "datetime('now')");

    const terkirimKe: string[] = [];
    const hasil = await drainSlipEmailQueue(db, {
      actor: "superadmin",
      jedaMs: 0,
      pengirim: async (_c, to) => {
        terkirimKe.push(to);
        return { delivered: true, message: "ok", detail: "" };
      },
    });

    expect(hasil.terdeteksi).toBe(1);
    expect(hasil.tanpaEmail).toBe(1);
    expect(hasil.terkirim).toBe(1);
    expect(terkirimKe).toEqual(["budi@perusahaan.co.id"]);

    const statusLama = await getSlipEmailRunStatus(db, "PR-LAMA");
    expect(statusLama.riwayat.length).toBe(0);

    const statusBaru = await getSlipEmailRunStatus(db, "PR-BARU");
    expect(statusBaru.ringkasan.terkirim).toBe(1);
    expect(statusBaru.ringkasan.tanpaEmail).toBe(1);
  });

  test("HTTP 429 menghentikan siklus tanpa membakar percobaan; batal antrean bekerja", async () => {
    await tanamBatch(db, "PR-MAN", "PAID");
    const enq = await enqueueManualSlipEmails(
      db,
      { runId: "PR-MAN" },
      "bendahara",
    );
    expect(enq.diantre).toBe(1);
    expect(enq.tanpaEmail).toBe(1);

    const drain = await drainSlipEmailQueue(db, {
      actor: "bendahara",
      jedaMs: 0,
      pengirim: async () => ({
        delivered: false,
        statusCode: 429,
        message: "Limit tercapai",
        detail: "HTTP 429 dari brevo: daily limit",
      }),
    });
    expect(drain.dihentikanGlobal).toBe(true);
    expect(drain.gagal).toBe(0);

    const st = await getSlipEmailRunStatus(db, "PR-MAN");
    const menunggu = st.riwayat.find((r) => r.status === "Menunggu");
    expect(menunggu).toBeDefined();
    expect(menunggu?.attemptCount).toBe(0);

    const batal = await cancelQueuedSlipEmail(
      db,
      menunggu?.idKirim ?? "",
      "bendahara",
    );
    expect(batal.dibatalkan).toBe(true);
  });
});
