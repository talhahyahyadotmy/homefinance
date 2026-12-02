import Link from "next/link";
export function ModuleHeader({title,back="/dashboard",backLabel="Home",subtitle="Development sandbox"}:{title:string;back?:string;backLabel?:string;subtitle?:string}){
 return <header className="zaimu-module-header"><div className="min-w-0"><h1>{title}</h1><p>zaimu. · {subtitle}</p></div><Link href={back} prefetch={false} className="zaimu-secondary">{backLabel}</Link></header>;
}
export function EmptyState({children}:{children:React.ReactNode}){return <div className="zaimu-empty">{children}</div>}
export function StatusLabel({kind,children}:{kind:"paid"|"estimate"|"partial"|"unpaid";children:React.ReactNode}){return <span className="zaimu-status" data-kind={kind}>{children}</span>}
export function SandboxEmpty(){return <EmptyState><p>Sandbox belum tersedia. Initialize sandbox melalui Bills dahulu.</p><Link href="/dashboard/uat" prefetch={false} className="zaimu-secondary mt-3">Buka Bills</Link></EmptyState>}
