import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// This app IS the product (deploys to app.escolent.com) — the marketing site
// is the separate `landing/` app. Root just routes a visitor to the right
// place: signed in -> dashboard, not signed in -> login.
export default async function RootPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  redirect(user ? "/dashboard" : "/login");
}
