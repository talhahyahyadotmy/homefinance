import AppShell from "./app-shell";
import { authEnvironment } from "../../lib/auth-environment";
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const preview = authEnvironment().preview;
  return <AppShell preview={preview}>{children}</AppShell>;
}
