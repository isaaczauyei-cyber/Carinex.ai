"use client";

import { useEffect, useRef, useState } from "react";

// Replaces the old "Get Started" button on specialization pages. Courses are being
// built, so nothing enrols here: it records interest and opens the WhatsApp group.
export default function PathwayWaitlistButton({ slug, initiallyJoined }: { slug: string; initiallyJoined: boolean }) {
  const [joined, setJoined] = useState(initiallyJoined);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!initiallyJoined) return;
    fetch(`/api/pathways/waitlist?slug=${encodeURIComponent(slug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setWhatsappUrl(d?.whatsappUrl || null))
      .catch(() => {});
  }, [initiallyJoined, slug]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function join() {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/pathways/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Something went wrong. Please try again.");
      const url: string | null = result.whatsappUrl || null;
      setJoined(true);
      setWhatsappUrl(url);
      if (url && !result.alreadyJoined) {
        setRedirecting(true);
        timer.current = setTimeout(() => { window.location.href = url; }, 2000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-10">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-bold text-amber-950">Courses for this pathway are being prepared.</p>
        <p className="mt-1 text-sm leading-6 text-amber-900">
          We are building them with our instructors and partners. Join the waitlist and the WhatsApp group for this specialization to hear first when they open.
        </p>
      </div>

      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}

      {joined ? (
        <div className="mt-4">
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
            ✓ You are on the waitlist.{redirecting ? " Taking you to our WhatsApp group…" : ""}
          </p>
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-block rounded-full bg-[#25D366] px-8 py-4 text-base font-bold text-white"
            >
              Join the WhatsApp group
            </a>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={join}
          disabled={saving}
          className="mt-4 inline-block rounded-full bg-carinex-emerald px-8 py-4 text-base font-semibold text-white transition hover:bg-carinex-emerald/90 disabled:opacity-60"
        >
          {saving ? "Joining…" : "Join the waitlist"}
        </button>
      )}
    </div>
  );
}
