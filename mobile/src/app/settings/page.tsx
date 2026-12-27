"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { DatabaseBackupCard } from "@/components/DatabaseBackupCard";
import { LicenseCard } from "@/components/license/LicenseCard";
import { MailSettingsCard } from "@/components/MailSettingsCard";
import { MobileAppShell } from "@/components/MobileAppShell";
import { PasswordRecoveryCard } from "@/components/PasswordRecoveryCard";
import { PerangkatTerdaftarCard } from "@/components/PerangkatTerdaftarCard";
import { AutoAlfaCard } from "@/components/settings/AutoAlfaCard";
import { CompanyProfileCard } from "@/components/settings/CompanyProfileCard";
import { DatabaseConfigCard } from "@/components/settings/DatabaseConfigCard";
import { GeofenceSettingsCard } from "@/components/settings/GeofenceSettingsCard";
import { PengamananCanaryCard } from "@/components/settings/PengamananCanaryCard";
import { ScannerSafetyCard } from "@/components/settings/ScannerSafetyCard";
import { ScanSecurityCard } from "@/components/settings/ScanSecurityCard";
import { ThemeSettingsCard } from "@/components/ThemeSettingsCard";
import { TwoFactorCard } from "@/components/TwoFactorCard";
import { Icon } from "@/components/ui/Icon";
import { hasPermission } from "@/lib/auth/access";
import { triggerHaptic } from "@/lib/client/haptics";
import { useAuth } from "@/lib/context/AuthContext";
import { useConfirmDialog } from "@/lib/hooks/useConfirmDialog";
import { useOnlineStatus } from "@/lib/hooks/useOnlineStatus";
import type { DatabaseProvider } from "@/lib/validations/database-endpoint";

export default function SettingsPage() {
  const { user, isAuthenticated, isLoading: authLoading, logout } = useAuth();
  const { konfirmasi, dialogKonfirmasi } = useConfirmDialog();
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const canManageGeofence = Boolean(
    user?.isSuperadmin || hasPermission(user, "branding.manage"),
  );
  const canManageAutoAlfa = hasPermission(user, "settings.manage");
  const canManageCompanyProfile = hasPermission(user, "settings.manage");
  const canViewSync = hasPermission(user, "sync.view");
  const canTriggerAlfa = hasPermission(user, "alfa.trigger");
  const canSeeAutoAlfa = canManageAutoAlfa || canTriggerAlfa;

  const [saveMessage, setSaveMessage] = useState("");
  const [tursoProvider, setTursoProvider] = useState<DatabaseProvider>("turso");

  const handleNotify = useCallback((message: string, timeoutMs = 4000) => {
    setSaveMessage(message);
    setTimeout(() => setSaveMessage(""), timeoutMs);
  }, []);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [authLoading, isAuthenticated, router]);

  const handleLogout = async () => {
    triggerHaptic("warning");
    const setuju = await konfirmasi({
      title: "Keluar dari akun operator?",
      description: "Sesi operator Anda di perangkat ini akan diakhiri.",
      preserved:
        "Data lokal dan antrean sinkronisasi yang belum terkirim tetap aman.",
      confirmLabel: "Ya, keluar",
      tone: "warning",
    });
    if (setuju) {
      await logout();
      router.replace("/login");
    }
  };

  if (!user) return null;

  return (
    <MobileAppShell>
      <div className="flex flex-col gap-4">
        {/* Operator Profile Card */}
        <div className="rounded-3xl border border-white/15 bg-gradient-to-br from-slate-900 via-slate-900/90 to-sky-950/40 p-5 shadow-xl backdrop-blur-xl">
          <div className="flex items-center gap-3.5 mb-4">
            <div className="grid size-14 place-items-center rounded-2xl ikon-navy font-black text-xl shadow-lg">
              {user.nama_operator?.charAt(0)?.toUpperCase() || "O"}
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="text-base font-black text-white truncate">
                {user.nama_operator}
              </h2>
              <span className="text-xs font-semibold text-sky-300">
                {user.role} • {user.kode_operator}
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5">
                Username: @{user.username}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-3 text-xs text-slate-300 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Status Server:</span>
              <span
                className={isOnline ? "text-emerald-400" : "text-amber-400"}
              >
                {isOnline ? "Terhubung Online" : "Mode Offline"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Revisi Izin:</span>
              <span className="font-semibold text-white">
                v{user.permissionRevision}
              </span>
            </div>
          </div>
        </div>

        {/* Pilihan Tema Gelap/Terang */}
        <ThemeSettingsCard />

        {/* Global Toast Message */}
        {saveMessage && (
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/60 p-3 text-xs font-bold text-sky-200 shadow-lg">
            {saveMessage}
          </div>
        )}

        {/* Keamanan akun sendiri: tidak dijaga izin apa pun, karena setiap
            operator berhak mengamankan akunnya. */}
        <TwoFactorCard />
        <PasswordRecoveryCard />
        <LicenseCard />

        {/* Profil instansi, nama aplikasi, logo & TTD ID Card */}
        {canManageCompanyProfile ? <CompanyProfileCard /> : null}

        {/* Keamanan pemindai (backend menolak selain Superadmin) */}
        {user?.isSuperadmin ? <ScannerSafetyCard /> : null}

        {/* Email Sistem: satu-satunya jalur pengiriman link Lupa Password. */}
        {canManageAutoAlfa ? <MailSettingsCard /> : null}

        {/* Auto Generate Alfa (butuh izin settings.manage / alfa.trigger) */}
        {canSeeAutoAlfa ? (
          <AutoAlfaCard
            canManage={canManageAutoAlfa}
            canTrigger={canTriggerAlfa}
            onNotify={handleNotify}
          />
        ) : null}

        {/* Superadmin Turso Database Cloud Section */}
        {user?.isSuperadmin ? (
          <DatabaseConfigCard
            onProviderChange={setTursoProvider}
            onNotify={handleNotify}
          />
        ) : null}

        {user?.isSuperadmin ? (
          <DatabaseBackupCard provider={tursoProvider} />
        ) : null}

        {user?.isSuperadmin && tursoProvider !== "local_file" ? (
          <PerangkatTerdaftarCard />
        ) : null}

        {user?.isSuperadmin ? <PengamananCanaryCard /> : null}

        {/* Pusat Sinkronisasi Shortcut (izin sync.view) */}
        {canViewSync ? (
          <div className="rounded-3xl border border-sky-500/20 bg-gradient-to-br from-sky-950/30 via-slate-900/80 to-slate-900/90 p-4 backdrop-blur-md">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5">
                <div className="grid size-9 place-items-center rounded-xl bg-sky-500/20 text-sky-300">
                  <Icon name="sync" className="size-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Pusat Sinkronisasi Data
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Antrean outbox offline, riwayat push & snapshot
                  </p>
                </div>
              </div>
              <Link
                href="/sync"
                onClick={() => triggerHaptic("light")}
                className="rounded-xl bg-sky-700 px-3.5 py-1.5 text-xs font-black text-on-accent shadow-md hover:bg-sky-600 active:scale-95 transition"
              >
                Buka →
              </Link>
            </div>
          </div>
        ) : null}

        {/* Keamanan absensi: sakelar induk fitur + daftar IP */}
        {canManageGeofence ? <ScanSecurityCard /> : null}

        {/* GPS Geofencing Preferences */}
        <GeofenceSettingsCard
          canManage={canManageGeofence}
          onNotify={handleNotify}
        />

        {/* Hardware & App Information */}
        <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-4 backdrop-blur-md">
          <h3 className="text-sm font-bold text-white mb-2">
            Informasi Native
          </h3>
          <div className="rounded-2xl border border-white/5 bg-slate-950/60 p-3 text-xs text-slate-400 space-y-1.5">
            <div className="flex justify-between">
              <span>Runtime Core:</span>
              <span className="font-semibold text-sky-300">
                Tauri v2 Mobile
              </span>
            </div>
            <div className="flex justify-between">
              <span>Local Storage:</span>
              <span className="font-semibold text-white">
                Private SQLite rusqlite (WAL)
              </span>
            </div>
            <div className="flex justify-between">
              <span>Cloud Engine:</span>
              <span className="font-semibold text-white">
                Turso LibSQL Sync
              </span>
            </div>
            <div className="flex justify-between">
              <span>Haptic Feedback:</span>
              <span className="text-emerald-400">Aktif (Native Vibration)</span>
            </div>
          </div>
        </div>

        {/* Logout Button */}
        <button
          type="button"
          onClick={handleLogout}
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-sm font-black text-rose-300 active:scale-[0.98] transition hover:bg-rose-500/30"
        >
          <Icon name="logout" className="size-4" />
          <span>Keluar dari Akun</span>
        </button>
      </div>
      {dialogKonfirmasi}
    </MobileAppShell>
  );
}
