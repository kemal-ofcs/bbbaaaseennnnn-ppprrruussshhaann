"use client";

import { useCallback } from "react";
import { useAuth } from "@/lib/context/AuthContext";
import { getSyncStatus, requestSyncNow } from "@/lib/gateways/sync-status";
import { useConfirmDialog } from "@/lib/hooks/useConfirmDialog";
import { isDesktopRuntime } from "@/lib/runtime/app-runtime";

/**
 * Guard logout untuk perangkat bersama: memperingatkan pengguna bila antrean
 * sinkronisasi lokal masih memiliki perubahan yang belum terkirim ke server.
 */
export function useSafeLogout(options?: { alwaysConfirm?: boolean }) {
  const { logout } = useAuth();
  const { konfirmasi, dialogKonfirmasi } = useConfirmDialog();
  const alwaysConfirm = options?.alwaysConfirm ?? false;

  const requestLogout = useCallback(async (): Promise<boolean> => {
    if (!isDesktopRuntime()) {
      logout();
      return true;
    }

    const summary = await getSyncStatus();
    const totalUnsynced = summary
      ? summary.pending + summary.failed + summary.conflict
      : 0;
    if (summary && !summary.localMode && totalUnsynced > 0) {
      requestSyncNow();
      const setuju = await konfirmasi({
        title: "Ada perubahan belum tersinkronisasi",
        description: `Masih ada ${totalUnsynced} perubahan offline di antrean sinkronisasi yang belum terkirim ke server. Disarankan online dan tunggu sinkronisasi selesai sebelum ganti akun di perangkat bersama.`,
        preserved:
          "Antrean belum terkirim tetap aman di perangkat ini dan tabel terkait tidak akan dihapus, tetapi belum masuk ke server sebelum Anda online.",
        confirmLabel: "Tetap keluar",
        tone: "danger",
      });
      if (!setuju) return false;
      logout();
      return true;
    }

    if (alwaysConfirm) {
      const setuju = await konfirmasi({
        title: "Keluar dari akun ini?",
        description:
          "Sesi di perangkat ini diakhiri dan Anda perlu masuk kembali dengan kata sandi.",
        preserved:
          "Data yang sudah tersimpan dan antrean sinkronisasi tidak hilang.",
        confirmLabel: "Ya, keluar",
      });
      if (!setuju) return false;
    }

    logout();
    return true;
  }, [alwaysConfirm, konfirmasi, logout]);

  return { requestLogout, dialogKonfirmasi };
}
