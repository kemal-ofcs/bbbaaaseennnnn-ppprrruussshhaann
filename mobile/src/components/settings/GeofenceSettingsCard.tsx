"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { konfirmasiData } from "@/components/ui/KonfirmasiData";
import { Sakelar } from "@/components/ui/Sakelar";
import {
  calculateDistanceMeters,
  getCurrentCoordinates,
} from "@/lib/client/geolocation";
import { triggerHaptic } from "@/lib/client/haptics";
import {
  type GeofenceSettings,
  getGeofenceSettings,
  saveGeofenceSettings,
} from "@/lib/gateways/geofence";
import { validateGeofenceSettings } from "@/lib/validations/geofence";

export interface GeofenceSettingsCardProps {
  canManage: boolean;
  onNotify: (message: string, timeoutMs?: number) => void;
}

export function GeofenceSettingsCard({
  canManage,
  onNotify,
}: GeofenceSettingsCardProps) {
  const isSubmittingRef = useRef(false);
  const [geofence, setGeofence] = useState<GeofenceSettings>({
    enabled: false,
    latitude: 0,
    longitude: 0,
    radiusMeter: 100,
  });
  const [geofenceLoading, setGeofenceLoading] = useState(true);
  const [geofenceBusy, setGeofenceBusy] = useState(false);
  const [currentDeviceCoords, setCurrentDeviceCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [localMessage, setLocalMessage] = useState("");

  const loadGeofence = useCallback(async (isCancelled: () => boolean) => {
    try {
      const settings = await getGeofenceSettings();
      if (!isCancelled()) setGeofence(settings);
    } catch {
      // Pengaturan geofence gagal dimuat: formulirnya tetap tampil dengan
      // nilai bawaan, dan penyimpanan berikutnya menulis ulang nilainya.
    } finally {
      if (!isCancelled()) setGeofenceLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canManage) {
      setGeofenceLoading(false);
      return;
    }
    let cancelled = false;
    void loadGeofence(() => cancelled);
    const onSyncCompleted = () => {
      void loadGeofence(() => cancelled);
    };
    window.addEventListener("sppg:sync-completed", onSyncCompleted);
    return () => {
      cancelled = true;
      window.removeEventListener("sppg:sync-completed", onSyncCompleted);
    };
  }, [canManage, loadGeofence]);

  const showMessage = (message: string, timeoutMs = 3000) => {
    setLocalMessage(message);
    onNotify(message, timeoutMs);
    setTimeout(() => setLocalMessage(""), timeoutMs);
  };

  const handleUseCurrentLocation = async () => {
    setGeofenceBusy(true);
    triggerHaptic("light");
    const coordinates = await getCurrentCoordinates();
    setGeofenceBusy(false);
    if (!coordinates) {
      triggerHaptic("error");
      showMessage(
        "Lokasi GPS tidak dapat dideteksi. Pastikan GPS/Location HP aktif dan izin lokasi diizinkan.",
        4000,
      );
      return;
    }
    setCurrentDeviceCoords({
      lat: coordinates.lat,
      lng: coordinates.lng,
    });
    setGeofence((curr) => ({
      ...curr,
      latitude: Number(coordinates.lat.toFixed(7)),
      longitude: Number(coordinates.lng.toFixed(7)),
    }));
    triggerHaptic("success");
    showMessage("Koordinat GPS HP berhasil dimasukkan ke form.", 3000);
  };

  const handleSaveGeofence = async () => {
    if (isSubmittingRef.current) return;
    const errors = validateGeofenceSettings(geofence);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      triggerHaptic("error");
      showMessage(firstError, 3000);
      return;
    }
    const lanjut = await konfirmasiData([
      { label: "Geofence", nilai: geofence.enabled ? "Aktif" : "Nonaktif" },
      { label: "Latitude", nilai: String(geofence.latitude) },
      { label: "Longitude", nilai: String(geofence.longitude) },
      { label: "Radius", nilai: `${geofence.radiusMeter} meter` },
    ]);
    if (!lanjut) return;
    setGeofenceBusy(true);
    triggerHaptic("light");
    isSubmittingRef.current = true;
    try {
      const saved = await saveGeofenceSettings(geofence);
      setGeofence(saved);
      triggerHaptic("success");
      showMessage(
        "Pengaturan Geofencing berhasil disimpan dan disinkronkan.",
        3000,
      );
    } catch (error) {
      triggerHaptic("error");
      showMessage(
        error instanceof Error ? error.message : "Gagal menyimpan geofencing.",
        3000,
      );
    } finally {
      isSubmittingRef.current = false;
      setGeofenceBusy(false);
    }
  };

  const handleToggleGeofence = async () => {
    if (isSubmittingRef.current) return;
    triggerHaptic("light");
    const sebelumnya = geofence;
    const updated = { ...geofence, enabled: !geofence.enabled };
    setGeofence(updated);
    isSubmittingRef.current = true;
    try {
      await saveGeofenceSettings(updated);
      triggerHaptic("success");
      showMessage(
        updated.enabled
          ? "Geofencing GPS diaktifkan."
          : "Geofencing GPS dinonaktifkan.",
        3000,
      );
    } catch (error) {
      setGeofence(sebelumnya);
      triggerHaptic("error");
      showMessage(
        error instanceof Error
          ? `Gagal menyimpan geofencing: ${error.message}`
          : "Gagal menyimpan pengaturan geofencing.",
        4000,
      );
    } finally {
      isSubmittingRef.current = false;
    }
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-4 backdrop-blur-md">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="text-sm font-bold text-white">
            GPS Geofencing Absensi
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Validasi radius lokasi scan terhadap titik koordinat kantor
          </p>
        </div>
        {canManage ? (
          <Sakelar
            checked={geofence.enabled}
            disabled={geofenceLoading}
            onChange={() => {
              void handleToggleGeofence();
            }}
            label="GPS Geofencing Absensi"
          />
        ) : (
          <span className="rounded-full border border-white/10 bg-slate-950 px-2.5 py-1 text-[10px] font-bold text-slate-500">
            Hanya Superadmin
          </span>
        )}
      </div>

      {localMessage ? (
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/40 p-2.5 text-xs text-sky-200 mb-3">
          {localMessage}
        </div>
      ) : null}

      {canManage ? (
        <div className="space-y-3 pt-1">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-slate-300">
              <span className="font-semibold">Latitude</span>
              <input
                type="number"
                step="any"
                min={-90}
                max={90}
                value={geofence.latitude}
                onChange={(e) =>
                  setGeofence((c) => ({
                    ...c,
                    latitude: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-400"
              />
            </label>
            <label className="space-y-1 text-xs text-slate-300">
              <span className="font-semibold">Longitude</span>
              <input
                type="number"
                step="any"
                min={-180}
                max={180}
                value={geofence.longitude}
                onChange={(e) =>
                  setGeofence((c) => ({
                    ...c,
                    longitude: Number(e.target.value),
                  }))
                }
                className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-400"
              />
            </label>
          </div>

          <div className="space-y-1.5 text-xs text-slate-300">
            <div className="flex justify-between items-center">
              <span className="font-semibold">Radius Kantor (meter)</span>
              <span className="font-mono font-bold text-sky-400">
                {geofence.radiusMeter}m
              </span>
            </div>
            <input
              type="number"
              aria-label="Radius kantor dalam meter"
              min={10}
              max={10000}
              value={geofence.radiusMeter}
              onChange={(e) =>
                setGeofence((c) => ({
                  ...c,
                  radiusMeter: Number(e.target.value),
                }))
              }
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-400"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[25, 50, 100, 250, 500].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    triggerHaptic("light");
                    setGeofence((c) => ({ ...c, radiusMeter: preset }));
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                    geofence.radiusMeter === preset
                      ? "bg-sky-700 text-on-accent shadow-sm"
                      : "border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]"
                  }`}
                >
                  {preset}m
                </button>
              ))}
            </div>
          </div>

          {currentDeviceCoords ? (
            <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-3 text-xs space-y-1">
              <div className="flex justify-between text-slate-400">
                <span>GPS HP Anda:</span>
                <span className="font-mono text-sky-300">
                  {currentDeviceCoords.lat.toFixed(5)},{" "}
                  {currentDeviceCoords.lng.toFixed(5)}
                </span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Jarak ke Titik Kantor:</span>
                <span className="font-mono font-bold text-white">
                  {calculateDistanceMeters(
                    currentDeviceCoords.lat,
                    currentDeviceCoords.lng,
                    geofence.latitude,
                    geofence.longitude,
                  )}{" "}
                  meter
                </span>
              </div>
              <div className="pt-1 flex justify-end">
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    calculateDistanceMeters(
                      currentDeviceCoords.lat,
                      currentDeviceCoords.lng,
                      geofence.latitude,
                      geofence.longitude,
                    ) <= geofence.radiusMeter
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                      : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                  }`}
                >
                  {calculateDistanceMeters(
                    currentDeviceCoords.lat,
                    currentDeviceCoords.lng,
                    geofence.latitude,
                    geofence.longitude,
                  ) <= geofence.radiusMeter
                    ? "Di Dalam Radius Kantor"
                    : "Di Luar Radius Kantor"}
                </span>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              disabled={geofenceBusy}
              onClick={handleUseCurrentLocation}
              className="w-full rounded-xl border border-white/10 bg-white/[0.05] py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 active:scale-95 transition disabled:opacity-50"
            >
              Ambil Lokasi GPS HP Ini
            </button>
            <button
              type="button"
              disabled={geofenceBusy}
              onClick={handleSaveGeofence}
              className="w-full rounded-xl bg-sky-700 py-2.5 text-xs font-black text-on-accent shadow-md hover:bg-sky-600 active:scale-95 transition disabled:opacity-50"
            >
              {geofenceBusy ? "Menyimpan..." : "Simpan Pengaturan Geofencing"}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-white/5 bg-slate-950/60 p-3 text-xs text-slate-400 space-y-1">
          <div className="flex justify-between">
            <span>Radius Validasi:</span>
            <span className="font-semibold text-white">
              {geofence.radiusMeter} meter
            </span>
          </div>
          <div className="flex justify-between">
            <span>Koordinat Kantor:</span>
            <span className="font-mono text-slate-300">
              {geofence.latitude.toFixed(5)}, {geofence.longitude.toFixed(5)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
