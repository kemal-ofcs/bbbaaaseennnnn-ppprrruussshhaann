import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { type Client, createClient } from "@libsql/client";

mock.module("server-only", () => ({}));

const { initDatabaseSchema } = await import("@/lib/db-schema");
const { runDatabaseMigrations } = await import("@/lib/db-migrations");
const {
  applyCanaryLockoutPenalty,
  checkLoginRateLimit,
  clearTotpFailures,
  recordTotpFailure,
} = await import("@/lib/auth/login-rate-limit");
const {
  addCanaryAccount,
  assertNotCanaryUsername,
  catatKejadianKeamanan,
  deleteCanaryAccount,
  emitStructuredSecurityLog,
  getKeamananPanel,
  isCanaryUsername,
  toggleCanaryAccount,
} = await import("./keamanan");

const TOKEN = "123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0";
const client: Client = createClient({ url: "file::memory:" });
const fetchAsli = globalThis.fetch;

beforeAll(async () => {
  await initDatabaseSchema(client);
  await runDatabaseMigrations(client);
  await client.execute(
    "INSERT INTO app_role (id, role_key, nama_role, is_superadmin, status, created_at, updated_at) VALUES (99, 'uji_role', 'Uji Role', 0, 'Aktif', datetime('now'), datetime('now'));",
  );
  await client.execute(
    "INSERT INTO master_operator (id, kode_operator, nama_operator, username, password_hash, role, role_id, status) VALUES (99, 'OP99', 'Operator Asli', 'op_asli', 'pbkdf2-sha256$100000$AAAA$AAAA', 'Operator', 99, 'Aktif');",
  );
}, 60_000);

beforeEach(async () => {
  await client.batch(
    [
      "DELETE FROM app_security_canary;",
      "DELETE FROM keamanan_log_kejadian;",
      "DELETE FROM notifikasi_telegram;",
      "DELETE FROM app_telegram_setting;",
      "DELETE FROM auth_login_rate_limit;",
    ],
    "write",
  );
  await client.batch(
    [
      {
        sql: "INSERT INTO app_telegram_setting (kunci, nilai) VALUES ('aktif', '1');",
        args: [],
      },
      {
        sql: "INSERT INTO app_telegram_setting (kunci, nilai) VALUES ('bot_token', ?);",
        args: [TOKEN],
      },
      {
        sql: "INSERT INTO app_telegram_setting (kunci, nilai) VALUES ('grup:keamanan', '-100999');",
        args: [],
      },
      {
        sql: "INSERT INTO app_telegram_setting (kunci, nilai) VALUES ('kirim:keamanan_canary', '1');",
        args: [],
      },
    ],
    "write",
  );
  globalThis.fetch = (async () =>
    new Response('{"ok":true,"result":{}}', {
      status: 200,
    })) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = fetchAsli;
  client.close();
});

describe("layanan keamanan & Canary", () => {
  test("CRUD Canary menegakkan maks 5 aktif dan anti bentrok akun asli", async () => {
    await expect(
      addCanaryAccount(client, {
        username: "OP_ASLI",
        catatan: "harus gagal",
        dibuatOleh: "super",
      }),
    ).rejects.toThrow("sudah terdaftar");

    for (const u of ["root", "admin_db", "backup_adm", "svc_sql", "sys_test"]) {
      await addCanaryAccount(client, {
        username: u,
        catatan: `Umpan ${u}`,
        dibuatOleh: "super",
      });
    }
    await expect(
      addCanaryAccount(client, {
        username: "canary_ke6",
        catatan: "",
        dibuatOleh: "super",
      }),
    ).rejects.toThrow("Maksimal 5");

    expect(await isCanaryUsername(client, "  ROOT ")).toBe(true);
    await expect(assertNotCanaryUsername(client, "Root")).rejects.toThrow(
      "Canary",
    );

    const off = await toggleCanaryAccount(client, "root", false);
    expect(off.canary.find((c) => c.usernameNorm === "root")?.aktif).toBe(
      false,
    );
    expect(await isCanaryUsername(client, "root")).toBe(false);

    const afterAdd = await addCanaryAccount(client, {
      username: "canary_ke6",
      catatan: "",
      dibuatOleh: "super",
    });
    expect(afterAdd.canary.filter((c) => c.aktif)).toHaveLength(5);

    await expect(toggleCanaryAccount(client, "root", true)).rejects.toThrow(
      "Maksimal 5",
    );

    await deleteCanaryAccount(client, "canary_ke6");
    const panel = await getKeamananPanel(client);
    expect(panel.canary.find((c) => c.usernameNorm === "canary_ke6")).toBe(
      undefined,
    );
  });

  test("20 sentuhan Canary dalam 5 menit hanya menghasilkan 1 pesan Telegram", async () => {
    const baseEpoch = 1_700_000_100; // slot 1888889 (15 menit penuh 1700000100..1700000999)
    for (let i = 0; i < 20; i++) {
      await catatKejadianKeamanan(
        client,
        {
          jenis: "keamanan_canary",
          tingkat: "kritis",
          usernameTarget: "root",
          ipKlien: "203.0.113.5",
          jalur: "web_login",
          ringkasan: `Percobaan ke-${i + 1}`,
        },
        { epochDetik: baseEpoch + i * 15, tungguKirim: true },
      );
    }

    const notif = await client.execute("SELECT * FROM notifikasi_telegram;");
    expect(notif.rows).toHaveLength(1);
    expect(String(notif.rows[0]?.status)).toBe("Terkirim");

    const logs = await client.execute("SELECT * FROM keamanan_log_kejadian;");
    expect(logs.rows).toHaveLength(20);
  });

  test("lockout Canary 60 menit dan hitungan gagal TOTP", async () => {
    const now = new Date("2026-12-21T03:00:00Z");
    await applyCanaryLockoutPenalty(client, "198.51.100.7", "root", now);

    const status = await checkLoginRateLimit(
      client,
      "198.51.100.7",
      "akun_lain",
      new Date("2026-12-21T03:59:00Z"),
    );
    expect(status.allowed).toBe(false);
    expect(status.retryAfterSeconds).toBeGreaterThan(0);

    expect(await recordTotpFailure(client, "198.51.100.8", "admin", now)).toBe(
      1,
    );
    expect(await recordTotpFailure(client, "198.51.100.8", "admin", now)).toBe(
      2,
    );
    expect(await recordTotpFailure(client, "198.51.100.8", "admin", now)).toBe(
      3,
    );
    await clearTotpFailures(client, "198.51.100.8", "admin");
    expect(await recordTotpFailure(client, "198.51.100.8", "admin", now)).toBe(
      1,
    );
  });

  test("emitStructuredSecurityLog mencetak 1 baris JSON bebas password/token", () => {
    const asli = console.warn;
    const baris: string[] = [];
    console.warn = (msg: unknown) => baris.push(String(msg));
    try {
      emitStructuredSecurityLog("SECURITY_CANARY", {
        ip: "203.0.113.9\n",
        jalur: "web_login",
        username: "Root",
      });
    } finally {
      console.warn = asli;
    }
    expect(baris).toHaveLength(1);
    const line = baris[0] ?? "";
    expect(line.includes("\n")).toBe(false);
    const parsed = JSON.parse(line) as Record<string, string>;
    expect(parsed.event).toBe("SECURITY_CANARY");
    expect(parsed.ip).toBe("203.0.113.9");
    expect(parsed.username).toBe("root");
    expect(parsed.jalur).toBe("web_login");
    expect(line).not.toContain(TOKEN);
  });
});
