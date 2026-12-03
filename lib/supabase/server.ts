import { createServerClient } from "@supabase/ssr";
import { cookies,headers } from "next/headers";
import { authEnvironment,isAuthHost } from "../auth-environment";

export const appOrigin = authEnvironment().origin;
export const isCanonicalHost = (host:string|null)=>isAuthHost(host,appOrigin);
export const authConfigured = ()=>authEnvironment().config!==null;

export async function createClient() {
  if(!isCanonicalHost((await headers()).get("host")))throw new Error("Unapproved authentication host");
  const store = await cookies();
  const config=authEnvironment().config;
  if (!config) throw new Error("Supabase configuration unavailable");
  return createServerClient(config.url, config.key, {
    cookieOptions: { path: "/", sameSite: "lax", secure: true, httpOnly: true },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try { items.forEach(({ name, value, options }) => store.set(name, value, options)); }
        catch { /* Proxy refreshes dashboard sessions. */ }
      },
    },
  });
}
