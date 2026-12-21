import { createAdminClient } from "@/lib/supabase/admin";
import CopyLinkButton from "@/components/CopyLinkButton";

// Shows a person their own referral link and how many signups came through it.
// Renders nothing for people who have no referral code assigned to them.
export default async function ReferralCard({ userId }: { userId: string }) {
  const admin = createAdminClient();
  const { data: codes } = await admin.from("referral_codes").select("code, label, active").eq("owner_user_id", userId).eq("active", true);
  if (!codes || codes.length === 0) return null;

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://carinex.info").replace(/\/$/, "");
  const counts = await Promise.all(
    codes.map((c) => admin.from("user_referrals").select("user_id", { count: "exact", head: true }).eq("code", c.code).then((r) => r.count ?? 0)),
  );

  return (
    <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-800">Your referral link</p>
      {codes.map((c, i) => {
        const link = `${siteUrl}/signup?ref=${c.code}`;
        return (
          <div key={c.code} className="mt-3">
            <div className="flex flex-wrap items-center gap-3">
              <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-3 py-2 text-sm text-carinex-navy">{link}</code>
              <CopyLinkButton link={link} />
            </div>
            <p className="mt-2 text-sm text-amber-900">{counts[i]} nurse{counts[i] === 1 ? "" : "s"} signed up through this link.</p>
          </div>
        );
      })}
      <p className="mt-3 text-xs text-amber-900/80">Share this link with nurses. Signups are counted when they create an account through it, up to 30 days after they first open it.</p>
    </div>
  );
}
