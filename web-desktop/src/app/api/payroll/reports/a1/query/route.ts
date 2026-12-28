import type { NextRequest } from "next/server";
import { requireWebPermission } from "@/lib/server/auth/authorize";
import {
  ensureServerDatabaseInitialized,
  getServerDatabase,
} from "@/lib/server/db";
import {
  ApiRequestError,
  noStoreJson,
  readJsonBody,
  toApiErrorResponse,
} from "@/lib/server/http/api-response";
import { assertSameOriginMutation } from "@/lib/server/http/request-security";
import { laporanA1 } from "@/lib/services/lapor-pajak";
import { IZIN_LAPOR, tahunLaporSchema } from "@/lib/validations/lapor-pajak";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    assertSameOriginMutation(request);
    for (const izin of IZIN_LAPOR) {
      await requireWebPermission(request, izin);
    }
    const parsed = tahunLaporSchema.safeParse(
      await readJsonBody(request, 65_536),
    );
    if (!parsed.success) {
      throw new ApiRequestError("Tahun wajib 4 digit.", 400);
    }
    await ensureServerDatabaseInitialized();
    return noStoreJson(await laporanA1(getServerDatabase(), parsed.data));
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
