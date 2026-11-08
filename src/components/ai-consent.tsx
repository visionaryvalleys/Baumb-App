"use client";

import Link from "next/link";
import { useState } from "react";
import { grantAiConsent, useSession } from "@/lib/session";
import { cn } from "./ui";

/** True when the server has said this account hasn't allowed AI yet. */
export function useAiConsentNeeded() {
  return useSession().user?.aiConsent === false;
}

/** Asked once, before the first request that would send the person's data to the AI provider. */
export function AiConsentCard({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function allow() {
    setBusy(true);
    setError(await grantAiConsent());
    setBusy(false);
  }

  return (
    <div className={cn("min-w-0 max-w-full rounded-[16px] bg-white/[0.05] px-4 py-3.5 text-[13px] leading-relaxed text-white/75 ring-1 ring-inset ring-white/10", className)}>
      <p className="font-semibold text-white">Allow AI answers?</p>
      <p className="mt-1">
        Ostin Trainer and meal estimates send your question or meal photo, with a summary of your profile, plan, recent food, weight, sleep, steps and workouts, to Ostin&apos;s AI provider (currently Google Gemini). Nothing is sent until you allow it.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={allow} disabled={busy} className="btn-primary h-11 px-4">
          {busy ? "Saving…" : "Allow"}
        </button>
        <Link href="/privacy" className="text-[13px] font-semibold text-brand hover:underline">
          Privacy notice
        </Link>
      </div>
      {error && (
        <p className="mt-2 text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
