"use client";

import { useEffect, useRef, useState } from "react";
import { konfirmasiData } from "@/components/ui/KonfirmasiData";
import { triggerHaptic } from "@/lib/client/haptics";
import {
  getScanSecurity,
  saveScanSecurity,
} from "@/lib/gateways/scan-security";
import {
  FACE_THRESHOLD_DEFAULT,
  FACE_THRESHOLD_MAX,
  FACE_THRESHOLD_MIN,
  type FaceMode,
} from "@/lib/validations/face-match";
import { validateIpAllowlistEntries } from "@/lib/validations/ip-allowlist";

export function ScanSecurityCard() {
  const isSubmittingRef = useRef(false);
  const [ipAllowlist, setIpAllowlist] = useState<string[]>([]);
  const [ipAllowlistDraft, setIpAllowlistDraft] = useState("");
  const [ipDeviceAddresses, setIpDeviceAddresses] = useState<string[]>([]);
  const [ipAllowlistBusy, setIpAllowlistBusy] = useState(false);
  const [ipAllowlistMessage, setIpAllowlistMessage] = useState("");
  const [scanPhotoEnabled, setScanPhotoEnabled] = useState(false);
  const [faceVerifyEnabled, setFaceVerifyEnabled] = useState(false);
  const [faceMode, setFaceMode] = useState<FaceMode>("pantau");
  const [faceThreshold, setFaceThreshold] = useState(FACE_THRESHOLD_DEFAULT);
  const [scanIpEnabled, setScanIpEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadScanSecurity() {
      try {
        const settings = await getScanSecurity();
        if (cancelled) return;
        setScanPhotoEnabled(settings.photoEnabled);
        setFaceVerifyEnabled(settings.faceVerifyEnabled);
        setFaceMode(settings.faceMode);
        setFaceThreshold(settings.faceThreshold);
        setScanIpEnabled(settings.ipRestrictionEnabled);
        setIpAllowlist(settings.entries);
        setIpAllowlistDraft(settings.entries.join("\n"));
        setIpDeviceAddresses(settings.deviceAddresses);
      } catch {
        // Ditangani lewat pesan pada saat menyimpan.
      }
    }
    void loadScanSecurity();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveScanSecurity = async () => {
    if (isSubmittingRef.current) return;
    const entries = ipAllowlistDraft
      .split(/[\n,;]/)
      .map((item) => item.trim())
      .filter(Boolean);
    const validationMessage = Object.values(
      validateIpAllowlistEntries(entries),
    )[0];
    if (validationMessage) {
      setIpAllowlistMessage(validationMessage);
      return;
    }
    const lanjut = await konfirmasiData([
      { label: "Foto bukti", nilai: scanPhotoEnabled ? "Aktif" : "Nonaktif" },
      { label: "Pembatasan IP", nilai: scanIpEnabled ? "Aktif" : "Nonaktif" },
      { label: "Daftar IP", nilai: `${entries.length} alamat` },
      {
        label: "Verifikasi wajah",
        nilai: faceVerifyEnabled ? "Aktif" : "Nonaktif",
      },
      {
        label: "Mode wajah",
        nilai: faceVerifyEnabled
          ? faceMode === "tolak"
            ? "Tolak scan"
            : "Tetap terima, tandai"
          : null,
      },
      {
        label: "Ambang wajah",
        nilai: faceVerifyEnabled ? String(faceThreshold) : null,
      },
    ]);
    if (!lanjut) return;
    setIpAllowlistBusy(true);
    isSubmittingRef.current = true;
    try {
      const saved = await saveScanSecurity({
        photoEnabled: scanPhotoEnabled,
        ipRestrictionEnabled: scanIpEnabled,
        entries,
        faceVerifyEnabled,
        faceMode,
        faceThreshold,
      });
      setScanPhotoEnabled(saved.photoEnabled);
      setFaceVerifyEnabled(saved.faceVerifyEnabled);
      setFaceMode(saved.faceMode);
      setFaceThreshold(saved.faceThreshold);
      setScanIpEnabled(saved.ipRestrictionEnabled);
      setIpAllowlist(saved.entries);
      setIpAllowlistDraft(saved.entries.join("\n"));
      setIpDeviceAddresses(saved.deviceAddresses);
      setIpAllowlistMessage(
        !saved.photoEnabled && !saved.ipRestrictionEnabled
          ? "Kedua fitur dimatikan. Absensi berjalan seperti biasa."
          : saved.ipRestrictionEnabled && saved.entries.length === 0
            ? "Tersimpan. Pembatasan IP aktif tetapi daftarnya masih kosong, jadi belum ada yang dibatasi."
            : "Pengaturan keamanan absensi tersimpan.",
      );
      triggerHaptic("success");
    } catch (error) {
      setIpAllowlistMessage(
        error instanceof Error
          ? error.message
          : "Pengaturan keamanan absensi gagal disimpan.",
      );
      triggerHaptic("error");
    } finally {
      isSubmittingRef.current = false;
      setIpAllowlistBusy(false);
    }
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-4 backdrop-blur-md">
      <div className="mb-3">
        <h3 className="text-sm font-bold text-white">Keamanan Absensi</h3>
        <p className="mt-0.5 text-xs text-slate-400">
          Dua fitur opsional. Selama mati, sakelar per role di Master Operator
          tidak berpengaruh apa pun.
        </p>
      </div>

      <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-3">
        <input
          type="checkbox"
          checked={scanPhotoEnabled}
          onChange={(event) => setScanPhotoEnabled(event.target.checked)}
          className="mt-0.5 size-4 shrink-0"
        />
        <span className="text-[11px] leading-5 text-slate-300">
          <strong className="text-white">Wajib foto bukti absensi</strong>
          <br />
          Setelah QR terbaca, terminal menahan sebentar dan memotret wajah serta
          latar orang yang absen.
        </span>
      </label>

      {scanPhotoEnabled ? (
        <div className="mt-2 space-y-3 rounded-2xl border border-white/10 bg-slate-950/40 p-3">
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={faceVerifyEnabled}
              onChange={(event) => setFaceVerifyEnabled(event.target.checked)}
              className="mt-0.5 size-4 shrink-0"
            />
            <span className="text-[11px] leading-5 text-slate-300">
              <strong className="text-white">
                Cocokkan wajah dengan pemilik kartu
              </strong>
              <br />
              Karyawan yang belum didaftarkan wajahnya tetap bisa absen.
            </span>
          </label>
          {faceVerifyEnabled ? (
            <>
              <div>
                <label
                  htmlFor="face-mode"
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Bila wajah tidak cocok
                </label>
                <select
                  id="face-mode"
                  value={faceMode}
                  onChange={(event) =>
                    setFaceMode(event.target.value as FaceMode)
                  }
                  className="mt-1 min-h-11 w-full rounded-xl border border-white/10 bg-slate-950 px-3 text-sm text-white"
                >
                  <option value="pantau">
                    Tetap terima, tandai untuk ditinjau
                  </option>
                  <option value="tolak">Tolak scan</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="face-threshold"
                  className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Ambang kemiripan ({faceThreshold.toFixed(2)})
                </label>
                <input
                  id="face-threshold"
                  type="range"
                  min={FACE_THRESHOLD_MIN}
                  max={FACE_THRESHOLD_MAX}
                  step={0.01}
                  value={faceThreshold}
                  onChange={(event) =>
                    setFaceThreshold(Number(event.target.value))
                  }
                  className="mt-1 min-h-11 w-full cursor-pointer"
                />
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      <label className="mt-2 flex items-start gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-3">
        <input
          type="checkbox"
          checked={scanIpEnabled}
          onChange={(event) => setScanIpEnabled(event.target.checked)}
          className="mt-0.5 size-4 shrink-0"
        />
        <span className="text-[11px] leading-5 text-slate-300">
          <strong className="text-white">Batasi alamat IP</strong>
          <br />
          Absensi hanya diterima dari alamat yang terdaftar di bawah.
        </span>
      </label>

      {scanIpEnabled ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Alamat IP yang diizinkan
            </p>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold ${
                ipAllowlist.length > 0
                  ? "border-sky-400/30 bg-sky-400/10 text-sky-200"
                  : "border-amber-400/30 bg-amber-400/10 text-amber-200"
              }`}
            >
              {ipAllowlist.length > 0
                ? `${ipAllowlist.length} entri`
                : "Belum membatasi"}
            </span>
          </div>
          <textarea
            aria-label="Daftar alamat IP yang diizinkan"
            value={ipAllowlistDraft}
            onChange={(event) => setIpAllowlistDraft(event.target.value)}
            rows={4}
            spellCheck={false}
            placeholder={"192.168.1.0/24\n10.10.0.7"}
            className="w-full rounded-xl border border-white/10 bg-slate-950 p-3 font-mono text-xs text-white outline-none focus:border-sky-400"
          />
          {ipDeviceAddresses.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {ipDeviceAddresses.map((address) => (
                <button
                  key={address}
                  type="button"
                  onClick={() =>
                    setIpAllowlistDraft((current) =>
                      current
                        .split(/[\n,;]/)
                        .map((item) => item.trim())
                        .filter(Boolean)
                        .includes(address)
                        ? current
                        : `${current.trim()}${current.trim() ? "\n" : ""}${address}`,
                    )
                  }
                  className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-3 py-1.5 font-mono text-[11px] font-bold text-sky-200"
                >
                  + {address}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {ipAllowlistMessage ? (
        <div className="mt-2 rounded-xl border border-sky-500/30 bg-sky-950/40 p-2.5 text-xs text-sky-200">
          {ipAllowlistMessage}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void handleSaveScanSecurity()}
        disabled={ipAllowlistBusy}
        className="mt-3 w-full rounded-xl bg-sky-700 py-2.5 text-xs font-black text-on-accent transition active:scale-95 disabled:opacity-60"
      >
        {ipAllowlistBusy ? "Menyimpan..." : "Simpan keamanan absensi"}
      </button>
    </div>
  );
}
