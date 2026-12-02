import { NextRequest, NextResponse } from "next/server";
import { appOrigin, createClient } from "../../../lib/supabase/server";

export const dynamic = "force-dynamic";
const go = (path: string) => NextResponse.redirect(new URL(path, appOrigin), {
  status: 303, headers: { "Cache-Control": "no-store" },
});

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code || request.nextUrl.searchParams.has("error")) return go("/?error=oauth");
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return go("/?error=oauth");
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user || user.app_metadata.provider !== "google") {
      await supabase.auth.signOut({ scope: "local" });
      return go("/?error=access");
    }
    const { data: household, error: claimError } = await supabase.rpc("claim_initial_membership");
    if (claimError || !household) {
      await supabase.auth.signOut({ scope: "local" });
      return go("/?error=access");
    }
    return go("/dashboard");
  } catch {
    return go("/?error=oauth");
  }
}
