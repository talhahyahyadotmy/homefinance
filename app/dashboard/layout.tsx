import AppShell from "./app-shell";
import { authEnvironment } from "../../lib/auth-environment";
import { createClient } from "../../lib/supabase/server";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const preview = authEnvironment().preview;
  let unreadCount = 0;

  try {
    const db = await createClient();
    const {
      data: { user },
    } = await db.auth.getUser();
    if (user) {
      const { data: ctx } = await db.rpc("own_uat_context");
      if (ctx?.sandbox_id) {
        const { count } = await db
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("household_id", ctx.sandbox_id)
          .eq("recipient_id", user.id)
          .is("read_at", null);
        unreadCount = count ?? 0;
      }
    }
  } catch {
    unreadCount = 0;
  }

  return (
    <AppShell preview={preview} unreadCount={unreadCount}>
      {children}
    </AppShell>
  );
}
