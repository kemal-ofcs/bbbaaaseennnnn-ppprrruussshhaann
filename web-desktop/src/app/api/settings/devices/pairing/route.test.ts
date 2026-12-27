import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  test,
} from "bun:test";
import { type Client, createClient } from "@libsql/client";
import { NextRequest } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { initDatabaseSchema } from "@/lib/db-schema";

let client: Client;

mock.module("server-only", () => ({}));
mock.module("@/lib/server/db", () => ({
  getServerDatabase: () => client,
  ensureServerDatabaseInitialized: async () => {},
}));
mock.module("@/lib/server/auth/authorize", () => ({
  requireWebSession: async () => ({
    id: 1,
    username: "superadmin",
    isSuperadmin: true,
  }),
  assertWebLicense: async () => {},
}));

const { POST } = await import("./route");

const originalFetch = globalThis.fetch;
const originalSyncUrl = process.env.KOS_SYNC_INTERNAL_URL;
const originalSyncSecret = process.env.KOS_SYNC_INTERNAL_SECRET;

beforeAll(async () => {
  client = createClient({ url: "file::memory:" });
  await initDatabaseSchema(client);
  const hash = await hashPassword("SangatRahasia!123");
  await client.execute({
    sql: `INSERT INTO master_operator (id, kode_operator, nama_operator, username, password_hash, role, status)
          VALUES (1, 'SPD001', 'Superadmin Uji', 'superadmin', ?, 'Admin', 'Aktif');`,
    args: [hash],
  });
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (originalSyncUrl === undefined) delete process.env.KOS_SYNC_INTERNAL_URL;
  else process.env.KOS_SYNC_INTERNAL_URL = originalSyncUrl;
  if (originalSyncSecret === undefined) {
    delete process.env.KOS_SYNC_INTERNAL_SECRET;
  } else {
    process.env.KOS_SYNC_INTERNAL_SECRET = originalSyncSecret;
  }
  await client.execute(
    "UPDATE master_operator SET status = 'Aktif' WHERE id = 1;",
  );
});

afterAll(() => {
  client.close();
});

function kirim(body: unknown) {
  return POST(
    new NextRequest(
      "https://admin.perusahaan.local/api/settings/devices/pairing",
      {
        method: "POST",
        headers: {
          origin: "https://admin.perusahaan.local",
          host: "admin.perusahaan.local",
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      },
    ),
  );
}

describe("POST /api/settings/devices/pairing", () => {
  test("menolak 401 bila password Superadmin salah", async () => {
    const res = await kirim({
      password: "PasswordSalah!999",
      durasiMenit: 15,
    });
    expect(res.status).toBe(401);
  });

  test("menolak 401 bila akun Superadmin berstatus Nonaktif", async () => {
    await client.execute(
      "UPDATE master_operator SET status = 'Nonaktif' WHERE id = 1;",
    );
    const res = await kirim({
      password: "SangatRahasia!123",
      durasiMenit: 15,
    });
    expect(res.status).toBe(401);
  });

  test("berhasil 200 dan memanggil /_internal/pair/generate bila password benar & status Aktif", async () => {
    process.env.KOS_SYNC_INTERNAL_URL = "http://127.0.0.1:8091";
    process.env.KOS_SYNC_INTERNAL_SECRET = "rahasia-uji";

    let capturedUrl = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(
        JSON.stringify({
          ok: true,
          pairing: {
            kodeTerenkripsi: "KOSP2.abc.def",
            pin: "ABCD-2345",
            berlakuSampaiEpoch: 1800000000,
            berlakuSampaiWib: "2026-12-25 14:00:00 WIB",
            durasiMenit: 15,
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const res = await kirim({
      password: "SangatRahasia!123",
      durasiMenit: 15,
    });
    const json = (await res.json()) as {
      sukses: boolean;
      pairing?: { kodeTerenkripsi: string };
    };
    expect(res.status).toBe(200);
    expect(capturedUrl).toBe("http://127.0.0.1:8091/_internal/pair/generate");
    expect(json.sukses).toBe(true);
    expect(json.pairing?.kodeTerenkripsi).toBe("KOSP2.abc.def");
  });
});
