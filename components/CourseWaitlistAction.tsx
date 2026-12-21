"use client";

import { useEffect, useRef, useState } from "react";

// Shown instead of enrol / pay / external-link buttons while a course is being prepared.
// Joining the waitlist then takes the nurse to the Carinex WhatsApp group.
export default function CourseWaitlistAction({
  courseId,
  signedIn,
  initiallyJoined,
}: {
  courseId: number;
  signedIn: boolean;
  initiallyJoined: boolean;
}) {
  const [joined, setJoined] = useState(initiallyJoined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Someone already on the list sees the group button every time they return.
  useEffect(() => {
    if (!initiallyJoined || !signedIn) return;
    fetch(`/api/courses/waitlist?courseId=${courseId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setWhatsappUrl(d?.whatsappUrl || null))
      .catch(() => {});
  }, [initiallyJoined, signedIn, courseId]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function call(method: "POST" | "DELETE") {
    if (!signedIn) {
      window.location.href = "/login";
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/courses/waitlist", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      setJoined(method === "POST");
      if (method === "POST") {
        const url: string | null = result.whatsappUrl || null;
        setWhatsappUrl(url);
        // Take them to the WhatsApp group after a moment so they can read the confirmation first.
        if (url && !result.alreadyJoined) {
          setRedirecting(true);
          timer.current = setTimeout(() => { window.location.href = url; }, 2000);
        }
      } else {
        if (timer.current) clearTimeout(timer.current);
        setRedirecting(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-bold text-amber-950">Course unavailable. We are preparing it.</p>
        <p className="mt-1 text-sm leading-6 text-amber-900">
          This course is being built with our instructors and partners. Tell us you are interested and join the WhatsApp group for this specialization to hear first when it opens.
        </p>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

      {joined ? (
        <div className="mt-4">
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
            ✓ You are on the waitlist.{redirecting ? " Taking you to our WhatsApp group…" : " We will email you when this course opens."}
          </p>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 block w-full rounded-full bg-[#25D366] px-6 py-3 text-center text-sm font-bold text-white"
            >
              Join the WhatsApp group for this specialization
            </a>
          )}
          <button
            type="button"
            onClick={() => call("DELETE")}
            disabled={saving}
            className="mt-3 text-xs text-slate-500 underline hover:text-slate-700 disabled:opacity-60"
          >
            {saving ? "Updating…" : "Remove me from the waitlist"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => call("POST")}
          disabled={saving}
          className="mt-4 w-full rounded-full bg-carinex-navy px-6 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? "Joining…" : signedIn ? "I'm interested: join the waitlist" : "Sign in to join the waitlist"}
        </button>
      )}
    </div>
  );
}
