import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return NextResponse.json({ unreadCount: 0, latest: null }, { status: 401 });
  }

  const { data: ctx, error: ctxErr } = await db.rpc("own_uat_context");
  if (ctxErr || !ctx?.sandbox_id) {
    return NextResponse.json({ unreadCount: 0, latest: null });
  }

  const { data: inbox, error } = await db.rpc("uat_notifications_inbox", {
    p_household: ctx.sandbox_id,
    p_limit: 1,
  });

  if (error || !inbox) {
    return NextResponse.json({ unreadCount: 0, latest: null });
  }

  const rows = Array.isArray(inbox.rows) ? inbox.rows : [];
  const top = rows[0] ?? null;

  return NextResponse.json(
    {
      unreadCount: typeof inbox.unread_count === "number" ? inbox.unread_count : 0,
      latest: top && !top.read_at ? top : null,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}
