// Emails for the course waitlist. Sent through Resend with the same settings
// the rest of the platform already uses (RESEND_API_KEY, EMAIL_FROM).

function siteUrl() {
  return (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://carinex.info").replace(/\/$/, "");
}

import { createAdminClient } from "@/lib/supabase/admin";

// The general Carinex group, used when a specialization has no group of its own. Setting WHATSAPP_GROUP_URL overrides it.
const GENERAL_WHATSAPP_GROUP = "https://chat.whatsapp.com/JLdYEeDGphx2ZpxxS4vYdb?s=cl&p=a&iam=2";

const WHATSAPP_LINK = /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//;

// The WhatsApp group a nurse is sent to after joining a course waitlist. Each
// specialization has its own group (specializations.whatsapp_group_url). If a
// specialization has none yet, the general group in WHATSAPP_GROUP_URL is used.
// Only WhatsApp links are accepted, so a typo can never send nurses to another site.
export async function whatsappUrlForCourse(courseId: number): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data: course } = await admin.from("courses").select("specialization_id").eq("id", courseId).maybeSingle();
    if (course?.specialization_id) {
      const { data: spec } = await admin.from("specializations").select("whatsapp_group_url").eq("id", course.specialization_id).maybeSingle();
      const own = (spec?.whatsapp_group_url || "").trim();
      if (WHATSAPP_LINK.test(own)) return own;
    }
  } catch (error) {
    console.error("WhatsApp link lookup failed", error);
  }
  const general = (process.env.WHATSAPP_GROUP_URL || GENERAL_WHATSAPP_GROUP).trim();
  return WHATSAPP_LINK.test(general) ? general : null;
}

// Same lookup, starting from a specialization (used by the pathway pages).
export async function whatsappUrlForSpecialization(specializationId: number): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data: spec } = await admin.from("specializations").select("whatsapp_group_url").eq("id", specializationId).maybeSingle();
    const own = (spec?.whatsapp_group_url || "").trim();
    if (WHATSAPP_LINK.test(own)) return own;
  } catch (error) {
    console.error("WhatsApp link lookup failed", error);
  }
  const general = (process.env.WHATSAPP_GROUP_URL || GENERAL_WHATSAPP_GROUP).trim();
  return WHATSAPP_LINK.test(general) ? general : null;
}

async function sendEmail(args: { to: string; subject: string; text: string; idempotencyKey: string }) {
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
    throw new Error("RESEND_API_KEY or EMAIL_FROM is missing");
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": args.idempotencyKey,
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: args.to,
      subject: args.subject,
      text: args.text,
      reply_to: process.env.SUPPORT_EMAIL || "support@carinex.info",
    }),
  });
  if (!response.ok) throw new Error(`Resend rejected waitlist email: ${await response.text()}`);
}

// Confirmation to the nurse who joined the waitlist.
export async function sendWaitlistConfirmation(args: { to: string; name: string | null; courseTitle: string; waitlistId: string; whatsappUrl?: string | null }) {
  const greeting = args.name ? `Hello ${args.name.split(" ")[0]},` : "Hello,";
  await sendEmail({
    to: args.to,
    subject: `You're on the waitlist for ${args.courseTitle} | Carinex`,
    text:
      `${greeting}\n\n` +
      `Thank you for your interest in ${args.courseTitle}. This course is still being prepared with our instructors and partners, ` +
      `and you are now on the waitlist.\n\n` +
      `We will email you as soon as it opens. You have not been charged anything.\n\n` +
      (args.whatsappUrl ? `Join the WhatsApp group for this specialization to get updates first and talk to other nurses: ${args.whatsappUrl}\n\n` : "") +
      `In the meantime you can keep exploring your career pathways: ${siteUrl()}/dashboard\n\n` +
      `Carinex Support`,
    idempotencyKey: `waitlist-confirm-${args.waitlistId}`,
  });
}

// Heads-up to the Carinex team so a new sign-up is not missed.
export async function sendWaitlistAdminNotice(args: { name: string | null; email: string; phone: string | null; courseTitle: string; totalForCourse: number; waitlistId: string }) {
  const to = process.env.WAITLIST_NOTIFY_EMAIL || process.env.SUPPORT_EMAIL || "support@carinex.info";
  await sendEmail({
    to,
    subject: `New waitlist interest: ${args.courseTitle} (${args.totalForCourse} total)`,
    text:
      `A nurse joined the waitlist.\n\n` +
      `Course: ${args.courseTitle}\n` +
      `Name: ${args.name || "Not provided"}\n` +
      `Email: ${args.email}\n` +
      `Phone: ${args.phone || "Not provided"}\n` +
      `Total waiting for this course: ${args.totalForCourse}\n\n` +
      `See everyone: ${siteUrl()}/admin/waitlist`,
    idempotencyKey: `waitlist-admin-${args.waitlistId}`,
  });
}
