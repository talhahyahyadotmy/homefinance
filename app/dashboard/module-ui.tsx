import Link from "next/link";
export function ModuleHeader({
  title,
  back,
  backLabel,
  subtitle = "Keluarga Zaimu · MYR",
}: {
  title: string;
  back?: string;
  backLabel?: string;
  subtitle?: string;
}) {
  return (
    <header className="zaimu-module-header">
      <div className="min-w-0 flex-1">
        <p className="hidden text-[10px] font-bold uppercase tracking-[0.13em] text-blue-700/80 sm:block">
          ZAIMU · MANAGE LIFE. TOGETHER.
        </p>
        <h1 className="sm:mt-0.5">{title}</h1>
        <p>{subtitle}</p>
      </div>
      {back && backLabel && (
        <Link href={back} prefetch={false} className="zaimu-secondary shrink-0 text-xs">
          ← {backLabel}
        </Link>
      )}
    </header>
  );
}
export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="zaimu-empty">{children}</div>;
}
export function StatusLabel({
  kind,
  children,
}: {
  kind: "paid" | "estimate" | "partial" | "unpaid";
  children: React.ReactNode;
}) {
  return (
    <span className="zaimu-status" data-kind={kind}>
      {children}
    </span>
  );
}
export function SandboxEmpty() {
  return (
    <EmptyState>
      <p>Ruang kerja belum diaktifkan. Buka halaman Bil untuk memulakan ruang keluarga anda.</p>
      <Link href="/dashboard/uat" prefetch={false} className="zaimu-action mt-3">
        Buka Bil &amp; Komitmen
      </Link>
    </EmptyState>
  );
}
