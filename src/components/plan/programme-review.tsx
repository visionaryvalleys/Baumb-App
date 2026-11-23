"use client";

import { useEffect, useState } from "react";
import type { ProgrammeSessionView } from "@/engine/workout/programme";
import { Card, CardTitle } from "../ui";

interface Draft {
  draftId: string;
  status: "draft" | "published" | "retired";
  ruleVersion: number;
  knowledgeVersion: number;
  sessions: ProgrammeSessionView[];
  warnings: string[];
  explanation: string;
}

export function ProgrammeReview() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [anatomy, setAnatomy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    void fetch("/api/v1/workout-intelligence/programme-drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
      .then(async (response) => {
        const body = (await response.json()) as Draft & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "The programme review could not be saved.");
        return body;
      })
      .then((body) => {
        if (!gone) setDraft(body);
      })
      .catch((err: Error) => {
        if (!gone) setNote(err.message);
      });
    void fetch("/api/v1/workout-intelligence/muscles")
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as { items: unknown[] };
        if (!gone) setAnatomy(body.items.length ? `${body.items.length} approved muscles` : "No approved anatomy records yet. Your current exercise list is unchanged.");
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, []);

  const respond = (kind: "accept" | "reject") => {
    if (!draft) return;
    setBusy(true);
    void fetch(`/api/v1/workout-intelligence/programme-drafts/${draft.draftId}/${kind}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
      .then(async (response) => {
        const body = (await response.json()) as Draft & { error?: string };
        if (!response.ok) throw new Error(body.error ?? "That review could not be saved.");
        setDraft(body);
        setNote(null);
      })
      .catch((err: Error) => setNote(err.message))
      .finally(() => setBusy(false));
  };

  return (
    <Card>
      <CardTitle action={<span className="text-xs text-white/50">Rules {draft?.ruleVersion ?? 1}</span>}>Workout intelligence</CardTitle>
      {!draft && !note && <p className="text-sm text-white/60">Checking the saved programme.</p>}
      {note && <p className="text-sm text-white/70">{note}</p>}
      {draft && (
        <div className="min-w-0">
          <p className="text-sm text-white/80">{draft.explanation}</p>
          <ul className="mt-3 space-y-2">
            {draft.sessions.map((session) => (
              <li key={session.order} className="min-w-0 text-sm text-white/70">
                <span className="font-medium text-white">{session.name}</span>
                <span className="text-white/45"> · {session.minutes} min</span>
                <span className="block min-w-0 break-words text-white/55">{session.exercises.join(", ")}</span>
              </li>
            ))}
          </ul>
          {draft.status === "draft" && (
            <div className="mt-4 flex min-w-0 flex-wrap gap-2">
              <button type="button" className="btn-primary h-11 px-4" disabled={busy} onClick={() => respond("accept")}>
                Accept version
              </button>
              <button type="button" className="btn-ghost h-11 px-4" disabled={busy} onClick={() => respond("reject")}>
                Keep schedule
              </button>
            </div>
          )}
          {draft.status === "published" && <p className="mt-4 text-sm text-white/70">This version is recorded. The schedule above is unchanged.</p>}
          {draft.status === "retired" && <p className="mt-4 text-sm text-white/70">Left the schedule as it is.</p>}
          <p className="mt-3 text-xs text-white/45">One session does not change the plan. Logged sets stay in your journal.</p>
        </div>
      )}
      {anatomy && <p className="mt-3 text-xs text-white/45">{anatomy}</p>}
    </Card>
  );
}
