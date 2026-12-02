import AppShell from "./app-shell";
import { authEnvironment } from "../../lib/auth-environment";
export default function DashboardLayout({children}:{children:React.ReactNode}){
 const preview=authEnvironment().preview;
 return <AppShell>{preview&&<div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs font-bold tracking-wide text-amber-900">PREVIEW / SYNTHETIC DATA</div>}{children}</AppShell>;
}
