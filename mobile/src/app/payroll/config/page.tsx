"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MobileAppShell } from "@/components/MobileAppShell";
import {
  CONFIG_INPUT_CLASS,
  CONFIG_LABEL_CLASS,
  ConfigEmptyState,
  ConfigFormModal,
  ConfigRowActions,
  ConfigSkeletonList,
  ConfirmDeleteModal,
  FROZEN_RUN_NOTE,
  IDR,
  PayrollConfigHeader,
  todayLocal,
} from "@/components/payroll/ConfigShared";
import { PayrollNavTabs } from "@/components/payroll/PayrollNavTabs";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { Icon } from "@/components/ui/Icon";
import { konfirmasiData } from "@/components/ui/KonfirmasiData";
import { PilihCari } from "@/components/ui/PilihCari";
import { TabBar } from "@/components/ui/TabBar";
import { hasPermission } from "@/lib/auth/access";
import { triggerHaptic } from "@/lib/client/haptics";
import {
  type BasisPersen,
  DAILY_RATE_MAX,
  DAILY_RATE_MIN,
  PTKP_STATUSES,
  type SalaryType,
} from "@/lib/constants/payroll";
import { useAuth } from "@/lib/context/AuthContext";
import { getDaftarKaryawan } from "@/lib/gateways/employee";
import { ambilOrganisasi, type Cabang } from "@/lib/gateways/hris";
import {
  deletePayrollComponent,
  deleteSalaryConfig,
  getPayrollComponents,
  getSalaryConfigs,
  type PayrollComponentRow,
  type SalaryConfigRow,
  savePayrollComponent,
  saveSalaryConfig,
  saveSalaryConfigsBulk,
} from "@/lib/gateways/payroll";
import { tanggalTampil } from "@/lib/validations/tutup-buku";

/*
 * Konfigurasi penggajian untuk Mobile — padanan
 * `web-desktop/src/app/payroll/config/page.tsx`: rate gaji per jam tiap
 * karyawan dan komponen tunjangan/potongan, plus pintu ke tiga sub-halaman
 * aturan (lembur, PPh 21, BPJS).
 *
 * Penyimpanannya memakai command `desktop_*` dari modul `payroll_admin`
 * (SALINAN modul Desktop), yang menuntut `payroll.config.manage` — izin yang
 * sama dipakai gerbang halaman ini.
 */

const PTKP_OPTIONS = [
  { value: "TK/0", label: "TK/0 (Lajang 0 Tanggungan)" },
  { value: "TK/1", label: "TK/1 (Lajang 1 Tanggungan)" },
  { value: "TK/2", label: "TK/2 (Lajang 2 Tanggungan)" },
  { value: "TK/3", label: "TK/3 (Lajang 3 Tanggungan)" },
  { value: "K/0", label: "K/0 (Kawin 0 Tanggungan)" },
  { value: "K/1", label: "K/1 (Kawin 1 Tanggungan)" },
  { value: "K/2", label: "K/2 (Kawin 2 Tanggungan)" },
  { value: "K/3", label: "K/3 (Kawin 3 Tanggungan)" },
];

const RULE_LINKS = [
  {
    href: "/payroll/config/overtime-rules",
    title: "Jenjang Lembur PP 35/2021",
    subtitle: "Pengali Hari Kerja vs Hari Libur",
  },
  {
    href: "/payroll/config/tax-rules",
    title: "PPh 21 (TER & Pasal 17)",
    subtitle: "Tarif Efektif PMK 168/2023 & UU HPP",
  },
  {
    href: "/payroll/config/bpjs-rules",
    title: "Aturan Iuran BPJS",
    subtitle: "JHT, JP, JKK, JKM, BPJS Kesehatan",
  },
];

interface SalaryDraft {
  id: string;
  id_karyawan: string;
  salary_type: SalaryType;
  /** Tarif per jam untuk HOURLY, tarif harian untuk FLAT_DAILY. */
  rate: string;
  ptkp_status: string;
  effective_date: string;
}

interface BulkDraft {
  salary_type: SalaryType;
  rate: string;
  ptkp_status: string;
  effective_date: string;
  jenis_personil: string;
  divisi: string;
  id_cabang: string;
  only_missing: boolean;
}

interface ComponentDraft {
  id: string;
  name: string;
  category: "ALLOWANCE" | "DEDUCTION";
  calc_type: "FIXED" | "PERCENTAGE";
  value: string;
  applies_to: string;
  is_active: number;
  /** 1 = tunjangan tetap, ikut dasar BPJS (v45). */
  dasar_bpjs: number;
  /** Dasar hitung persentase: BASIC | GROSS (v48). */
  basis_persen: BasisPersen;
}

type DeleteTarget =
  | { kind: "salary"; id: string; label: string }
  | { kind: "component"; id: string; label: string };

export default function MobilePayrollConfigPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const canManage = hasPermission(user, "payroll.config.manage");

  const [activeTab, setActiveTab] = useState<"salary" | "components">("salary");
  const [salaryConfigs, setSalaryConfigs] = useState<SalaryConfigRow[]>([]);
  const [components, setComponents] = useState<PayrollComponentRow[]>([]);
  const [employees, setEmployees] = useState<Record<string, unknown>[]>([]);
  const [branches, setBranches] = useState<Cabang[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [salaryDraft, setSalaryDraft] = useState<SalaryDraft | null>(null);
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [componentDraft, setComponentDraft] = useState<ComponentDraft | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isSubmittingRef = useRef(false);
  const [bulkDraft, setBulkDraft] = useState<BulkDraft | null>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      router.replace("/login");
      return;
    }
    // Sama seperti Web: tanpa izin kelola, kembali ke dashboard Payroll.
    if (!hasPermission(user, "payroll.config.manage")) {
      router.replace("/payroll");
    }
  }, [authLoading, isAuthenticated, user, router]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [configs, comps, empList, orgData] = await Promise.all([
        getSalaryConfigs(),
        getPayrollComponents(),
        getDaftarKaryawan(),
        ambilOrganisasi().catch(() => null),
      ]);
      setSalaryConfigs(configs);
      setComponents(comps);
      setEmployees(empList);
      if (orgData?.cabang) setBranches(orgData.cabang);
    } catch (err) {
      if (!silent) {
        setFeedback({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : "Gagal memuat konfigurasi penggajian.",
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated && canManage) void loadData();
  }, [isAuthenticated, canManage, loadData]);

  useEffect(() => {
    const onSyncCompleted = () => {
      void loadData(true);
    };
    window.addEventListener("sppg:sync-completed", onSyncCompleted);
    return () => {
      window.removeEventListener("sppg:sync-completed", onSyncCompleted);
    };
  }, [loadData]);

  const employeeNames = useMemo(() => {
    const map = new Map<string, { nama: string; divisi: string }>();
    for (const emp of employees) {
      map.set(String(emp.id_unik), {
        nama: String(emp.nama ?? ""),
        divisi: emp.divisi ? String(emp.divisi) : "",
      });
    }
    return map;
  }, [employees]);

  const today = todayLocal();

  const filteredConfigs = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return salaryConfigs;
    return salaryConfigs.filter((cfg) => {
      const nama = employeeNames.get(cfg.id_karyawan)?.nama ?? "";
      return (
        nama.toLowerCase().includes(keyword) ||
        cfg.id_karyawan.toLowerCase().includes(keyword)
      );
    });
  }, [salaryConfigs, search, employeeNames]);

  const pickerEmployees = useMemo(() => {
    const keyword = employeeFilter.trim().toLowerCase();
    if (!keyword) return employees;
    return employees.filter(
      (emp) =>
        String(emp.nama ?? "")
          .toLowerCase()
          .includes(keyword) ||
        String(emp.id_unik ?? "")
          .toLowerCase()
          .includes(keyword),
    );
  }, [employees, employeeFilter]);

  const openNewSalary = () => {
    triggerHaptic("light");
    setFormError(null);
    setEmployeeFilter("");
    setSalaryDraft({
      id: "",
      id_karyawan: "",
      salary_type: "HOURLY",
      rate: "25000",
      ptkp_status: "TK/0",
      effective_date: today,
    });
  };

  const openEditSalary = (cfg: SalaryConfigRow) => {
    setFormError(null);
    setEmployeeFilter("");
    const isFlat = cfg.salary_type === "FLAT_DAILY";
    setSalaryDraft({
      id: cfg.id,
      id_karyawan: cfg.id_karyawan,
      salary_type: isFlat ? "FLAT_DAILY" : "HOURLY",
      rate: String(isFlat ? cfg.daily_rate : cfg.rate_per_hour),
      ptkp_status: cfg.ptkp_status || "TK/0",
      effective_date: cfg.effective_date,
    });
  };

  const activeEmployees = useMemo(
    () =>
      employees.filter(
        (emp) => String(emp.status_aktif ?? "Aktif") === "Aktif",
      ),
    [employees],
  );
  const divisions = useMemo(
    () =>
      [
        ...new Set(
          activeEmployees
            .map((emp) => String(emp.divisi ?? "").trim())
            .filter(Boolean),
        ),
      ].sort(),
    [activeEmployees],
  );
  const personnelTypes = useMemo(
    () =>
      [
        ...new Set(
          activeEmployees
            .map((emp) => String(emp.jenis_personil ?? "").trim())
            .filter(Boolean),
        ),
      ].sort(),
    [activeEmployees],
  );
  const configuredIds = useMemo(
    () => new Set(salaryConfigs.map((cfg) => cfg.id_karyawan)),
    [salaryConfigs],
  );
  const bulkMatchedEmployees = useMemo(() => {
    if (!bulkDraft) return activeEmployees;
    return activeEmployees.filter((emp) => {
      if (
        bulkDraft.jenis_personil &&
        String(emp.jenis_personil ?? "")
          .trim()
          .toLowerCase() !== bulkDraft.jenis_personil.toLowerCase()
      ) {
        return false;
      }
      if (
        bulkDraft.divisi &&
        String(emp.divisi ?? "").trim() !== bulkDraft.divisi
      ) {
        return false;
      }
      if (
        bulkDraft.id_cabang &&
        String(emp.id_cabang ?? "").trim() !== bulkDraft.id_cabang
      ) {
        return false;
      }
      return true;
    });
  }, [activeEmployees, bulkDraft]);
  const bulkTargetCount = useMemo(() => {
    if (!bulkDraft) return 0;
    return bulkDraft.only_missing
      ? bulkMatchedEmployees.filter(
          (emp) => !configuredIds.has(String(emp.id_unik)),
        ).length
      : bulkMatchedEmployees.length;
  }, [bulkDraft, bulkMatchedEmployees, configuredIds]);

  const openBulk = () => {
    triggerHaptic("light");
    setFormError(null);
    setBulkDraft({
      salary_type: "HOURLY",
      rate: "25000",
      ptkp_status: "",
      effective_date: today,
      jenis_personil: "",
      divisi: "",
      id_cabang: "",
      only_missing: true,
    });
  };

  const submitBulk = async () => {
    if (!bulkDraft || isSubmittingRef.current) return;
    const rate = Number(bulkDraft.rate);
    const isFlat = bulkDraft.salary_type === "FLAT_DAILY";
    if (
      isFlat &&
      (!Number.isInteger(rate) ||
        rate < DAILY_RATE_MIN ||
        rate > DAILY_RATE_MAX)
    ) {
      setFormError(
        `Tarif harian harus bilangan bulat antara ${IDR.format(DAILY_RATE_MIN)} dan ${IDR.format(DAILY_RATE_MAX)}.`,
      );
      return;
    }
    if (!isFlat && (!Number.isInteger(rate) || rate < 0)) {
      setFormError("Tarif per jam harus bilangan bulat 0 atau lebih.");
      return;
    }
    if (bulkMatchedEmployees.length === 0) {
      setFormError("Tidak ada karyawan aktif pada cakupan ini.");
      return;
    }
    const branchName =
      branches.find((b) => b.id_cabang === bulkDraft.id_cabang)?.nama ??
      bulkDraft.id_cabang;
    const scopeParts = [
      bulkDraft.jenis_personil ? `Jenis: ${bulkDraft.jenis_personil}` : "",
      bulkDraft.divisi ? `Divisi: ${bulkDraft.divisi}` : "",
      bulkDraft.id_cabang ? `Cabang: ${branchName}` : "",
    ].filter(Boolean);
    const lanjut = await konfirmasiData([
      { label: "Tindakan", nilai: "Tambah massal rate karyawan" },
      {
        label: "Cakupan",
        nilai:
          scopeParts.length > 0
            ? scopeParts.join(" · ")
            : "Semua karyawan aktif",
      },
      {
        label: "Skema",
        nilai: isFlat ? "Gaji harian tetap" : "Per jam + lembur",
      },
      {
        label: "Tarif",
        nilai: `${IDR.format(rate)}/${isFlat ? "hari" : "jam"}`,
      },
      {
        label: "Status PTKP",
        nilai:
          bulkDraft.ptkp_status || "Pertahankan PTKP terakhir (bawaan TK/0)",
      },
      {
        label: "Mode",
        nilai: bulkDraft.only_missing
          ? "Hanya yang belum punya rate"
          : "Timpa yang sudah punya rate",
      },
      {
        label: "Berlaku mulai",
        nilai: tanggalTampil(bulkDraft.effective_date),
      },
    ]);
    if (!lanjut) return;
    isSubmittingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      const res = await saveSalaryConfigsBulk({
        salary_type: bulkDraft.salary_type,
        rate_per_hour: isFlat ? 0 : rate,
        daily_rate: isFlat ? rate : 0,
        ptkp_status: bulkDraft.ptkp_status,
        effective_date: bulkDraft.effective_date,
        jenis_personil: bulkDraft.jenis_personil || null,
        divisi: bulkDraft.divisi || null,
        id_cabang: bulkDraft.id_cabang || null,
        overwrite_existing: !bulkDraft.only_missing,
      });
      triggerHaptic("success");
      setBulkDraft(null);
      setFeedback({
        type: "success",
        message:
          res.total_applied > 0
            ? `Rate gaji diterapkan ke ${res.total_applied} karyawan${res.total_skipped > 0 ? ` (${res.total_skipped} dilewati)` : ""}.`
            : `Semua ${res.total_skipped} karyawan pada cakupan ini sudah punya rate gaji.`,
      });
      await loadData(true);
    } catch (err) {
      triggerHaptic("error");
      setFormError(
        err instanceof Error
          ? err.message
          : "Gagal menerapkan rate gaji massal.",
      );
    } finally {
      isSubmittingRef.current = false;
      setSaving(false);
    }
  };

  const submitSalary = async () => {
    if (!salaryDraft || isSubmittingRef.current) return;
    const rate = Number(salaryDraft.rate);
    const isFlat = salaryDraft.salary_type === "FLAT_DAILY";
    if (!salaryDraft.id_karyawan) {
      setFormError("Pilih karyawan terlebih dahulu.");
      return;
    }
    // Rust menyimpan tarif sebagai i64: angka pecahan akan ditolak saat
    // deserialisasi dengan pesan yang tidak bisa dipahami pengguna.
    if (
      isFlat &&
      (!Number.isInteger(rate) ||
        rate < DAILY_RATE_MIN ||
        rate > DAILY_RATE_MAX)
    ) {
      setFormError(
        `Tarif harian harus bilangan bulat antara ${IDR.format(DAILY_RATE_MIN)} dan ${IDR.format(DAILY_RATE_MAX)}.`,
      );
      return;
    }
    if (!isFlat && (!Number.isInteger(rate) || rate <= 0)) {
      setFormError("Rate per jam harus bilangan bulat lebih dari 0.");
      return;
    }
    if (!salaryDraft.effective_date) {
      setFormError("Tanggal berlaku wajib diisi.");
      return;
    }
    // Rate unik per (karyawan, tanggal berlaku). Backend menimpa baris lama
    // lewat ON CONFLICT tetapi tetap mengantrekan sinkronisasi dengan id BARU,
    // sehingga cloud dan perangkat bisa memegang id berbeda untuk rate yang
    // sama. Memakai ulang id baris yang sudah ada menghindari itu.
    const existing = salaryDraft.id
      ? null
      : salaryConfigs.find(
          (cfg) =>
            cfg.id_karyawan === salaryDraft.id_karyawan &&
            cfg.effective_date === salaryDraft.effective_date,
        );
    const lanjut = await konfirmasiData([
      {
        label: "Karyawan",
        nilai:
          employeeNames.get(salaryDraft.id_karyawan)?.nama ??
          salaryDraft.id_karyawan,
      },
      { label: "Skema", nilai: isFlat ? "Gaji harian tetap" : "Per jam" },
      {
        label: "Tarif",
        nilai: `${IDR.format(rate)}/${isFlat ? "hari" : "jam"}`,
      },
      { label: "Status PTKP", nilai: salaryDraft.ptkp_status },
      {
        label: "Berlaku mulai",
        nilai: tanggalTampil(salaryDraft.effective_date),
      },
    ]);
    if (!lanjut) return;
    isSubmittingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await saveSalaryConfig({
        id: existing?.id ?? salaryDraft.id,
        id_karyawan: salaryDraft.id_karyawan,
        salary_type: salaryDraft.salary_type,
        rate_per_hour: isFlat ? 0 : rate,
        daily_rate: isFlat ? rate : 0,
        ptkp_status: salaryDraft.ptkp_status,
        effective_date: salaryDraft.effective_date,
      });
      triggerHaptic("success");
      setSalaryDraft(null);
      setFeedback({
        type: "success",
        message: existing
          ? "Rate pada tanggal berlaku yang sama sudah ada dan telah diperbarui."
          : "Rate gaji karyawan berhasil disimpan.",
      });
      await loadData(true);
    } catch (err) {
      triggerHaptic("error");
      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan rate gaji.",
      );
    } finally {
      isSubmittingRef.current = false;
      setSaving(false);
    }
  };

  const openNewComponent = () => {
    triggerHaptic("light");
    setFormError(null);
    setComponentDraft({
      id: "",
      name: "",
      category: "ALLOWANCE",
      calc_type: "FIXED",
      value: "0",
      applies_to: "ALL",
      is_active: 1,
      dasar_bpjs: 0,
      basis_persen: "BASIC",
    });
  };

  const openEditComponent = (comp: PayrollComponentRow) => {
    setFormError(null);
    setComponentDraft({
      id: comp.id,
      name: comp.name,
      category: comp.category,
      calc_type: comp.calc_type,
      value: String(comp.default_value),
      applies_to: comp.applies_to || "ALL",
      is_active: comp.is_active,
      dasar_bpjs: comp.dasar_bpjs === 1 ? 1 : 0,
      basis_persen: comp.basis_persen === "GROSS" ? "GROSS" : "BASIC",
    });
  };

  const submitComponent = async () => {
    if (!componentDraft || isSubmittingRef.current) return;
    const name = componentDraft.name.trim();
    const value = Number(componentDraft.value);
    if (!name) {
      setFormError("Nama komponen wajib diisi.");
      return;
    }
    if (
      componentDraft.value.trim() === "" ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      setFormError("Nilai komponen harus angka 0 atau lebih.");
      return;
    }
    if (componentDraft.calc_type === "PERCENTAGE" && value > 100) {
      setFormError("Persentase tidak boleh melebihi 100%.");
      return;
    }
    const lanjut = await konfirmasiData([
      { label: "Nama komponen", nilai: name },
      {
        label: "Kategori",
        nilai:
          componentDraft.category === "ALLOWANCE" ? "Tunjangan" : "Potongan",
      },
      {
        label: "Nilai",
        nilai:
          componentDraft.calc_type === "FIXED"
            ? IDR.format(value)
            : `${value}% (${componentDraft.basis_persen === "GROSS" ? "Total Bruto" : "Gaji Pokok"})`,
      },
      {
        label: "Penerima",
        nilai:
          componentDraft.applies_to === "ALL"
            ? "Semua karyawan"
            : (employeeNames.get(componentDraft.applies_to)?.nama ??
              componentDraft.applies_to),
      },
      ...(componentDraft.category === "ALLOWANCE"
        ? [
            {
              label: "Dasar BPJS",
              nilai:
                componentDraft.dasar_bpjs === 1
                  ? "Ya, tunjangan tetap"
                  : "Tidak",
            },
          ]
        : []),
    ]);
    if (!lanjut) return;
    isSubmittingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      await savePayrollComponent({
        id: componentDraft.id,
        name,
        category: componentDraft.category,
        calc_type: componentDraft.calc_type,
        default_value: value,
        applies_to: componentDraft.applies_to,
        is_active: componentDraft.is_active,
        dasar_bpjs:
          componentDraft.category === "ALLOWANCE"
            ? componentDraft.dasar_bpjs
            : 0,
        basis_persen:
          componentDraft.calc_type === "PERCENTAGE"
            ? componentDraft.basis_persen
            : "BASIC",
      });
      triggerHaptic("success");
      setComponentDraft(null);
      setFeedback({
        type: "success",
        message: "Komponen payroll berhasil disimpan.",
      });
      await loadData(true);
    } catch (err) {
      triggerHaptic("error");
      setFormError(
        err instanceof Error ? err.message : "Gagal menyimpan komponen.",
      );
    } finally {
      isSubmittingRef.current = false;
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setSaving(true);
    try {
      if (deleteTarget.kind === "salary") {
        await deleteSalaryConfig(deleteTarget.id);
      } else {
        await deletePayrollComponent(deleteTarget.id);
      }
      triggerHaptic("success");
      setFeedback({
        type: "success",
        message: `${deleteTarget.label} berhasil dihapus.`,
      });
      await loadData(true);
    } catch (err) {
      triggerHaptic("error");
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Gagal menghapus data.",
      });
    } finally {
      setDeleteTarget(null);
      isSubmittingRef.current = false;
      setSaving(false);
    }
  };

  if (authLoading || !isAuthenticated || !canManage) {
    return <div className="min-h-dvh bg-slate-950" />;
  }

  const isEditingSalary = Boolean(salaryDraft?.id);

  return (
    <MobileAppShell>
      <div className="flex flex-col gap-4 text-slate-100">
        <PayrollNavTabs active="config" modeMobile />
        <PayrollConfigHeader
          title="Konfigurasi Penggajian"
          subtitle="Rate gaji per jam, komponen, dan aturan tarif"
          backHref="/payroll"
          backLabel="Kembali ke Payroll"
          loading={loading}
          onReload={() => void loadData()}
        />

        {feedback ? (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.message}
            onClose={() => setFeedback(null)}
          />
        ) : null}

        <nav aria-label="Aturan tarif payroll" className="flex flex-col gap-2">
          {RULE_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => triggerHaptic("light")}
              className="flex min-h-14 items-center justify-between gap-2 rounded-2xl border border-white/10 bg-slate-900/80 px-3.5 py-2.5 transition active:scale-[0.98]"
            >
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-slate-100">
                  {link.title}
                </span>
                <span className="block truncate text-[10px] text-slate-500">
                  {link.subtitle}
                </span>
              </span>
              <Icon
                name="chevron-right"
                className="size-4 shrink-0 text-slate-500"
              />
            </Link>
          ))}
        </nav>

        <TabBar
          ariaLabel="Bagian konfigurasi gaji"
          idPrefix="konfigurasi-gaji"
          panelId="panel-konfigurasi-gaji"
          value={activeTab}
          onChange={setActiveTab}
          tabs={[
            { id: "salary", label: `Rate Gaji (${salaryConfigs.length})` },
            { id: "components", label: `Komponen (${components.length})` },
          ]}
        />

        {activeTab === "salary" ? (
          <div className="flex flex-col gap-3">
            <div className="flex gap-2">
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nama / ID karyawan"
                aria-label="Cari rate gaji berdasarkan nama atau ID karyawan"
                className={CONFIG_INPUT_CLASS}
              />
              <button
                id="bulk-salary-button"
                type="button"
                onClick={openBulk}
                aria-label="Tambah massal rate gaji karyawan"
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-amber-500/40 bg-slate-900 text-amber-200 transition active:scale-95"
              >
                <Icon name="users" className="size-5" />
              </button>
              <button
                type="button"
                onClick={openNewSalary}
                aria-label="Atur rate gaji karyawan"
                className="grid size-11 shrink-0 place-items-center rounded-xl bg-sky-700 text-on-accent shadow-lg transition hover:bg-sky-600 active:scale-95"
              >
                <Icon name="plus" className="size-5" />
              </button>
            </div>

            {loading ? (
              <ConfigSkeletonList />
            ) : filteredConfigs.length === 0 ? (
              <ConfigEmptyState>
                {search
                  ? "Tidak ada rate gaji yang cocok dengan pencarian."
                  : "Belum ada rate gaji karyawan yang diatur."}
              </ConfigEmptyState>
            ) : (
              <ul className="flex flex-col gap-2">
                {filteredConfigs.map((cfg) => {
                  const emp = employeeNames.get(cfg.id_karyawan);
                  const label = emp?.nama || cfg.id_karyawan;
                  return (
                    <li
                      key={cfg.id}
                      className="rounded-2xl border border-white/10 bg-slate-900/80 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white">
                            {label}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {cfg.id_karyawan}
                            {emp?.divisi ? ` · ${emp.divisi}` : ""}
                          </p>
                        </div>
                        {cfg.salary_type === "FLAT_DAILY" ? (
                          <p className="shrink-0 font-mono text-sm font-black text-amber-200">
                            {IDR.format(cfg.daily_rate)}
                            <span className="text-[10px] font-semibold text-slate-500">
                              /hari
                            </span>
                          </p>
                        ) : (
                          <p className="shrink-0 font-mono text-sm font-black text-sky-300">
                            {IDR.format(cfg.rate_per_hour)}
                            <span className="text-[10px] font-semibold text-slate-500">
                              /jam
                            </span>
                          </p>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        {cfg.salary_type === "FLAT_DAILY" ? (
                          <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-200">
                            Harian tetap
                          </span>
                        ) : null}
                        <span className="rounded-md border border-white/10 bg-slate-950/60 px-2 py-0.5 font-bold text-slate-300">
                          PTKP {cfg.ptkp_status || "-"}
                        </span>
                        <span className="rounded-md border border-white/10 bg-slate-950/60 px-2 py-0.5 font-mono text-slate-400">
                          Berlaku {cfg.effective_date}
                        </span>
                        {cfg.effective_date > today ? (
                          <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-bold text-amber-300">
                            Mendatang
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <p className="truncate text-[10px] text-slate-500">
                          Diatur {cfg.created_by || "-"}
                        </p>
                        <ConfigRowActions
                          deleteLabel={`Hapus rate gaji ${label}`}
                          onEdit={() => openEditSalary(cfg)}
                          onDelete={() =>
                            setDeleteTarget({
                              kind: "salary",
                              id: cfg.id,
                              label: `Rate gaji ${label} (berlaku ${cfg.effective_date})`,
                            })
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] leading-4 text-slate-500">
                Tunjangan &amp; potongan tambahan per periode payroll.
              </p>
              <button
                type="button"
                onClick={openNewComponent}
                className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-sky-700 px-3 text-xs font-black text-on-accent shadow-lg transition hover:bg-sky-600 active:scale-95"
              >
                <Icon name="plus" className="size-4" />
                Tambah
              </button>
            </div>

            {loading ? (
              <ConfigSkeletonList />
            ) : components.length === 0 ? (
              <ConfigEmptyState>
                Belum ada komponen tunjangan atau potongan.
              </ConfigEmptyState>
            ) : (
              <ul className="flex flex-col gap-2">
                {components.map((comp) => {
                  const isAllowance = comp.category === "ALLOWANCE";
                  const recipient =
                    comp.applies_to === "ALL"
                      ? "Semua karyawan"
                      : employeeNames.get(comp.applies_to)?.nama ||
                        comp.applies_to;
                  return (
                    <li
                      key={comp.id}
                      className="rounded-2xl border border-white/10 bg-slate-900/80 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-white">
                            {comp.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {recipient}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 font-mono text-sm font-black ${
                            isAllowance ? "text-emerald-300" : "text-rose-300"
                          }`}
                        >
                          {isAllowance ? "+" : "−"}
                          {comp.calc_type === "FIXED"
                            ? IDR.format(comp.default_value)
                            : `${comp.default_value}%`}
                        </p>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span
                            className={`rounded-md border px-2 py-0.5 font-bold ${
                              isAllowance
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                                : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                            }`}
                          >
                            {isAllowance ? "Tunjangan" : "Potongan"}
                          </span>
                          <span className="rounded-md border border-white/10 bg-slate-950/60 px-2 py-0.5 text-slate-400">
                            {comp.calc_type === "FIXED"
                              ? "Nominal tetap"
                              : comp.basis_persen === "GROSS"
                                ? "% total bruto"
                                : "% gaji pokok"}
                          </span>
                          {comp.is_active === 0 ? (
                            <span className="rounded-md border border-white/15 bg-slate-500/15 px-2 py-0.5 font-bold text-slate-400">
                              Nonaktif
                            </span>
                          ) : null}
                        </div>
                        <ConfigRowActions
                          deleteLabel={`Hapus komponen ${comp.name}`}
                          onEdit={() => openEditComponent(comp)}
                          onDelete={() =>
                            setDeleteTarget({
                              kind: "component",
                              id: comp.id,
                              label: `Komponen "${comp.name}"`,
                            })
                          }
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <ConfigFormModal
        isOpen={Boolean(salaryDraft)}
        title={isEditingSalary ? "Ubah Rate Gaji" : "Atur Rate Gaji Karyawan"}
        titleId="payroll-salary-config-title"
        error={formError}
        saving={saving}
        submitLabel="Simpan Rate"
        onDismissError={() => setFormError(null)}
        onClose={() => setSalaryDraft(null)}
        onSubmit={() => void submitSalary()}
      >
        {salaryDraft ? (
          <>
            {isEditingSalary ? (
              <div className="rounded-xl border border-white/10 bg-slate-950/60 p-3">
                <p className="text-[11px] text-slate-500">Karyawan</p>
                <p className="text-sm font-bold text-white">
                  {employeeNames.get(salaryDraft.id_karyawan)?.nama ||
                    salaryDraft.id_karyawan}
                </p>
                <p className="mt-1.5 text-[10px] leading-4 text-slate-400">
                  Karyawan dan tanggal berlaku dikunci. Untuk mengubah
                  tanggalnya, tambahkan rate baru — rate lama tetap tersimpan
                  sebagai riwayat.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="salary-employee-filter"
                  className="text-[11px] font-semibold text-slate-400"
                >
                  Karyawan
                </label>
                <input
                  id="salary-employee-filter"
                  type="search"
                  value={employeeFilter}
                  onChange={(event) => setEmployeeFilter(event.target.value)}
                  placeholder="Saring nama / ID..."
                  className={CONFIG_INPUT_CLASS}
                />
                <PilihCari
                  value={salaryDraft.id_karyawan}
                  onChange={(event) =>
                    setSalaryDraft((prev) =>
                      prev
                        ? { ...prev, id_karyawan: event.target.value }
                        : prev,
                    )
                  }
                  required
                  aria-label="Pilih karyawan"
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="">
                    -- Pilih karyawan ({pickerEmployees.length}) --
                  </option>
                  {pickerEmployees.map((emp) => (
                    <option
                      key={String(emp.id_unik)}
                      value={String(emp.id_unik)}
                    >
                      {String(emp.nama)} ·{" "}
                      {emp.divisi ? String(emp.divisi) : "Divisi -"}
                    </option>
                  ))}
                </PilihCari>
              </div>
            )}

            <div>
              <label htmlFor="salary-type" className={CONFIG_LABEL_CLASS}>
                Skema gaji
              </label>
              <select
                id="salary-type"
                value={salaryDraft.salary_type}
                onChange={(event) => {
                  const salaryType = event.target.value as SalaryType;
                  setSalaryDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          salary_type: salaryType,
                          rate:
                            salaryType === "FLAT_DAILY" ? "150000" : "25000",
                        }
                      : prev,
                  );
                }}
                className={CONFIG_INPUT_CLASS}
              >
                <option value="HOURLY">Per jam + lembur</option>
                <option value="FLAT_DAILY">Harian tetap (tanpa lembur)</option>
              </select>
              {salaryDraft.salary_type === "FLAT_DAILY" ? (
                <p className="mt-1 text-[10px] leading-4 text-slate-400">
                  Dibayar per tanggal Hadir, berapa pun jamnya. Lembur, BPJS,
                  PPh 21, dan komponen umum tidak dihitung; komponen khusus
                  karyawan ini tetap berlaku.
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label htmlFor="salary-rate" className={CONFIG_LABEL_CLASS}>
                  {salaryDraft.salary_type === "FLAT_DAILY"
                    ? "Tarif (Rp/hari)"
                    : "Rate pokok (Rp/jam)"}
                </label>
                <input
                  id="salary-rate"
                  type="number"
                  inputMode="numeric"
                  min={
                    salaryDraft.salary_type === "FLAT_DAILY"
                      ? DAILY_RATE_MIN
                      : 1
                  }
                  step={1}
                  value={salaryDraft.rate}
                  onChange={(event) =>
                    setSalaryDraft((prev) =>
                      prev ? { ...prev, rate: event.target.value } : prev,
                    )
                  }
                  required
                  className={`${CONFIG_INPUT_CLASS} font-mono`}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="salary-ptkp" className={CONFIG_LABEL_CLASS}>
                  Status PTKP
                </label>
                <PilihCari
                  id="salary-ptkp"
                  value={salaryDraft.ptkp_status}
                  onChange={(event) =>
                    setSalaryDraft((prev) =>
                      prev
                        ? { ...prev, ptkp_status: event.target.value }
                        : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  {PTKP_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </PilihCari>
              </div>
            </div>

            <div>
              <label
                htmlFor="salary-effective-date"
                className={CONFIG_LABEL_CLASS}
              >
                Tanggal berlaku
              </label>
              <input
                id="salary-effective-date"
                type="date"
                value={salaryDraft.effective_date}
                onChange={(event) =>
                  setSalaryDraft((prev) =>
                    prev
                      ? { ...prev, effective_date: event.target.value }
                      : prev,
                  )
                }
                disabled={isEditingSalary}
                required
                className={`${CONFIG_INPUT_CLASS} font-mono`}
              />
            </div>
          </>
        ) : null}
      </ConfigFormModal>

      <ConfigFormModal
        isOpen={Boolean(bulkDraft)}
        title="Tambah Massal Rate Karyawan"
        titleId="payroll-bulk-salary-title"
        error={formError}
        saving={saving}
        submitLabel={`Terapkan ke ${bulkTargetCount} karyawan`}
        onDismissError={() => setFormError(null)}
        onClose={() => setBulkDraft(null)}
        onSubmit={() => void submitBulk()}
      >
        {bulkDraft ? (
          <>
            <p className="text-[11px] leading-4 text-slate-400">
              Terapkan tarif per jam atau harian tetap ke banyak karyawan aktif
              sekaligus. Bawaan hanya mengisi karyawan yang belum punya rate.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label htmlFor="bulk-jenis" className={CONFIG_LABEL_CLASS}>
                  Jenis personil
                </label>
                <select
                  id="bulk-jenis"
                  value={bulkDraft.jenis_personil}
                  onChange={(event) =>
                    setBulkDraft((prev) =>
                      prev
                        ? { ...prev, jenis_personil: event.target.value }
                        : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="">Semua jenis</option>
                  {personnelTypes.map((jenis) => (
                    <option key={jenis} value={jenis}>
                      {jenis}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label htmlFor="bulk-scope" className={CONFIG_LABEL_CLASS}>
                  Divisi
                </label>
                <PilihCari
                  id="bulk-scope"
                  value={bulkDraft.divisi}
                  onChange={(event) =>
                    setBulkDraft((prev) =>
                      prev ? { ...prev, divisi: event.target.value } : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="">Semua divisi</option>
                  {divisions.map((divisi) => (
                    <option key={divisi} value={divisi}>
                      {divisi}
                    </option>
                  ))}
                </PilihCari>
              </div>
            </div>
            {branches.length > 0 ? (
              <div>
                <label htmlFor="bulk-cabang" className={CONFIG_LABEL_CLASS}>
                  Cabang
                </label>
                <PilihCari
                  id="bulk-cabang"
                  value={bulkDraft.id_cabang}
                  onChange={(event) =>
                    setBulkDraft((prev) =>
                      prev ? { ...prev, id_cabang: event.target.value } : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="">Semua cabang</option>
                  {branches.map((cabang) => (
                    <option key={cabang.id_cabang} value={cabang.id_cabang}>
                      {cabang.nama}
                    </option>
                  ))}
                </PilihCari>
              </div>
            ) : null}
            <div>
              <label htmlFor="bulk-salary-type" className={CONFIG_LABEL_CLASS}>
                Skema gaji
              </label>
              <select
                id="bulk-salary-type"
                value={bulkDraft.salary_type}
                onChange={(event) => {
                  const nextType = event.target.value as SalaryType;
                  setBulkDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          salary_type: nextType,
                          rate: nextType === "FLAT_DAILY" ? "150000" : "25000",
                        }
                      : prev,
                  );
                }}
                className={CONFIG_INPUT_CLASS}
              >
                <option value="HOURLY">Per jam + lembur</option>
                <option value="FLAT_DAILY">Harian tetap (tanpa lembur)</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label htmlFor="bulk-rate" className={CONFIG_LABEL_CLASS}>
                  {bulkDraft.salary_type === "FLAT_DAILY"
                    ? "Tarif (Rp/hari)"
                    : "Rate (Rp/jam)"}
                </label>
                <input
                  id="bulk-rate"
                  type="number"
                  inputMode="numeric"
                  min={
                    bulkDraft.salary_type === "FLAT_DAILY" ? DAILY_RATE_MIN : 0
                  }
                  max={
                    bulkDraft.salary_type === "FLAT_DAILY"
                      ? DAILY_RATE_MAX
                      : undefined
                  }
                  step={1}
                  value={bulkDraft.rate}
                  onChange={(event) =>
                    setBulkDraft((prev) =>
                      prev ? { ...prev, rate: event.target.value } : prev,
                    )
                  }
                  required
                  className={`${CONFIG_INPUT_CLASS} font-mono`}
                />
              </div>
              <div className="min-w-0">
                <label htmlFor="bulk-date" className={CONFIG_LABEL_CLASS}>
                  Tanggal berlaku
                </label>
                <input
                  id="bulk-date"
                  type="date"
                  value={bulkDraft.effective_date}
                  onChange={(event) =>
                    setBulkDraft((prev) =>
                      prev
                        ? { ...prev, effective_date: event.target.value }
                        : prev,
                    )
                  }
                  required
                  className={`${CONFIG_INPUT_CLASS} font-mono`}
                />
              </div>
            </div>
            <div>
              <label htmlFor="bulk-ptkp" className={CONFIG_LABEL_CLASS}>
                Status PTKP
              </label>
              <select
                id="bulk-ptkp"
                value={bulkDraft.ptkp_status}
                onChange={(event) =>
                  setBulkDraft((prev) =>
                    prev ? { ...prev, ptkp_status: event.target.value } : prev,
                  )
                }
                className={CONFIG_INPUT_CLASS}
              >
                <option value="">
                  Pertahankan PTKP terakhir (bawaan TK/0)
                </option>
                {PTKP_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
            <label
              htmlFor="bulk-only-missing"
              className="flex min-h-11 items-start gap-2 rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-xs text-slate-300"
            >
              <input
                id="bulk-only-missing"
                type="checkbox"
                checked={bulkDraft.only_missing}
                onChange={(event) =>
                  setBulkDraft((prev) =>
                    prev
                      ? { ...prev, only_missing: event.target.checked }
                      : prev,
                  )
                }
                className="mt-0.5"
              />
              <span>
                Hanya karyawan yang belum punya rate ({bulkTargetCount} dari{" "}
                {bulkMatchedEmployees.length} kandidat)
              </span>
            </label>
          </>
        ) : null}
      </ConfigFormModal>

      <ConfigFormModal
        isOpen={Boolean(componentDraft)}
        title={componentDraft?.id ? "Ubah Komponen" : "Tambah Komponen"}
        titleId="payroll-component-config-title"
        error={formError}
        saving={saving}
        submitLabel="Simpan Komponen"
        onDismissError={() => setFormError(null)}
        onClose={() => setComponentDraft(null)}
        onSubmit={() => void submitComponent()}
      >
        {componentDraft ? (
          <>
            <div>
              <label htmlFor="component-name" className={CONFIG_LABEL_CLASS}>
                Nama komponen
              </label>
              <input
                id="component-name"
                type="text"
                value={componentDraft.name}
                onChange={(event) =>
                  setComponentDraft((prev) =>
                    prev ? { ...prev, name: event.target.value } : prev,
                  )
                }
                placeholder="Misal: Tunjangan Jabatan"
                required
                className={CONFIG_INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="component-category"
                  className={CONFIG_LABEL_CLASS}
                >
                  Kategori
                </label>
                <select
                  id="component-category"
                  value={componentDraft.category}
                  onChange={(event) =>
                    setComponentDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            category: event.target.value as
                              | "ALLOWANCE"
                              | "DEDUCTION",
                          }
                        : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="ALLOWANCE">Tunjangan (+)</option>
                  <option value="DEDUCTION">Potongan (−)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="component-calc-type"
                  className={CONFIG_LABEL_CLASS}
                >
                  Tipe kalkulasi
                </label>
                <select
                  id="component-calc-type"
                  value={componentDraft.calc_type}
                  onChange={(event) =>
                    setComponentDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            calc_type: event.target.value as
                              | "FIXED"
                              | "PERCENTAGE",
                          }
                        : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="FIXED">Nominal (Rp)</option>
                  <option value="PERCENTAGE">Persentase (%)</option>
                </select>
              </div>
            </div>

            {componentDraft.calc_type === "PERCENTAGE" ? (
              <div>
                <label
                  htmlFor="m-component-basis-persen"
                  className={CONFIG_LABEL_CLASS}
                >
                  Dasar hitung persentase
                </label>
                <select
                  id="m-component-basis-persen"
                  value={componentDraft.basis_persen}
                  onChange={(event) =>
                    setComponentDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            basis_persen: event.target.value as BasisPersen,
                          }
                        : prev,
                    )
                  }
                  className={CONFIG_INPUT_CLASS}
                >
                  <option value="BASIC">Gaji pokok (hari kerja)</option>
                  <option value="GROSS">
                    Total bruto (pokok + lembur/libur + tunjangan)
                  </option>
                </select>
                <p className="mt-1 text-[10px] leading-4 text-slate-400">
                  Pilih Total bruto bila ingin persentase tetap terhitung saat
                  hanya ada upah kerja hari libur.
                </p>
              </div>
            ) : null}

            <div>
              <label htmlFor="component-value" className={CONFIG_LABEL_CLASS}>
                {componentDraft.calc_type === "FIXED"
                  ? "Nominal (Rp)"
                  : "Persentase (%)"}
              </label>
              <input
                id="component-value"
                type="number"
                inputMode="decimal"
                min={0}
                max={
                  componentDraft.calc_type === "PERCENTAGE" ? 100 : undefined
                }
                step="any"
                value={componentDraft.value}
                onChange={(event) =>
                  setComponentDraft((prev) =>
                    prev ? { ...prev, value: event.target.value } : prev,
                  )
                }
                required
                className={`${CONFIG_INPUT_CLASS} font-mono`}
              />
            </div>
            {componentDraft.category === "ALLOWANCE" ? (
              <label
                htmlFor="m-component-dasar-bpjs"
                className="flex min-h-11 items-start gap-2 text-sm text-slate-300"
              >
                <input
                  id="m-component-dasar-bpjs"
                  type="checkbox"
                  checked={componentDraft.dasar_bpjs === 1}
                  onChange={(event) =>
                    setComponentDraft((prev) =>
                      prev
                        ? { ...prev, dasar_bpjs: event.target.checked ? 1 : 0 }
                        : prev,
                    )
                  }
                  className="mt-1"
                />
                <span>
                  Tunjangan tetap (dasar BPJS)
                  <span className="block text-xs text-slate-500">
                    BPJS dihitung dari gaji pokok ditambah tunjangan yang
                    dicentang.
                  </span>
                </span>
              </label>
            ) : null}
          </>
        ) : null}
      </ConfigFormModal>

      <ConfirmDeleteModal
        label={deleteTarget?.label ?? null}
        note={FROZEN_RUN_NOTE}
        titleId="payroll-config-delete-title"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </MobileAppShell>
  );
}
