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
import { dataPemotong } from "@/lib/services/lapor-pajak";
import {
  IZIN_PEMOTONG,
  kosongLaporSchema,
} from "@/lib/validations/lapor-pajak";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    assertSameOriginMutation(request);
    await requireWebPermission(request, IZIN_PEMOTONG);
    const parsed = kosongLaporSchema.safeParse(
      await readJsonBody(request, 65_536),
    );
    if (!parsed.success) {
      throw new ApiRequestError("Permintaan tidak valid.", 400);
    }
    await ensureServerDatabaseInitialized();
    return noStoreJson(await dataPemotong(getServerDatabase()));
  } catch (error) {
    return toApiErrorResponse(error);
  }
}
