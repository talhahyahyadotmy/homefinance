import type { SupabaseClient } from "@supabase/supabase-js";
import { sendWebPushToSubscriptions, type PushSubscriptionRecord } from "./web-push";

function formatMyr(amountSen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(amountSen / 100);
}

/**
 * Non-blocking Web Push dispatcher for Partner B right after Partner A records an outflow.
 * Payment & In-App Notification Inbox are already committed in PostgreSQL before this runs.
 */
export async function notifyPartnerPaymentPush(
  db: SupabaseClient,
  householdId: string,
  opts: {
    actorName?: string | null;
    description: string;
    amountSen: number;
    categoryLabel: string;
    url?: string;
  },
): Promise<void> {
  try {
    const { data, error } = await db.rpc("uat_get_partner_push_subscriptions", {
      p_household: householdId,
    });
    if (error || !Array.isArray(data) || data.length === 0) return;

    const subs: PushSubscriptionRecord[] = data
      .filter(
        (row): row is PushSubscriptionRecord =>
          Boolean(row) &&
          typeof row.endpoint === "string" &&
          typeof row.p256dh === "string" &&
          typeof row.auth_key === "string",
      )
      .map((row) => ({
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth_key: row.auth_key,
      }));

    if (!subs.length) return;

    const actor = opts.actorName?.trim() || "Pasangan anda";
    const result = await sendWebPushToSubscriptions(subs, {
      title: `Zaimu · ${opts.categoryLabel}`,
      body: `${actor} merekodkan ${opts.description} (${formatMyr(opts.amountSen)})`,
      url: opts.url ?? "/dashboard/notifications",
      tag: `zaimu-outflow-${householdId.slice(0, 8)}-${Date.now()}`,
    });

    if (result.prunedEndpoints.length > 0) {
      await Promise.all(
        result.prunedEndpoints.map((endpoint) =>
          db.rpc("uat_prune_push_subscription", {
            p_household: householdId,
            p_endpoint: endpoint,
          }),
        ),
      );
    }
  } catch {
    // Fail-safe: never block or fail a confirmed financial transaction if push delivery fails.
  }
}
