import { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "accent" | "ghost" | "danger" | "soft" }) {
  const styles = {
    primary: "bg-brand-700 text-white hover:bg-brand-800",
    accent: "bg-ambercta text-ink hover:brightness-95",
    ghost: "bg-white text-ink border border-black/10 hover:bg-paper",
    danger: "bg-red-600 text-white hover:bg-red-700",
    soft: "bg-brand-50 text-brand-800 hover:bg-brand-100",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium text-ink">{label}</span>
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-2xl border border-black/10 bg-white px-3.5 py-2.5 text-sm outline-none ring-brand-600 focus:ring-2";

export function Spinner() {
  return <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-100 border-t-brand-700" />;
}

export function FullSpinner() {
  return (
    <div role="status" aria-label="Yüklənir" className="mx-auto grid min-h-[40vh] w-full max-w-6xl grid-cols-2 gap-4 p-4 motion-safe:animate-pulse md:grid-cols-4">
      {[1,2,3,4].map(i=><div key={i}><div className="aspect-[4/3] rounded-2xl bg-brand-700/10"/><div className="my-3 h-4 w-3/4 rounded-full bg-brand-700/10"/><div className="h-3 w-1/2 rounded-full bg-brand-700/10"/></div>)}
    </div>
  );
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="card px-6 py-14 text-center">
      <svg aria-hidden="true" className="mx-auto mb-4 w-28 text-brand-700" viewBox="0 0 120 90"><circle cx="60" cy="44" r="43" fill="currentColor" opacity=".08"/><g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><rect x="26" y="20" width="57" height="48" rx="8"/><path d="M38 34h26M38 45h13"/><circle cx="76" cy="56" r="15" fill="#fcda74"/><path d="m87 67 12 12"/></g></svg>
      <h3 className="text-lg font-semibold">{title}</h3>
      {text ? <p className="mt-2 text-sm text-mist">{text}</p> : null}
    </div>
  );
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-card" onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">{title}</h3>
          <button className="rounded-full px-2 py-1 text-sm text-mist" onClick={onClose} type="button">
            Bağla
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  if (pages <= 1) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-2">
      <Button variant="ghost" disabled={page <= 1} onClick={() => onPage(page - 1)} type="button">
        Əvvəlki
      </Button>
      <span className="text-sm text-mist">
        {page} / {pages}
      </span>
      <Button variant="ghost" disabled={page >= pages} onClick={() => onPage(page + 1)} type="button">
        Növbəti
      </Button>
    </div>
  );
}

