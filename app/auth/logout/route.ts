import { NextRequest, NextResponse } from "next/server";
import { appOrigin, createClient } from "../../../lib/supabase/server";

export async function POST(request: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, appOrigin), { status: 303, headers: { "Cache-Control": "no-store" } });
  if (request.headers.get("origin") !== appOrigin) return go("/?error=origin");
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    return go(error ? "/?error=logout" : "/?signedout=1");
  } catch {
    return go("/?error=logout");
  }
}
