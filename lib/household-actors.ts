export type ActorProfile = {
  userId: string;
  name: string;
  initial: string;
  isPrimary: boolean;
  role: "admin" | "member";
};

type SupabaseRpcClient = {
  rpc: (
    fn: string,
    params?: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

type RawHouseholdMember = {
  user_id?: unknown;
  display_name?: unknown;
  role?: unknown;
};

type RawHouseholdAccess = {
  members?: unknown;
};

function shortFirstName(raw: unknown, fallback: string): string {
  const clean = typeof raw === "string" ? raw.trim() : "";
  if (!clean) return fallback;
  return clean.split(/\s+/)[0] || fallback;
}

/**
 * Fetches active household members + display names via security-definer RPC
 * `admin_list_household_access()` so both Admin & Partner see real names
 * (Talhah / Shahira) without bypassing `profiles` self-read RLS.
 */
export async function fetchHouseholdActors(
  db: SupabaseRpcClient,
  currentUserId: string,
): Promise<ActorProfile[]> {
  try {
    const { data, error } = await db.rpc("admin_list_household_access");
    const rawMembers =
      !error && data && typeof data === "object"
        ? (data as RawHouseholdAccess).members
        : null;

    if (Array.isArray(rawMembers) && rawMembers.length > 0) {
      const parsed: ActorProfile[] = rawMembers
        .map((m, idx) => {
          const item = (m && typeof m === "object" ? m : {}) as RawHouseholdMember;
          const uid = typeof item.user_id === "string" ? item.user_id : "";
          const role: "admin" | "member" = item.role === "admin" ? "admin" : "member";
          const fallback = role === "admin" || idx === 0 ? "Ahli A" : "Ahli B";
          const name = shortFirstName(item.display_name, fallback);
          return {
            userId: uid,
            name,
            initial: name.charAt(0).toUpperCase() || "A",
            isPrimary: role === "admin",
            role,
          };
        })
        .filter((a) => Boolean(a.userId))
        .sort((a, b) => (a.isPrimary === b.isPrimary ? 0 : a.isPrimary ? -1 : 1));

      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Fall back safely if household access RPC is unavailable in isolated contexts.
  }

  return [
    {
      userId: currentUserId,
      name: "Anda",
      initial: "A",
      isPrimary: true,
      role: "admin",
    },
  ];
}

export function resolveActorVariant(
  actors: readonly ActorProfile[],
  userId: string | null | undefined,
): { name: string; variant: "primary" | "partner" } | null {
  if (!userId) return null;
  const found = actors.find((a) => a.userId === userId);
  if (!found) return null;
  return {
    name: found.name,
    variant: found.isPrimary ? "primary" : "partner",
  };
}
