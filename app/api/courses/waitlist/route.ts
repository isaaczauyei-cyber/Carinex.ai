import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWaitlistAdminNotice, sendWaitlistConfirmation, whatsappUrlForCourse } from "@/lib/course-waitlist-email";

async function readCourseId(req: NextRequest) {
  try {
    const body = await req.json();
    const courseId = Number(body?.courseId);
    return Number.isInteger(courseId) && courseId > 0 ? courseId : null;
  } catch {
    return null;
  }
}

// The WhatsApp group link, for signed-in people only.
export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const courseId = Number(req.nextUrl.searchParams.get("courseId"));
  if (!Number.isInteger(courseId) || courseId <= 0) return NextResponse.json({ error: "Invalid course." }, { status: 400 });
  return NextResponse.json({ whatsappUrl: await whatsappUrlForCourse(courseId) });
}

// Join the waitlist ("I'm interested") for a course that is still being prepared.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to join the waitlist." }, { status: 401 });

  const courseId = await readCourseId(req);
  if (!courseId) return NextResponse.json({ error: "Invalid course." }, { status: 400 });

  const admin = createAdminClient();
  const { data: course } = await admin.from("courses").select("id, title, is_preparing").eq("id", courseId).maybeSingle();
  if (!course) return NextResponse.json({ error: "Course not found." }, { status: 404 });
  if (course.is_preparing !== true) {
    return NextResponse.json({ error: "This course is open. You can enroll from the course page." }, { status: 409 });
  }

  const { data: created, error: insertError } = await admin
    .from("course_waitlist")
    .insert({ user_id: user.id, course_id: courseId })
    .select("id")
    .single();

  if (insertError) {
    // Already on the list: treat as success so the button never shows a scary error.
    if (insertError.code === "23505") return NextResponse.json({ joined: true, alreadyJoined: true, whatsappUrl: await whatsappUrlForCourse(courseId) });
    console.error("Waitlist insert failed", insertError);
    return NextResponse.json({ error: "Could not join the waitlist. Please try again." }, { status: 500 });
  }

  const whatsappUrl = await whatsappUrlForCourse(courseId);

  // Emails are best-effort: a failed email must never undo a successful sign-up.
  try {
    const [{ data: userRow }, { count }] = await Promise.all([
      admin.from("users").select("full_name, phone").eq("id", user.id).maybeSingle(),
      admin.from("course_waitlist").select("id", { count: "exact", head: true }).eq("course_id", courseId),
    ]);
    if (user.email) {
      try {
        await sendWaitlistConfirmation({ to: user.email, name: userRow?.full_name || null, courseTitle: course.title, waitlistId: created.id, whatsappUrl });
        await admin.from("course_waitlist").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", created.id);
      } catch (emailError) {
        console.error("Waitlist confirmation email failed", emailError);
      }
      try {
        await sendWaitlistAdminNotice({
          name: userRow?.full_name || null,
          email: user.email,
          phone: userRow?.phone || null,
          courseTitle: course.title,
          totalForCourse: count ?? 1,
          waitlistId: created.id,
        });
      } catch (emailError) {
        console.error("Waitlist admin notice failed", emailError);
      }
    }
  } catch (error) {
    console.error("Waitlist follow-up failed", error);
  }

  return NextResponse.json({ joined: true, whatsappUrl });
}

// Leave the waitlist.
export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const courseId = await readCourseId(req);
  if (!courseId) return NextResponse.json({ error: "Invalid course." }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("course_waitlist").delete().eq("user_id", user.id).eq("course_id", courseId);
  if (error) return NextResponse.json({ error: "Could not update the waitlist. Please try again." }, { status: 500 });
  return NextResponse.json({ left: true });
}
