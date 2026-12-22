import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWaitlistAdminNotice, sendWaitlistConfirmation, whatsappUrlForSpecialization } from "@/lib/course-waitlist-email";

async function findSpec(slug: string) {
  const admin = createAdminClient();
  const { data: spec } = await admin.from("specializations").select("id, name").eq("slug", slug).maybeSingle();
  return { admin, spec };
}

// The WhatsApp group for a specialization, for signed-in people only.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const slug = (req.nextUrl.searchParams.get("slug") || "").trim();
  if (!slug) return NextResponse.json({ error: "Invalid pathway." }, { status: 400 });
  const { spec } = await findSpec(slug);
  if (!spec) return NextResponse.json({ error: "Pathway not found." }, { status: 404 });
  return NextResponse.json({ whatsappUrl: await whatsappUrlForSpecialization(spec.id) });
}

// "Join the waitlist" on a pathway page. Records interest against every course of
// the specialization that is still being prepared, so admins see it in the Course
// Waitlist tab, then returns the specialization's WhatsApp group.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to join the waitlist." }, { status: 401 });

  let slug = "";
  try {
    slug = String((await req.json())?.slug || "").trim();
  } catch {
    /* handled below */
  }
  if (!slug) return NextResponse.json({ error: "Invalid pathway." }, { status: 400 });

  const { admin, spec } = await findSpec(slug);
  if (!spec) return NextResponse.json({ error: "Pathway not found." }, { status: 404 });

  const whatsappUrl = await whatsappUrlForSpecialization(spec.id);

  const { data: courses } = await admin.from("courses").select("id").eq("specialization_id", spec.id).eq("is_preparing", true);
  const courseIds = (courses || []).map((c) => c.id as number);

  let newRows: { id: string; course_id: number }[] = [];
  if (courseIds.length > 0) {
    const { data: existing } = await admin.from("course_waitlist").select("course_id").eq("user_id", user.id).in("course_id", courseIds);
    const have = new Set((existing || []).map((r) => r.course_id));
    const toAdd = courseIds.filter((id) => !have.has(id)).map((course_id) => ({ user_id: user.id, course_id }));
    if (toAdd.length > 0) {
      const { data: inserted, error } = await admin.from("course_waitlist").insert(toAdd).select("id, course_id");
      if (error && error.code !== "23505") {
        console.error("Pathway waitlist insert failed", error);
        return NextResponse.json({ error: "Could not join the waitlist. Please try again." }, { status: 500 });
      }
      newRows = inserted || [];
    }
  }

  // Emails are best-effort and only sent once, on the first join.
  if (newRows.length > 0 && user.email) {
    try {
      const { data: userRow } = await admin.from("users").select("full_name, phone").eq("id", user.id).maybeSingle();
      const title = `${spec.name} pathway`;
      try {
        await sendWaitlistConfirmation({ to: user.email, name: userRow?.full_name || null, courseTitle: title, waitlistId: newRows[0].id, whatsappUrl });
        await admin.from("course_waitlist").update({ confirmation_sent_at: new Date().toISOString() }).in("id", newRows.map((r) => r.id));
      } catch (emailError) {
        console.error("Pathway waitlist confirmation failed", emailError);
      }
      try {
        const { count } = await admin.from("course_waitlist").select("user_id", { count: "exact", head: true }).in("course_id", courseIds);
        await sendWaitlistAdminNotice({ name: userRow?.full_name || null, email: user.email, phone: userRow?.phone || null, courseTitle: title, totalForCourse: count ?? 1, waitlistId: newRows[0].id });
      } catch (emailError) {
        console.error("Pathway waitlist admin notice failed", emailError);
      }
    } catch (error) {
      console.error("Pathway waitlist follow-up failed", error);
    }
  }

  return NextResponse.json({ joined: true, alreadyJoined: newRows.length === 0, whatsappUrl });
}
