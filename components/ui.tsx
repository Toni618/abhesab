// آب‌حساب — اجزای رابط کاربری پایه
"use client";
import React from "react";

export function Card({ children, className = "", title, subtitle, actions }: {
  children?: React.ReactNode; className?: string; title?: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <section className={`glass p-5 ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 mb-4">
          <div>
            {title && <h2 className="font-bold text-[15px] text-[color:var(--accent2)]">{title}</h2>}
            {subtitle && <p className="text-xs text-[color:var(--text-dim)] mt-1">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Btn({ children, onClick, variant = "primary", size = "md", disabled, type = "button", className = "" }: {
  children: React.ReactNode; onClick?: () => void; variant?: "primary" | "ghost" | "danger" | "dark"; size?: "sm" | "md" | "lg"; disabled?: boolean; type?: "button" | "submit"; className?: string;
}) {
  const v = {
    primary: "bg-[color:var(--accent)] hover:brightness-110 text-white shadow-lg shadow-emerald-900/20",
    ghost: "border border-[color:var(--card-border)] bg-white/60 hover:bg-white text-[color:var(--accent2)]",
    danger: "bg-rose-600 hover:bg-rose-500 text-white",
    dark: "bg-[color:var(--accent2)] hover:brightness-125 text-white",
  }[variant];
  const s = { sm: "text-xs px-3 py-1.5 rounded-lg", md: "text-sm px-4 py-2 rounded-xl", lg: "text-base px-6 py-3 rounded-xl font-bold" }[size];
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`${v} ${s} transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed ${className}`}>
      {children}
    </button>
  );
}

export function Badge({ children, tone = "emerald" }: { children: React.ReactNode; tone?: "emerald" | "blue" | "amber" | "rose" | "slate" }) {
  const t = {
    emerald: "bg-emerald-100 text-emerald-800 border border-emerald-200",
    blue: "bg-sky-100 text-sky-800 border border-sky-200",
    amber: "bg-amber-100 text-amber-800 border border-amber-200",
    rose: "bg-rose-100 text-rose-800 border border-rose-200",
    slate: "bg-slate-100 text-slate-700 border border-slate-200",
  }[tone];
  return <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full ${t}`}>{children}</span>;
}

export function Stat({ label, value, unit, icon, hint }: { label: string; value: React.ReactNode; unit?: string; icon?: React.ReactNode; hint?: string }) {
  return (
    <div className="glass p-4 flex items-center gap-3">
      {icon && <div className="w-10 h-10 rounded-xl grad-hero text-white flex items-center justify-center shrink-0">{icon}</div>}
      <div className="min-w-0">
        <div className="text-xs text-[color:var(--text-dim)] truncate">{label}</div>
        <div className="font-bold text-lg text-[color:var(--accent2)] leading-tight">
          {value} {unit && <span className="text-xs font-normal text-[color:var(--text-dim)]">{unit}</span>}
        </div>
        {hint && <div className="text-[10px] text-[color:var(--text-dim)] truncate">{hint}</div>}
      </div>
    </div>
  );
}

export function Spinner({ text = "در حال دریافت داده واقعی…" }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-10 text-sm text-[color:var(--text-dim)]">
      <span className="w-5 h-5 border-2 border-emerald-300 border-t-[color:var(--accent)] rounded-full animate-spin" />
      {text}
    </div>
  );
}

export function Err({ msg, retry }: { msg: string; retry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-sm p-4 flex items-center justify-between gap-3">
      <span className="leading-relaxed">⚠️ {msg}</span>
      {retry && <Btn variant="ghost" size="sm" onClick={retry}>تلاش مجدد</Btn>}
    </div>
  );
}

export function Empty({ text, cta }: { text: string; cta?: React.ReactNode }) {
  return (
    <div className="text-center py-10 text-sm text-[color:var(--text-dim)]">
      <div className="mx-auto mb-3 w-14 h-14 rounded-2xl grad-hero opacity-80 flex items-center justify-center text-white text-xl">🛰️</div>
      {text}
      {cta && <div className="mt-4">{cta}</div>}
    </div>
  );
}

export function Labeled({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-[color:var(--text-dim)]">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="text-[10px] text-[color:var(--text-dim)]">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-xl border border-[color:var(--card-border)] bg-white/80 px-3.5 py-2.5 text-sm outline-none focus:border-[color:var(--accent)] focus:ring-2 focus:ring-emerald-200/50 transition";

export function Select({ value, onChange, options, className = "" }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string;
}) {
  return (
    <select className={`${inputCls} ${className}`} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { headers: { "content-type": "application/json" }, ...init });
  const j = (await r.json()) as T & { ok?: boolean; error?: string };
  if (!r.ok || j && (j as { ok?: boolean }).ok === false) throw new Error(((j as { error?: string }).error) || `HTTP ${r.status}`);
  return j as T;
}
