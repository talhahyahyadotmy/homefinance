import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";

type SubscribeBody = {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  };
};

async function resolveSandboxContext() {
  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return null;

  const { data: ctx, error } = await db.rpc("own_uat_context");
  if (error || !ctx || !ctx.sandbox_id) return null;
  return { db, user, sandboxId: String(ctx.sandbox_id) };
}

export async function POST(request: Request) {
  const ctx = await resolveSandboxContext();
  if (!ctx) {
    return NextResponse.json({ error: "Sesi tidak sah atau ruang kerja belum aktif." }, { status: 401 });
  }

  let body: SubscribeBody;
  try {
    body = (await request.json()) as SubscribeBody;
  } catch {
    return NextResponse.json({ error: "Permintaan tidak sah." }, { status: 400 });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh.trim() : "";
  const auth = typeof body.keys?.auth === "string" ? body.keys.auth.trim() : "";

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:") {
      return NextResponse.json({ error: "Endpoint push mesti HTTPS." }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Endpoint push tidak sah." }, { status: 400 });
  }

  if (endpoint.length > 1000 || p256dh.length < 40 || p256dh.length > 200 || auth.length < 16 || auth.length > 100) {
    return NextResponse.json({ error: "Kunci langganan push tidak sah." }, { status: 400 });
  }

  const ua = (request.headers.get("user-agent") ?? "").slice(0, 200);
  const { error } = await ctx.db.from("push_subscriptions").upsert(
    {
      household_id: ctx.sandboxId,
      user_id: ctx.user.id,
      endpoint,
      p256dh,
      auth_key: auth,
      user_agent: ua || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,endpoint" },
  );

  if (error) {
    return NextResponse.json({ error: "Gagal menyimpan langganan notifikasi." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const ctx = await resolveSandboxContext();
  if (!ctx) {
    return NextResponse.json({ error: "Sesi tidak sah." }, { status: 401 });
  }

  let endpoint = "";
  try {
    const body = (await request.json()) as { endpoint?: unknown };
    if (typeof body.endpoint === "string") endpoint = body.endpoint.trim();
  } catch {
    // Allow clearing all subscriptions for this user in sandbox if no body
  }

  const query = ctx.db
    .from("push_subscriptions")
    .delete()
    .eq("household_id", ctx.sandboxId)
    .eq("user_id", ctx.user.id);

  const { error } = endpoint ? await query.eq("endpoint", endpoint) : await query;
  if (error) {
    return NextResponse.json({ error: "Gagal menyahaktifkan langganan notifikasi." }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
