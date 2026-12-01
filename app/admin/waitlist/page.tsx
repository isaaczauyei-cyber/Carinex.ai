import { requireAdminWithService } from "@/lib/admin";
import Navbar from "@/components/Navbar";
import AdminTabs from "@/components/AdminTabs";

// Always read fresh rows so new sign-ups show straight away.
export const dynamic = "force-dynamic";

type WaitRow = {
  id: string;
  user_id: string;
  course_id: number;
  created_at: string;
  confirmation_sent_at: string | null;
  launch_notified_at: string | null;
  courses: { title: string } | null;
};

export default async function AdminWaitlistPage() {
  const { adminClient } = await requireAdminWithService(["course_content"]);
  const { data } = await adminClient
    .from("course_waitlist")
    .select("id, user_id, course_id, created_at, confirmation_sent_at, launch_notified_at, courses(title)")
    .order("created_at", { ascending: false });
  const rows = (data || []) as unknown as WaitRow[];

  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [{ data: users }, authUsers] = await Promise.all([
    userIds.length ? adminClient.from("users").select("id, full_name, phone").in("id", userIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null; phone: string | null }[] }),
    Promise.all(userIds.map((id) => adminClient.auth.admin.getUserById(id).then((r) => [id, r.data.user?.email || ""] as const).catch(() => [id, ""] as const))),
  ]);
  const userMap = new Map((users || []).map((u) => [u.id, u]));
  const emailMap = new Map(authUsers);

  const byCourse = new Map<number, { title: string; rows: WaitRow[] }>();
  for (const r of rows) {
    const entry = byCourse.get(r.course_id) || { title: r.courses?.title || `Course #${r.course_id}`, rows: [] };
    entry.rows.push(r);
    byCourse.set(r.course_id, entry);
  }
  const groups = [...byCourse.entries()].sort((a, b) => b[1].rows.length - a[1].rows.length);

  return (
    <main className="min-h-screen">
      <Navbar />
      <section className="mx-auto max-w-4xl px-6 py-12">
        <p className="text-sm font-semibold uppercase tracking-wide text-carinex-emerald">Admin</p>
        <h1 className="mt-2 text-3xl font-bold text-carinex-navy">Course waitlist</h1>
        <p className="mt-2 text-sm text-carinex-navy/60">
          Nurses who clicked "I'm interested" on a course that is still being prepared. {rows.length} sign-up{rows.length === 1 ? "" : "s"} across {groups.length} course{groups.length === 1 ? "" : "s"}.
        </p>
        <AdminTabs />

        {groups.length === 0 && (
          <p className="mt-8 rounded-xl border border-dashed p-8 text-center text-sm text-carinex-navy/60">No one has joined a waitlist yet.</p>
        )}

        {groups.map(([courseId, group]) => (
          <div key={courseId} className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-carinex-navy">
                {group.title} <span className="font-normal text-carinex-navy/50">({group.rows.length} waiting)</span>
              </h2>
              <a
                href={`/api/admin/waitlist/export?courseId=${courseId}`}
                className="rounded-full border border-carinex-navy/15 px-4 py-1.5 text-xs font-semibold text-carinex-navy hover:bg-carinex-navy/5"
              >
                Download CSV
              </a>
            </div>
            <div className="mt-3 divide-y divide-carinex-navy/10 overflow-hidden rounded-xl border border-carinex-navy/10">
              {group.rows.map((r) => {
                const u = userMap.get(r.user_id);
                return (
                  <div key={r.id} className="flex flex-wrap items-start justify-between gap-2 p-4">
                    <div>
                      <p className="font-semibold text-carinex-navy">{u?.full_name || "Nurse"}</p>
                      <p className="text-sm text-carinex-navy/60">{emailMap.get(r.user_id) || "No email"} · {u?.phone || "No phone"}</p>
                    </div>
                    <div className="text-right text-xs text-carinex-navy/50">
                      <p>Joined {new Date(r.created_at).toLocaleString("en-NG")}</p>
                      <p>{r.confirmation_sent_at ? "Confirmation email sent" : "Confirmation email not sent"}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
