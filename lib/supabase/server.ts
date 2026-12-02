import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const appOrigin = "https://myzaimu.vercel.app";

export async function createClient() {
  const store = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase configuration unavailable");
  return createServerClient(url, key, {
    cookieOptions: { path: "/", sameSite: "lax", secure: true, httpOnly: true },
    cookies: {
      getAll: () => store.getAll(),
      setAll: (items) => {
        try {
          items.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components cannot write cookies; proxy refreshes dashboard sessions.
        }
      },
    },
  });
}
