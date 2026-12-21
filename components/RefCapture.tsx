"use client";

import { useEffect } from "react";
import { REF_STORAGE_KEY, cleanRefCode } from "@/lib/referral";

// Remembers a referral code from a link like carinex.info/?ref=rex for 30 days,
// so a nurse who signs up a few days later is still credited. Renders nothing.
export default function RefCapture() {
  useEffect(() => {
    try {
      const code = cleanRefCode(new URLSearchParams(window.location.search).get("ref"));
      if (code) window.localStorage.setItem(REF_STORAGE_KEY, JSON.stringify({ code, savedAt: Date.now() }));
    } catch {
      // Storage can be blocked in private windows. Signup still works without it.
    }
  }, []);
  return null;
}
