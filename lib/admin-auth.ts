import "server-only";
import { createClient } from "@/lib/supabase/server";

/**
 * The signed-in user's id if they are an admin, else null. Reads the role from
 * the `profiles` table (the same source as Postgres' is_admin()), never from
 * user metadata or anything the browser sends.
 */
export async function getAdminId(): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  return (data as { role?: string } | null)?.role === "admin" ? user.id : null;
}
