import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sendWebPushToSubscriptions, vapidConfig } from "../../../../lib/web-push";

export const dynamic = "force-dynamic";

/**
 * Automated 8:00 PM MYT (12:00 UTC) privacy-safe Daily Digest + Monthly Backup Reminder (RM0).
 * Protected by Vercel CRON_SECRET. Never includes RM amounts or sensitive details in push payloads (BR-036).
 */
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  const authHeader = request.headers.get("authorization") ?? "";
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const vapid = vapidConfig();

  if (!supabaseUrl || !serviceKey || !vapid.configured) {
    return NextResponse.json(
      {
        ok: false,
        skipped: true,
        reason: "cron_environment_incomplete",
      },
      { status: 503 },
    );
  }

  const adminDb = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const todayMyt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const isFirstOfMonth = todayMyt.endsWith("-01");

  // Auto-generate current month's recurring commitments (fixed + variable estimates) idempotently
  await adminDb.rpc("service_ensure_all_current_month_bills");

  const { data: settings, error: settingsErr } = await adminDb
    .from("household_digest_settings")
    .select("household_id,enabled")
    .eq("enabled", true);

  if (settingsErr || !settings?.length) {
    return NextResponse.json({ ok: true, householdsChecked: 0, pushesDelivered: 0 });
  }

  let totalDelivered = 0;
  let householdsNotified = 0;

  for (const row of settings) {
    const householdId = String(row.household_id);

    const monthStart = `${todayMyt.slice(0, 7)}-01`;
    const todayDay = Number(todayMyt.slice(8, 10));
    const [{ data: bills }, { data: subs }, { data: dueDebts }, { data: monthDebtPays }] =
      await Promise.all([
        adminDb
          .from("commitment_instances")
          .select("id,due_on,amount_sen")
          .eq("household_id", householdId)
          .lte("due_on", todayMyt),
        adminDb
          .from("push_subscriptions")
          .select("endpoint,p256dh,auth_key")
          .eq("household_id", householdId),
        adminDb
          .from("debt_balances")
          .select("id,due_day")
          .eq("household_id", householdId)
          .eq("direction", "payable")
          .gt("remaining_principal_sen", 0)
          .not("due_day", "is", null),
        adminDb
          .from("debt_settlements")
          .select("debt_account_id,transactions!inner(occurred_on,deleted_at)")
          .eq("household_id", householdId)
          .is("transactions.deleted_at", null)
          .gte("transactions.occurred_on", monthStart),
      ]);

    if (!subs?.length) continue;

    // Count unpaid/due items cleanly without exposing RM amounts (BR-036 privacy-safe)
    const dueIds = (bills ?? []).map((b) => String(b.id));
    let dueOrOverdueCount = 0;
    if (dueIds.length > 0) {
      const { data: allocs } = await adminDb
        .from("payment_allocations")
        .select("instance_id,amount_sen,transactions!inner(deleted_at)")
        .eq("household_id", householdId)
        .in("instance_id", dueIds)
        .is("transactions.deleted_at", null);

      const paidByBill = new Map<string, number>();
      for (const a of allocs ?? []) {
        const key = String(a.instance_id);
        paidByBill.set(key, (paidByBill.get(key) ?? 0) + Number(a.amount_sen ?? 0));
      }

      for (const b of bills ?? []) {
        const paid = paidByBill.get(String(b.id)) ?? 0;
        if (paid < Number(b.amount_sen ?? 0)) {
          dueOrOverdueCount += 1;
        }
      }
    }

    const paidDebtIds = new Set((monthDebtPays ?? []).map((r) => String(r.debt_account_id)));
    let dueDebtCount = 0;
    for (const d of dueDebts ?? []) {
      const dd = Number(d.due_day);
      if (Number.isInteger(dd) && dd >= 1 && dd <= todayDay && !paidDebtIds.has(String(d.id))) {
        dueDebtCount += 1;
      }
    }

    if (dueOrOverdueCount === 0 && dueDebtCount === 0 && !isFirstOfMonth) continue;

    const parts: string[] = [];
    if (dueOrOverdueCount > 0) {
      parts.push(`${dueOrOverdueCount} bil memerlukan perhatian`);
    }
    if (dueDebtCount > 0) {
      parts.push(`${dueDebtCount} ansuran hutang telah tiba Due Date`);
    }
    if (isFirstOfMonth) {
      parts.push("masa untuk sandaran bulanan tersulit");
    }

    const res = await sendWebPushToSubscriptions(subs, {
      title: "Zaimu · Ringkasan 8:00 PM MYT",
      body: `Semakan harian keluarga: ${parts.join(" & ")}. Buka Zaimu untuk butiran.`,
      url:
        dueOrOverdueCount > 0
          ? "/dashboard/reminders"
          : dueDebtCount > 0
            ? "/dashboard/debts"
            : "/dashboard/backup",
      tag: `zaimu-digest-${todayMyt}`,
    });

    if (res.delivered > 0) {
      householdsNotified += 1;
      totalDelivered += res.delivered;
    }

    if (res.prunedEndpoints.length > 0) {
      await adminDb
        .from("push_subscriptions")
        .delete()
        .eq("household_id", householdId)
        .in("endpoint", res.prunedEndpoints);
    }
  }

  return NextResponse.json({
    ok: true,
    asOfMyt: todayMyt,
    householdsChecked: settings.length,
    householdsNotified,
    pushesDelivered: totalDelivered,
  });
}
