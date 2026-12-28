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
import { laporanBpjs } from "@/lib/services/lapor-pajak";
import { IZIN_LAPOR, masaLaporSchema } from "@/lib/validations/lapor-pajak";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    assertSameOriginMutation(request);
    for (const izin of IZIN_LAPOR) {
      await requireWebPermission(request, izin);
    }
    const parsed = masaLaporSchema.safeParse(
      await readJsonBody(request, 65_536),
    );
    if (!parsed.success) {
      throw new ApiRequestError("Masa wajib berformat YYYY-MM.", 400);
    }
    await ensureServerDatabaseInitialized();
    return noStoreJson(await laporanBpjs(getServerDatabase(), parsed.data));
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
