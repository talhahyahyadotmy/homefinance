import { NextRequest, NextResponse } from "next/server";
import { appOrigin, createClient } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";
const go = (path: string) => NextResponse.redirect(new URL(path, appOrigin), {
  status: 303, headers: { "Cache-Control": "no-store" },
});

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== appOrigin) return go("/?error=origin");
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: appOrigin + "/auth/callback", queryParams: { prompt: "select_account" } },
    });
    if (error || !data.url) return go("/?error=login");
    return NextResponse.redirect(data.url, { status: 303, headers: { "Cache-Control": "no-store" } });
  } catch {
    return go("/?error=login");
  }
}
