"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface FeedbackBannerProps {
  type?: "success" | "error" | "warning" | "info";
  message: string;
  className?: string;
  onClose?: () => void;
}

const bannerStyles = {
  success: "border-emerald-500/40 bg-emerald-950/90 text-emerald-200",
  error: "border-rose-500/40 bg-rose-950/90 text-rose-200",
  warning: "border-amber-500/40 bg-amber-950/90 text-amber-200",
  info: "border-cyan-500/40 bg-cyan-950/90 text-cyan-200",
};

const SUCCESS_DISMISS_MS = 5000;

/**
 * Wadah bersama toast di level halaman Mobile. Diletakkan di z-[90] (di atas
 * Modal Mobile z-[80]) agar pesan error tetap tajam & terbaca saat dialog
 * terbuka, tidak kabur di belakang backdrop modal.
 */
function toastHost() {
  const existing = document.getElementById("feedback-toasts");
  if (existing) return existing;
  const host = document.createElement("div");
  host.id = "feedback-toasts";
  host.className =
    "pointer-events-none fixed inset-x-3 bottom-4 z-[90] flex flex-col gap-2";
  document.body.appendChild(host);
  return host;
}

export function FeedbackBanner({
  type = "info",
  message,
  className = "",
  onClose,
}: FeedbackBannerProps) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | "inline" | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    setHost(
      anchorRef.current?.closest('[role="dialog"], dialog')
        ? "inline"
        : toastHost(),
    );
  }, []);

  useEffect(() => {
    if (type !== "success" || !message) return;
    const timer = window.setTimeout(
      () => onCloseRef.current?.(),
      SUCCESS_DISMISS_MS,
    );
    return () => window.clearTimeout(timer);
  }, [type, message]);

  if (!message) return null;
  if (host === null) return <span ref={anchorRef} hidden />;

  const banner = (
    <div
      role={type === "error" ? "alert" : "status"}
      className={`relative flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-md transition-all ${bannerStyles[type]} ${host === "inline" ? className : ""}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="shrink-0 font-bold">
          {type === "success" && "✓"}
          {type === "error" && "✕"}
          {type === "warning" && "!"}
          {type === "info" && "ℹ"}
        </span>
        <p className="leading-snug">{message}</p>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup notifikasi"
          className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/10 text-xs font-bold hover:bg-white/20"
        >
          ×
        </button>
      )}
    </div>
  );

  if (host === "inline") return banner;
  return createPortal(
    <div className="pointer-events-auto rounded-2xl bg-slate-900 shadow-xl shadow-slate-950/50">
      {banner}
    </div>,
    host,
  );
}
