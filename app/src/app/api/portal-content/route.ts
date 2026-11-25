import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("portal_contents")
      .select("id, section, slug, title, subtitle, body, badge, cta_label, cta_href, sort_order")
      .eq("is_published", true)
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ contents: [] });
    }

    return NextResponse.json({ contents: data ?? [] });
  } catch {
    return NextResponse.json({ contents: [] });
  }
}
