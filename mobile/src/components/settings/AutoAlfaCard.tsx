"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Sakelar } from "@/components/ui/Sakelar";
import { triggerHaptic } from "@/lib/client/haptics";
import {
  getAutoAlfaSetting,
  type RingkasanAlfa,
  saveAutoAlfaSetting,
  triggerGenerateAlfa,
} from "@/lib/gateways/alfa";

export interface AutoAlfaCardProps {
  canManage: boolean;
  canTrigger: boolean;
  onNotify: (message: string, timeoutMs?: number) => void;
}

export function AutoAlfaCard({
  canManage,
  canTrigger,
  onNotify,
}: AutoAlfaCardProps) {
  const isSubmittingRef = useRef(false);
  const [autoAlfaEnabled, setAutoAlfaEnabled] = useState(true);
  const [autoAlfaLoading, setAutoAlfaLoading] = useState(true);
  const [autoAlfaBusy, setAutoAlfaBusy] = useState(false);
  const [alfaTriggerBusy, setAlfaTriggerBusy] = useState(false);
  const [alfaSummary, setAlfaSummary] = useState<RingkasanAlfa | null>(null);

  const loadAutoAlfa = useCallback(async (isCancelled: () => boolean) => {
    try {
      const enabled = await getAutoAlfaSetting();
      if (!isCancelled()) setAutoAlfaEnabled(enabled);
    } catch {
      // Pertahankan nilai terakhir; status dimuat ulang saat sync selesai.
    } finally {
      if (!isCancelled()) setAutoAlfaLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadAutoAlfa(() => cancelled);
    const onSyncCompleted = () => {
      void loadAutoAlfa(() => cancelled);
    };
    window.addEventListener("sppg:sync-completed", onSyncCompleted);
    return () => {
      cancelled = true;
      window.removeEventListener("sppg:sync-completed", onSyncCompleted);
    };
  }, [loadAutoAlfa]);

  const handleAutoAlfaToggle = async (enabled: boolean) => {
    if (isSubmittingRef.current) return;
    setAutoAlfaBusy(true);
    triggerHaptic("light");
    isSubmittingRef.current = true;
    try {
      await saveAutoAlfaSetting(enabled);
      setAutoAlfaEnabled(enabled);
      triggerHaptic("success");
      onNotify(
        `Auto Generate Alfa berhasil diubah menjadi ${enabled ? "Aktif" : "Nonaktif"}.`,
        3000,
      );
    } catch (error) {
      triggerHaptic("error");
      onNotify(
        error instanceof Error
          ? error.message
          : "Gagal menyimpan pengaturan Auto Generate Alfa.",
        4000,
      );
    } finally {
      isSubmittingRef.current = false;
      setAutoAlfaBusy(false);
    }
  };

  const handleTriggerAlfaNow = async () => {
    setAlfaTriggerBusy(true);
    triggerHaptic("light");
    try {
      const ringkasan = await triggerGenerateAlfa();
      setAlfaSummary(ringkasan);
      triggerHaptic("success");
      onNotify(ringkasan.pesan, 4000);
    } catch (error) {
      triggerHaptic("error");
      setAlfaSummary(null);
      onNotify(
        error instanceof Error
          ? error.message
          : "Gagal menjalankan Generate Alfa manual.",
        4000,
      );
    } finally {
      setAlfaTriggerBusy(false);
    }
  };

  return (
    <div className="rounded-3xl border border-amber-500/20 bg-gradient-to-br from-amber-950/25 via-slate-900/80 to-slate-900/90 p-4 backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-amber-500/20 text-amber-300">
            <Icon name="clock" className="size-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">Auto Generate Alfa</h3>
            <p className="text-[11px] text-slate-400">
              Tandai Alfa otomatis setelah cutoff shift
            </p>
          </div>
        </div>
        <span
          className={`shrink-0 rounded-md border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${
            autoAlfaEnabled
              ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
              : "border-white/10 bg-slate-500/10 text-slate-400"
          }`}
        >
          {autoAlfaLoading ? "Memuat" : autoAlfaEnabled ? "Aktif" : "Nonaktif"}
        </span>
      </div>

      <p className="mt-3 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-[11px] leading-4 text-slate-400">
        Karyawan aktif sesi NORMAL yang belum hadir dan tanpa koreksi
        Sakit/Izin/Dispen ditandai Alfa setelah jam pulang dikurangi offset
        shift. Pada tanggal hari libur aktif, proses ini otomatis dilewati.
      </p>

      {canManage ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-3">
          <div className="min-w-0">
            <span className="text-xs font-bold text-white">Status Otomasi</span>
            <p className="text-[11px] text-slate-400">
              Matikan untuk menangguhkan penandaan Alfa di seluruh sistem.
            </p>
          </div>
          <Sakelar
            checked={autoAlfaEnabled}
            disabled={autoAlfaBusy || autoAlfaLoading}
            onChange={(aktif) => {
              void handleAutoAlfaToggle(aktif);
            }}
            label="Otomasi Generate Alfa"
          />
        </div>
      ) : (
        <p className="mt-3 rounded-2xl border border-white/10 bg-slate-950/40 p-3 text-[11px] font-semibold text-slate-500">
          Role Anda hanya dapat menjalankan Generate Alfa manual. Mengubah
          status otomasi membutuhkan izin Kelola Pengaturan Sistem.
        </p>
      )}

      {canTrigger ? (
        <button
          type="button"
          disabled={alfaTriggerBusy}
          onClick={() => {
            void handleTriggerAlfaNow();
          }}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-md transition hover:bg-amber-400 active:scale-95 disabled:opacity-50"
        >
          <Icon
            name={alfaTriggerBusy ? "clock" : "check"}
            className={`size-4 ${alfaTriggerBusy ? "animate-spin" : ""}`}
          />
          {alfaTriggerBusy ? "Memproses..." : "Jalankan Generate Alfa Sekarang"}
        </button>
      ) : null}

      {alfaSummary ? (
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-[11px]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Alfa dibuat:</span>
            <span className="font-black text-amber-300">
              {alfaSummary.jumlahAlfaDibuat}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Sudah ada:</span>
            <span className="font-bold text-slate-200">
              {alfaSummary.jumlahSudahAda}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Belum waktunya:</span>
            <span className="font-bold text-slate-200">
              {alfaSummary.jumlahBelumWaktunya}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Fleksibel (dinilai):</span>
            <span className="font-bold text-slate-200">
              {alfaSummary.jumlahFleksibel}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Hari libur:</span>
            <span className="font-bold text-slate-200">
              {alfaSummary.jumlahLibur}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Shift tidak valid:</span>
            <span className="font-bold text-rose-300">
              {alfaSummary.jumlahShiftTidakValid}
            </span>
          </div>
          <p className="col-span-2 pt-1 text-[11px] leading-4 text-slate-400">
            {alfaSummary.pesan}
          </p>
        </div>
      ) : null}
    </div>
  );
}
