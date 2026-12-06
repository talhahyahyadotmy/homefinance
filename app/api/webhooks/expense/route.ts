import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { parseIncomingExpense } from "../../../../lib/expense-parser.mjs";

export const dynamic = "force-dynamic";

function parseBearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(header.trim());
  return m ? m[1] : null;
}

export async function POST(request: Request) {
  const token = parseBearerToken(request.headers.get("authorization"));
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Sertakan header Authorization: Bearer <kunci_webhook_zaimu>." },
      { status: 401 },
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ??
    "";
  const apiKey = serviceKey || anonKey;

  if (!supabaseUrl || !apiKey) {
    return NextResponse.json({ ok: false, error: "Persekitaran pelayan belum lengkap." }, { status: 503 });
  }

  let bodyJson: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: "Payload JSON tidak sah." }, { status: 400 });
    }
    bodyJson = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Payload bukan JSON yang sah." }, { status: 400 });
  }

  const db = createClient(supabaseUrl, apiKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Normalize single payload vs `{ items: [...] }` or `{ emails: [...] }` batch (max 25 per call)
  const rawList: Array<Record<string, unknown>> = Array.isArray(bodyJson.items)
    ? (bodyJson.items.slice(0, 25) as Array<Record<string, unknown>>)
    : Array.isArray(bodyJson.emails)
      ? (bodyJson.emails.slice(0, 25) as Array<Record<string, unknown>>).map((e) => ({
          source: "gmail_alert",
          ...e,
        }))
      : [bodyJson];

  let saved = 0;
  let deduplicated = 0;
  let skipped = 0;
  const results: Array<{
    status: "saved" | "deduplicated" | "skipped" | "error";
    merchant?: string;
    amount_rm?: string;
    provider?: string | null;
    channel?: string;
    reason?: string;
  }> = [];

  for (const item of rawList) {
    const parsed = parseIncomingExpense(item);
    if (parsed.ignored || !parsed.draft) {
      skipped += 1;
      results.push({ status: "skipped", reason: parsed.ignored ? parsed.reason : "Draf tidak sah." });
      continue;
    }

    const { draft } = parsed;
    const { data, error } = await db.rpc("expense_ingest_draft_by_token", {
      p_token: token,
      p_source: draft.source,
      p_provider: draft.provider,
      p_merchant: draft.merchant,
      p_amount_sen: draft.amountSen,
      p_occurred_on: draft.occurredOn,
      p_payment_channel: draft.paymentChannel,
      p_suggested_category: draft.suggestedCategory,
      p_raw_excerpt: draft.rawExcerpt,
      p_dedupe_key: draft.dedupeKey,
    });

    if (error) {
      if (error.code === "42501") {
        return NextResponse.json(
          { ok: false, error: "Kunci webhook tidak sah atau automasi telah dimatikan." },
          { status: 401 },
        );
      }
      results.push({
        status: "error",
        merchant: draft.merchant,
        reason: "Gagal menyimpan draf perbelanjaan.",
      });
      continue;
    }

    const isDedupe = Boolean((data as { deduplicated?: boolean } | null)?.deduplicated);
    if (isDedupe) {
      deduplicated += 1;
    } else {
      saved += 1;
    }

    results.push({
      status: isDedupe ? "deduplicated" : "saved",
      merchant: draft.merchant,
      amount_rm: (draft.amountSen / 100).toFixed(2),
      provider: draft.provider,
      channel: draft.paymentChannel,
    });
  }

  if (saved > 0) {
    revalidatePath("/dashboard/transactions");
  }

  return NextResponse.json({
    ok: true,
    saved,
    deduplicated,
    skipped,
    items: results,
  });
}
