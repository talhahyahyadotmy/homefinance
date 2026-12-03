import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { sendWebPushToSubscriptions, vapidConfig } from "../../../../lib/web-push";

export async function POST() {
  const cfg = vapidConfig();
  if (!cfg.configured) {
    return NextResponse.json(
      { error: "Kunci VAPID pelayan belum ditetapkan pada persekitaran Vercel." },
      { status: 503 },
    );
  }

  const db = await createClient();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sila log masuk semula." }, { status: 401 });
  }

  const { data: ctx, error: ctxErr } = await db.rpc("own_uat_context");
  if (ctxErr || !ctx?.sandbox_id) {
    return NextResponse.json({ error: "Ruang kerja belum aktif." }, { status: 400 });
  }

  const { data: subs, error } = await db
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth_key")
    .eq("household_id", ctx.sandbox_id)
    .eq("user_id", user.id);

  if (error || !subs?.length) {
    return NextResponse.json(
      { error: "Tiada peranti berdaftar untuk akaun ini. Aktifkan notifikasi dahulu." },
      { status: 404 },
    );
  }

  const result = await sendWebPushToSubscriptions(subs, {
    title: "Zaimu · Ujian Notifikasi",
    body: "Notifikasi telefon aktif! Anda akan dimaklumkan serta-merta apabila pasangan membuat bayaran.",
    url: "/dashboard/notifications",
    tag: "zaimu-test-push",
  });

  if (result.prunedEndpoints.length > 0) {
    await db
      .from("push_subscriptions")
      .delete()
      .eq("household_id", ctx.sandbox_id)
      .eq("user_id", user.id)
      .in("endpoint", result.prunedEndpoints);
  }

  return NextResponse.json({
    ok: result.delivered > 0,
    attempted: result.attempted,
    delivered: result.delivered,
  });
}
