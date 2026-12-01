import { NextRequest, NextResponse } from "next/server";
import { getAdminContext } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function csvCell(value: string) {
  // Quote every cell and neutralise spreadsheet formulas.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

// CSV of everyone waiting for a course (admin and course-content roles only).
export async function GET(req: NextRequest) {
  const { user, role } = await getAdminContext();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!role || (role !== "general_admin" && role !== "course_content")) {
    return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  }

  const courseId = Number(req.nextUrl.searchParams.get("courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return NextResponse.json({ error: "Invalid course." }, { status: 400 });

  const admin = createAdminClient();
  const [{ data: course }, { data: rows }] = await Promise.all([
    admin.from("courses").select("title").eq("id", courseId).maybeSingle(),
    admin.from("course_waitlist").select("user_id, created_at").eq("course_id", courseId).order("created_at", { ascending: true }),
  ]);
  const ids = (rows || []).map((r) => r.user_id);
  const [{ data: users }, emails] = await Promise.all([
    ids.length ? admin.from("users").select("id, full_name, phone").in("id", ids) : Promise.resolve({ data: [] as { id: string; full_name: string | null; phone: string | null }[] }),
    Promise.all(ids.map((id) => admin.auth.admin.getUserById(id).then((r) => [id, r.data.user?.email || ""] as const).catch(() => [id, ""] as const))),
  ]);
  const userMap = new Map((users || []).map((u) => [u.id, u]));
  const emailMap = new Map(emails);

  const lines = [["Name", "Email", "Phone", "Joined"].map(csvCell).join(",")];
  for (const r of rows || []) {
    const u = userMap.get(r.user_id);
    lines.push([u?.full_name || "", emailMap.get(r.user_id) || "", u?.phone || "", r.created_at].map(csvCell).join(","));
  }

  const name = (course?.title || `course-${courseId}`).replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="waitlist-${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
