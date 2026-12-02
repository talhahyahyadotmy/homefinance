import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { authEnvironment,isAuthHost } from "./lib/auth-environment";
export async function proxy(request: NextRequest) {
  const env=authEnvironment();
  if(!isAuthHost(request.headers.get("host"),env.origin))
    return new NextResponse("Unapproved application host",{status:403,headers:{"Cache-Control":"private, no-store"}});
  if(!env.config)
    return new NextResponse("Authentication environment not configured",{status:503,headers:{"Cache-Control":"private, no-store"}});
  let response = NextResponse.next({ request });
  if(request.nextUrl.pathname.startsWith("/dashboard")){
    const supabase = createServerClient(env.config.url, env.config.key, {
      cookieOptions: { path: "/", sameSite: "lax", secure: true, httpOnly: true },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items) => {
          items.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    await supabase.auth.getUser();
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
export const config = { matcher: ["/dashboard/:path*","/auth/:path*"] };
