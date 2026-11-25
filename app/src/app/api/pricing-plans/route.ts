import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("pricing_plans")
      .select(
        "id, code, name, target_level, billing_cycle, price_idr, student_quota, proctoring_included, features, is_popular, sort_order"
      )
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ plans: [] });
    }

    return NextResponse.json({ plans: data ?? [] });
  } catch {
    return NextResponse.json({ plans: [] });
  }
}
