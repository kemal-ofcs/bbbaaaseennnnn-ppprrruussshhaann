import type { NextRequest } from "next/server";
import { requireWebPermission } from "@/lib/server/auth/authorize";
import {
  ensureServerDatabaseInitialized,
  getServerDatabase,
} from "@/lib/server/db";
import {
  noStoreJson,
  readJsonBody,
  toApiErrorResponse,
} from "@/lib/server/http/api-response";
import {
  assertSameOriginMutation,
  getClientAddress,
} from "@/lib/server/http/request-security";
import { catatKejadianKeamanan } from "@/lib/services/keamanan";
import { cabutPerangkat, pulihkanPerangkat } from "@/lib/services/perangkat";
import { aksiPerangkatSchema } from "@/lib/validations/perangkat";

export const runtime = "nodejs";

/**
 * Cabut atau pulihkan perangkat (T-18). Superadmin, padanan
 * `desktop_revoke_device` / `desktop_restore_device`.
 */
export async function POST(request: NextRequest) {
  try {
    assertSameOriginMutation(request);
    const actor = await requireWebPermission(request, "settings.manage", true);
    await ensureServerDatabaseInitialized();
    const parsed = aksiPerangkatSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) {
      return noStoreJson(
        {
          sukses: false,
          pesan: parsed.error.issues[0]?.message ?? "Permintaan tidak valid.",
        },
        400,
      );
    }
    const client = getServerDatabase();
    if (parsed.data.aksi === "cabut") {
      await cabutPerangkat(
        client,
        actor.username,
        parsed.data.kodePerangkat,
        parsed.data.alasan,
      );
      await catatKejadianKeamanan(client, {
        jenis: "keamanan_perangkat",
        tingkat: "tinggi",
        pelaku: actor.username,
        ipKlien: getClientAddress(request),
        perangkat: parsed.data.kodePerangkat,
        jalur: "admin",
        ringkasan: `Perangkat dicabut. ${parsed.data.alasan}`.trim(),
      });
    } else {
      await pulihkanPerangkat(client, parsed.data.kodePerangkat);
      await catatKejadianKeamanan(client, {
        jenis: "keamanan_perangkat",
        tingkat: "info",
        pelaku: actor.username,
        ipKlien: getClientAddress(request),
        perangkat: parsed.data.kodePerangkat,
        jalur: "admin",
        ringkasan: "Pencabutan perangkat dipulihkan.",
      });
    }
    return noStoreJson({ sukses: true });
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
