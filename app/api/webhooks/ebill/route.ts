import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import {
  extractAccountTokens,
  extractBillAmountSen,
  extractBillDueDate,
  matchAndParseEbillEmail,
} from "../../../../lib/ebill-parser.mjs";
import { extractPdfTextFromBytes } from "../../../../lib/pdf-text";
import { sendWebPushToSubscriptions, vapidConfig } from "../../../../lib/web-push";

export const dynamic = "force-dynamic";

type TargetCommitment = {
  id: string;
  name: string;
  provider?: string | null;
  account_ref?: string | null;
  due_day?: number | null;
  frequency?: string | null;
};

type IncomingEmailItem = {
  subject?: unknown;
  body?: unknown;
  from?: unknown;
  pdf_base64?: unknown;
  account_ref?: unknown;
  amount_rm?: unknown;
  amount_sen?: unknown;
  due_on?: unknown;
};

function parseBearerToken(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+([A-Za-z0-9_-]{32,128})$/.exec(header.trim());
  return m ? m[1] : null;
}

function parseDirectAmountSen(item: IncomingEmailItem): number | null {
  if (typeof item.amount_sen === "number" && Number.isSafeInteger(item.amount_sen) && item.amount_sen > 0) {
    return item.amount_sen;
  }
  if (typeof item.amount_rm === "number" && Number.isFinite(item.amount_rm) && item.amount_rm > 0) {
    return Math.round(item.amount_rm * 100);
  }
  if (typeof item.amount_rm === "string" && item.amount_rm.trim()) {
    return extractBillAmountSen(`RM ${item.amount_rm.trim()}`);
  }
  return null;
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

  // 1) Authenticate token & load active household commitments that have `account_ref` filled in
  const { data: targetData, error: targetErr } = await db.rpc("ebill_list_targets_by_token", {
    p_token: token,
  });

  if (targetErr || !targetData || typeof targetData !== "object") {
    return NextResponse.json(
      { ok: false, error: "Kunci webhook tidak sah atau automasi e-Bil telah dimatikan." },
      { status: 401 },
    );
  }

  const householdId = String((targetData as { household_id?: string }).household_id ?? "");
  const commitments: TargetCommitment[] = Array.isArray(
    (targetData as { commitments?: unknown[] }).commitments,
  )
    ? ((targetData as { commitments: TargetCommitment[] }).commitments ?? [])
    : [];

  // Normalize single payload vs `{ emails: [...] }` batch (max 25 per call)
  const rawItems: IncomingEmailItem[] = Array.isArray(bodyJson.emails)
    ? (bodyJson.emails.slice(0, 25) as IncomingEmailItem[])
    : [bodyJson as IncomingEmailItem];

  const results: Array<{
    matched: boolean;
    status?: string;
    commitment?: string;
    amount_rm?: string;
    due_on?: string | null;
    reason?: string;
  }> = [];

  const updatedSummaries: Array<{ name: string; amountRm: string }> = [];

  for (const item of rawItems) {
    let matchedCommitment: TargetCommitment | null = null;
    let amountSen: number | null = null;
    let dueOn: string | null = null;
    let sourceLabel = typeof item.from === "string" ? item.from.slice(0, 120) : "gmail-apps-script";

    // Option A: Direct structured fields `{ account_ref, amount_rm, due_on }`
    if (typeof item.account_ref === "string" && item.account_ref.trim()) {
      const probeTokens = extractAccountTokens(item.account_ref);
      const needle = item.account_ref.toLowerCase().replace(/[^a-z0-9]/g, "");
      for (const c of commitments) {
        const cTokens = extractAccountTokens(c.account_ref);
        if (
          cTokens.some((ct) => ct === needle || probeTokens.includes(ct)) ||
          String(c.account_ref ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === needle
        ) {
          matchedCommitment = c;
          break;
        }
      }
      amountSen = parseDirectAmountSen(item);
      if (typeof item.due_on === "string") {
        dueOn =
          /^\d{4}-\d{2}-\d{2}$/.test(item.due_on.trim())
            ? item.due_on.trim()
            : extractBillDueDate(`Tarikh Akhir: ${item.due_on}`);
      }
      sourceLabel = "direct-webhook";
    } else {
      // Option B: Generic Gmail `{ subject, body, from, pdf_base64? }`
      const subjectStr = typeof item.subject === "string" ? item.subject : "";
      let bodyStr = typeof item.body === "string" ? item.body : "";

      let parsed = matchAndParseEbillEmail(
        { subject: subjectStr, body: bodyStr, from: sourceLabel },
        commitments,
      );

      // Fallback: if email body alone didn't have account_ref or RM amount, parse optional PDF attachment
      if (!parsed && typeof item.pdf_base64 === "string" && item.pdf_base64.length > 100 && item.pdf_base64.length <= 5_600_000) {
        try {
          const pdfBytes = Uint8Array.from(Buffer.from(item.pdf_base64, "base64"));
          const pdfRes = await extractPdfTextFromBytes(pdfBytes);
          if (pdfRes.ok) {
            bodyStr = `${bodyStr}\n${pdfRes.text}`;
            parsed = matchAndParseEbillEmail(
              { subject: subjectStr, body: bodyStr, from: sourceLabel },
              commitments,
            );
          }
        } catch {
          // Ignore malformed attachment base64 safely
        }
      }

      if (parsed) {
        matchedCommitment = parsed.commitment;
        amountSen = parsed.amountSen;
        dueOn = parsed.dueOn;
      }
    }

    if (!matchedCommitment || amountSen === null || amountSen <= 0) {
      results.push({
        matched: false,
        reason:
          commitments.length === 0
            ? "Tiada komitmen dengan No. Rujukan Akaun ditemui."
            : !matchedCommitment
              ? "Tiada padanan No. Rujukan Akaun dalam teks e-mel."
              : "Amaun RM bil tidak ditemui dalam teks e-mel.",
      });
      continue;
    }

    const { data: applied, error: applyErr } = await db.rpc("ebill_apply_bill_by_token", {
      p_token: token,
      p_commitment_id: matchedCommitment.id,
      p_amount_sen: amountSen,
      p_due_on: dueOn,
      p_source: sourceLabel,
    });

    if (applyErr || !applied) {
      results.push({
        matched: true,
        status: "error",
        commitment: matchedCommitment.name,
        reason: "Gagal mengemas kini bil dalam pangkalan data.",
      });
      continue;
    }

    const status = String((applied as { status?: string }).status ?? "updated");
    const finalSen = Number((applied as { amount_sen?: number }).amount_sen ?? amountSen);
    const finalDue = (applied as { due_on?: string | null }).due_on ?? dueOn;
    const amountRm = (finalSen / 100).toFixed(2);

    results.push({
      matched: true,
      status,
      commitment: matchedCommitment.name,
      amount_rm: amountRm,
      due_on: finalDue,
    });

    if (status === "created" || status === "updated") {
      updatedSummaries.push({ name: matchedCommitment.name, amountRm });
    }
  }

  if (updatedSummaries.length > 0) {
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/bills");
    revalidatePath("/dashboard/uat");
    revalidatePath("/dashboard/calendar");

    // Optional instant Web Push alert when service_role + VAPID are configured
    const vapid = vapidConfig();
    if (serviceKey && vapid.configured && householdId) {
      const { data: subs } = await db
        .from("push_subscriptions")
        .select("endpoint,p256dh,auth_key")
        .eq("household_id", householdId);
      if (subs?.length) {
        const first = updatedSummaries[0];
        const more = updatedSummaries.length > 1 ? ` (+${updatedSummaries.length - 1} bil lagi)` : "";
        await sendWebPushToSubscriptions(subs, {
          title: "Zaimu · e-Bil Baharu Diterima",
          body: `${first.name}: RM ${first.amountRm}${more} telah dikemas kini secara automatik.`,
          url: "/dashboard/bills",
          tag: `zaimu-ebill-${Date.now()}`,
        });
      }
    }
  }

  return NextResponse.json({
    ok: true,
    trackedCommitments: commitments.length,
    processed: results.length,
    updated: updatedSummaries.length,
    results,
  });
}
