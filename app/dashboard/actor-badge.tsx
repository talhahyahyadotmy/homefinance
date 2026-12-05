export function ActorBadge({
  name,
  variant,
}: {
  name: string;
  variant: "primary" | "partner" | "joint";
}) {
  const cleanName = (name ?? "").trim() || "Ahli";
  const initial = variant === "joint" ? "B" : cleanName.charAt(0).toUpperCase() || "A";
  const circleCls =
    variant === "primary"
      ? "bg-[#1e3a5f] text-white"
      : variant === "partner"
        ? "bg-sky-600 text-white"
        : "bg-blue-100 text-blue-800";

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white py-0.5 pl-0.5 pr-2 text-[11px] font-semibold text-slate-700">
      <span
        className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${circleCls}`}
      >
        {initial}
      </span>
      <span>{cleanName}</span>
    </span>
  );
}
