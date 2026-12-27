"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { getSyncStatus, syncNow } from "@/lib/gateways/sync-status";
import {
  isOutboxPendingError,
  migrateLegacyToAppServer,
  OUTBOX_OVERRIDE_PHRASE,
} from "@/lib/gateways/turso-config";
import { isDesktopRuntime } from "@/lib/runtime/app-runtime";
import type { DatabaseProvider } from "@/lib/validations/database-endpoint";
import {
  formatPinPairing,
  normalisasiPinPairing,
} from "@/lib/validations/perangkat";

export interface PasangServerKosp2FormProps {
  savedProvider: DatabaseProvider | null;
  onSwitched: (pesan: string) => void;
}

/**
 * Form 1-langkah untuk memasangkan atau memindahkan perangkat ke Server
 * Aplikasi 3-Tier (`KOSP2`) dari halaman Pengaturan Superadmin.
 */
export function PasangServerKosp2Form({
  savedProvider,
  onSwitched,
}: PasangServerKosp2FormProps) {
  const [open, setOpen] = useState(savedProvider !== "server_aplikasi");
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [kode, setKode] = useState("");
  const [pin, setPin] = useState("");
  const [needsOutboxOverride, setNeedsOutboxOverride] = useState(false);
  const [outboxPhrase, setOutboxPhrase] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refreshOutbox = useCallback(async () => {
    try {
      const res = await getSyncStatus();
      const unsynced =
        res && !res.localMode ? res.pending + res.failed + res.conflict : 0;
      setPendingCount(unsynced);
      if (unsynced === 0) {
        setNeedsOutboxOverride(false);
        setOutboxPhrase("");
      }
    } catch {
      // Abaikan bila status sync tidak tersedia.
    }
  }, []);

  useEffect(() => {
    if (savedProvider !== "server_aplikasi") {
      setOpen(true);
    }
  }, [savedProvider]);

  useEffect(() => {
    if (!isDesktopRuntime() || !open) return;
    void refreshOutbox();
  }, [open, refreshOutbox]);

  if (!isDesktopRuntime()) return null;

  const isFromLocal = savedProvider === "local_file";
  const isSwitchServer = savedProvider === "server_aplikasi";
  const requireOverride = needsOutboxOverride || pendingCount > 0;
  const canForceOutbox =
    !requireOverride ||
    outboxPhrase.trim().toUpperCase() === OUTBOX_OVERRIDE_PHRASE;

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      await syncNow();
      await refreshOutbox();
      setNotice("Antrean sinkronisasi sudah diperiksa ulang.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Gagal mendorong antrean sinkronisasi.",
      );
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const kodeBersih = kode.replace(/\s+/g, "");
    if (!kodeBersih.startsWith("KOSP2.")) {
      setError(
        "Masukkan kode koneksi KOSP2... dari Web Admin server perusahaan.",
      );
      return;
    }
    const pinNorm = normalisasiPinPairing(pin);
    if (!pinNorm) {
      setError(
        "PIN akses harus 8 karakter kombinasi huruf dan angka (XXXX-XXXX).",
      );
      return;
    }
    if (!canForceOutbox) {
      setError(
        `Masih ada antrean offline tertunda. Sinkronkan dulu atau ketik ${OUTBOX_OVERRIDE_PHRASE} untuk memaksa pindah.`,
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await migrateLegacyToAppServer(
        kodeBersih,
        formatPinPairing(pinNorm),
        true,
        requireOverride,
      );
      setKode("");
      setPin("");
      setOutboxPhrase("");
      onSwitched(
        res.status === "disetujui"
          ? "Perangkat berhasil dihubungkan ke Server Perusahaan (3-Tier). Silakan login kembali."
          : "Perangkat terhubung ke Server Perusahaan baru dan menunggu persetujuan Superadmin.",
      );
    } catch (err) {
      await refreshOutbox();
      if (isOutboxPendingError(err)) {
        setNeedsOutboxOverride(true);
      }
      setError(
        err instanceof Error
          ? err.message
          : "Gagal menghubungkan ke Server Perusahaan (3-Tier).",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-emerald-400/20 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-bold text-emerald-100">
          {isSwitchServer
            ? "Pindah ke Server Perusahaan Baru (KOSP2)"
            : "Pasangkan Perangkat ke Server Perusahaan (KOSP2)"}
        </p>
        {isSwitchServer ? (
          <button
            type="button"
            onClick={() => {
              setOpen((prev) => !prev);
              setError(null);
            }}
            className="min-h-8 rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-3 text-[11px] font-black text-emerald-100 transition hover:bg-emerald-400/25"
          >
            {open ? "Tutup Form" : "Ganti Server (KOSP2)"}
          </button>
        ) : null}
      </div>

      {open ? (
        <form onSubmit={handleSubmit} className="grid gap-3">
          {isFromLocal ? (
            <p className="rounded-xl border border-amber-400/30 bg-amber-950/35 p-3 text-[11px] leading-5 text-amber-100">
              Data pada <strong>Mode Database Lokal</strong> tidak digabung
              otomatis ke server. Buat cadangan <code>.sppgbak</code> di kartu{" "}
              <strong>Cadangan database</strong> di bawah terlebih dahulu bila
              masih diperlukan; berkas lokal lama juga akan otomatis diarsipkan
              sebagai <code>sppg-hub.reset-*.db</code>.
            </p>
          ) : null}

          {pendingCount > 0 || needsOutboxOverride ? (
            <div className="space-y-2 rounded-xl border border-rose-400/30 bg-rose-950/40 p-3 text-[11px] text-rose-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Masih ada <strong>{pendingCount}</strong> antrean offline
                  belum tersinkron.
                </span>
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void handleSync()}
                  className="min-h-8 rounded-lg bg-rose-400 px-3 text-[11px] font-black text-slate-950 disabled:opacity-50"
                >
                  {syncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}
                </button>
              </div>
              <p className="leading-4 opacity-90">
                Jika server lama sudah mati permanen dan Anda ingin membuang
                antrean tersebut, ketik{" "}
                <code className="font-mono font-bold">
                  {OUTBOX_OVERRIDE_PHRASE}
                </code>{" "}
                di bawah:
              </p>
              <input
                type="text"
                aria-label="Konfirmasi pembuangan antrean sinkronisasi offline"
                value={outboxPhrase}
                onChange={(e) => setOutboxPhrase(e.target.value.toUpperCase())}
                placeholder={OUTBOX_OVERRIDE_PHRASE}
                autoComplete="off"
                className="min-h-9 w-full rounded-lg border border-rose-400/30 bg-slate-950 px-3 font-mono text-xs text-white outline-none focus:border-rose-400"
              />
            </div>
          ) : null}

          {notice ? (
            <p className="rounded-lg border border-emerald-400/30 bg-emerald-950/40 px-3 py-2 text-[11px] text-emerald-200">
              {notice}
            </p>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-rose-400/30 bg-rose-950/50 px-3 py-2 text-[11px] text-rose-200"
            >
              {error}
            </p>
          ) : null}

          <label className="grid gap-1 text-[11px] font-bold text-emerald-100">
            Kode Koneksi KOSP2
            <input
              type="password"
              value={kode}
              onChange={(e) => setKode(e.target.value)}
              placeholder="Tempel kode koneksi KOSP2..."
              autoComplete="off"
              className="min-h-10 rounded-xl border border-white/15 bg-slate-950 px-3 font-mono text-xs text-white outline-none focus:border-emerald-400"
            />
          </label>

          <label className="grid gap-1 text-[11px] font-bold text-emerald-100">
            PIN Akses
            <input
              type="text"
              value={pin}
              onChange={(e) => setPin(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              maxLength={12}
              autoComplete="off"
              className="min-h-10 rounded-xl border border-white/15 bg-slate-950 px-3 font-mono text-xs tracking-[0.18em] text-white outline-none focus:border-emerald-400"
            />
          </label>

          <button
            type="submit"
            disabled={submitting || !canForceOutbox}
            className="min-h-10 rounded-xl bg-emerald-400 px-4 text-xs font-black text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {submitting
              ? "Menghubungkan ke Server Perusahaan..."
              : isSwitchServer
                ? "Pindah ke Server Baru & Logout"
                : "Hubungkan ke Server Perusahaan & Logout"}
          </button>
        </form>
      ) : null}
    </div>
  );
}
