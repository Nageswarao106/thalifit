import Link from "next/link";

/** Original mark: a thali (plate) with three katoris, in brand colours. */
export function Logo({ light = false, href = "/" }: { light?: boolean; href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-extrabold tracking-tight" aria-label="ThaliFit home">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="#059669" />
        <circle cx="16" cy="16" r="11.5" fill="none" stroke="#a7f3d0" strokeWidth="1.5" />
        <circle cx="11" cy="13" r="3.2" fill="#fbbf24" />
        <circle cx="20.5" cy="12" r="3.2" fill="#fef3c7" />
        <circle cx="16" cy="20.5" r="3.6" fill="#f59e0b" />
      </svg>
      <span className={light ? "text-white" : "text-slate-900"}>
        Thali<span className="text-brand-500">Fit</span>
      </span>
    </Link>
  );
}
