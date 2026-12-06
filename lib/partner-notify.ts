import type { SupabaseClient } from "@supabase/supabase-js";
import { sendWebPushToSubscriptions, type PushSubscriptionRecord } from "./web-push";

function formatMyr(amountSen: number): string {
  return new Intl.NumberFormat("ms-MY", {
    style: "currency",
    currency: "MYR",
  }).format(amountSen / 100);
}

/**
 * Generic non-blocking Web Push dispatcher for Partner B right after Partner A performs
 * a household activity (e.g., creating a new shopping list or recording a payment).
 */
export async function notifyPartnerActivityPush(
  db: SupabaseClient,
  householdId: string,
  opts: {
    title: string;
    body: string;
    url?: string;
    tagPrefix?: string;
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

    const prefix = opts.tagPrefix?.trim() || "zaimu-activity";
    const result = await sendWebPushToSubscriptions(subs, {
      title: opts.title,
      body: opts.body,
      url: opts.url ?? "/dashboard/notifications",
      tag: `${prefix}-${householdId.slice(0, 8)}-${Date.now()}`,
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
    // Fail-safe: never block or fail a confirmed action if push delivery fails.
  }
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
  const actor = opts.actorName?.trim() || "Pasangan anda";
  await notifyPartnerActivityPush(db, householdId, {
    title: `Zaimu · ${opts.categoryLabel}`,
    body: `${actor} merekodkan ${opts.description} (${formatMyr(opts.amountSen)})`,
    url: opts.url ?? "/dashboard/notifications",
    tagPrefix: "zaimu-outflow",
  });
}
