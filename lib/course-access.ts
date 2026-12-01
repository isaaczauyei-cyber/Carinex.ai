import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

export type EnrollmentRow = {
  status: string;
  access_type: string | null;
  trial_expires_at: string | null;
  created_at?: string | null;
};

function isTrialExpired(row: EnrollmentRow) {
  return row.access_type === "trial" && Boolean(row.trial_expires_at) && new Date(row.trial_expires_at as string) <= new Date();
}

// A learner can hold several enrolment rows for one course, for example a free
// trial and then a purchase that is waiting for admin approval. Access must follow
// the best row they hold, not simply the newest one, so buying during a trial
// never switches the trial off.
//   1. approved paid or free access
//   2. approved trial that has not expired
//   3. otherwise the newest row, so the page can say pending, rejected or expired
// Rows must be passed newest first.
export function pickEffectiveEnrollment<T extends EnrollmentRow>(rows: T[] | null | undefined): T | null {
  if (!rows || rows.length === 0) return null;
  const approvedPermanent = rows.find((r) => r.status === "approved" && r.access_type !== "trial");
  if (approvedPermanent) return approvedPermanent;
  const approvedTrial = rows.find((r) => r.status === "approved" && r.access_type === "trial" && !isTrialExpired(r));
  if (approvedTrial) return approvedTrial;
  return rows[0];
}

export async function hasAdminCourseAccess(userId: string, courseId: number) {
  const admin = createAdminClient();
  const [{ data: userRow }, { data: grant }] = await Promise.all([
    admin.from("users").select("user_type").eq("id", userId).maybeSingle(),
    admin.from("course_admin_access_grants").select("course_id").eq("course_id", courseId).maybeSingle(),
  ]);
  return userRow?.user_type === "admin" && Boolean(grant);
}

// Course ids this person can open right now (approved paid/free access, an
// active trial, or an admin grant). Used so courses that are "preparing" for
// everyone else still show as open for people who already have access.
export async function getAccessibleCourseIds(userId: string): Promise<Set<number>> {
  const admin = createAdminClient();
  const [{ data: rows }, { data: userRow }] = await Promise.all([
    admin.from("course_enrollments").select("course_id, status, access_type, trial_expires_at").eq("user_id", userId).eq("status", "approved"),
    admin.from("users").select("user_type").eq("id", userId).maybeSingle(),
  ]);
  const ids = new Set<number>();
  for (const row of rows || []) {
    if (!isTrialExpired(row as EnrollmentRow)) ids.add(Number(row.course_id));
  }
  if (userRow?.user_type === "admin") {
    const { data: grants } = await admin.from("course_admin_access_grants").select("course_id");
    for (const grant of grants || []) ids.add(Number(grant.course_id));
  }
  return ids;
}

export async function requireCourseApproval(userId: string, courseId: number) {
  const admin = createAdminClient();
  const [{ data: course }, { data: enrollments }, adminCourseAccess] = await Promise.all([
    admin.from("courses").select("id, is_in_house").eq("id", courseId).maybeSingle(),
    admin.from("course_enrollments").select("id, status, access_type, trial_expires_at, created_at").eq("user_id", userId).eq("course_id", courseId).order("created_at", { ascending: false }),
    hasAdminCourseAccess(userId, courseId),
  ]);
  if (!course?.is_in_house) redirect(`/courses/${courseId}?access=pending`);
  if (adminCourseAccess) return;
  const enrollment = pickEffectiveEnrollment(enrollments);
  if (!enrollment || enrollment.status !== "approved") redirect(`/courses/${courseId}?access=pending`);
  if (isTrialExpired(enrollment)) redirect(`/courses/${courseId}?access=trial-expired`);
}
