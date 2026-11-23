"use client";

import { type ChangeEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";
import { Check, Pencil, RefreshCw, UserRound } from "lucide-react";
import { sortedWeights } from "@/calculations/trend";
import { programme } from "@/agent/programme";
import { actions, getState, newId, useAppState } from "@/lib/store";
import { useToday } from "@/lib/hooks";
import type { PlanVersion } from "@/lib/types";
import {
  AboutFields,
  BodyFields,
  GoalPicker,
  HealthFields,
  TargetFields,
  TrainingFields,
  draftToGoal,
  draftToProfile,
  draftHeightCm,
  draftWeightKg,
  goalToDraft,
  profileToDraft,
  validateAbout,
  validateBody,
  validateHealth,
  validateTarget,
  type Errors,
  type GoalDraft,
  type ProfileDraft,
} from "./profile/fields";
import { Card, CardTitle, FlagList } from "./ui";

type Notice = { message: string; flags: PlanVersion["flags"] };

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_EDGE = 8000;

function readImageFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function measureImage(url: string) {
  return new Promise<{ w: number; h: number }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => reject(new Error("read"));
    img.src = url;
  });
}

function containedSize(stageW: number, stageH: number, nw: number, nh: number) {
  if (!stageW || !stageH || !nw || !nh) return { w: 0, h: 0 };
  if (nw / nh > stageW / stageH) return { w: stageW, h: stageW / (nw / nh) };
  return { h: stageH, w: stageH * (nw / nh) };
}

function cropFrame(img: HTMLImageElement, imgLeft: number, imgTop: number, imgW: number, imgH: number, frame: number, frameX: number, frameY: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  const scale = 512 / frame;
  const cover = Math.max(512 / img.naturalWidth, 512 / img.naturalHeight);
  ctx.filter = `blur(${Math.round(18 * scale)}px)`;
  ctx.drawImage(img, (512 - img.naturalWidth * cover) / 2, (512 - img.naturalHeight * cover) / 2, img.naturalWidth * cover, img.naturalHeight * cover);
  ctx.filter = "none";
  ctx.drawImage(img, (imgLeft - frameX) * scale, (imgTop - frameY) * scale, imgW * scale, imgH * scale);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function PhotoAdjust({ source, onCommit, onDone }: { source: string; onCommit: (url: string) => void; onDone: () => void }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const placed = useRef({ x: 0, y: 0 });
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fitted = containedSize(stage.w, stage.h, natural.w, natural.h);
  const frame = Math.min(stage.w, stage.h);
  const frameX = (stage.w - frame) / 2;
  const frameY = (stage.h - frame) / 2;
  const limitX = fitted.w ? fitted.w / 2 + frame / 2 - 28 : 0;
  const limitY = fitted.h ? fitted.h / 2 + frame / 2 - 28 : 0;

  function place(x: number, y: number) {
    const next = { x: Math.min(limitX, Math.max(-limitX, x)), y: Math.min(limitY, Math.max(-limitY, y)) };
    placed.current = next;
    setOffset(next);
  }

  const imgLeft = (stage.w - fitted.w) / 2 + offset.x;
  const imgTop = (stage.h - fitted.h) / 2 + offset.y;

  return (
    <div className="min-w-0 max-w-full">
      <div className="relative min-w-0 max-w-full">
        <div
          ref={stageRef}
          className="relative w-full max-w-full touch-none overflow-hidden bg-black"
          style={{ aspectRatio: "4 / 3" }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            place(drag.current.ox + event.clientX - drag.current.x, drag.current.oy + event.clientY - drag.current.y);
          }}
          onPointerUp={() => {
            drag.current = null;
          }}
          role="application"
          aria-label="Drag to move the photo"
        >
          <img src={source} alt="" aria-hidden draggable={false} className="pointer-events-none absolute inset-0 size-full select-none object-cover" style={{ filter: "blur(18px)", transform: "scale(1.15)" }} />
          <img
            ref={imgRef}
            src={source}
            alt=""
            draggable={false}
            className="pointer-events-none select-none"
            style={fitted.w ? { position: "absolute", left: imgLeft, top: imgTop, width: fitted.w, height: fitted.h, maxWidth: "none" } : { position: "absolute", width: 0, height: 0, opacity: 0 }}
            onLoad={(event) => setNatural({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
          />
          {frame > 0 && (
            <div className="pointer-events-none absolute" style={{ left: frameX, top: frameY, width: frame, height: frame, border: "1.5px dashed rgba(255,255,255,0.95)", boxShadow: "0 0 0 999px rgba(0,0,0,0.28)" }}>
              <span className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
              <span className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
              <span className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
              <span className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
            </div>
          )}
        </div>
        <button
          type="button"
          className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full bg-white text-[#121211]"
          aria-label="Done"
          onClick={() => {
            const img = imgRef.current;
            const imgLeftNow = (stage.w - fitted.w) / 2 + placed.current.x;
            const imgTopNow = (stage.h - fitted.h) / 2 + placed.current.y;
            if (img?.naturalWidth && fitted.w && frame) onCommit(cropFrame(img, imgLeftNow, imgTopNow, fitted.w, fitted.h, frame, frameX, frameY));
            onDone();
          }}
        >
          <Check className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ProfilePicture() {
  const { profile } = useAppState();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [source, setSource] = useState<string | null>(null);

  function openAdjust(url: string) {
    setSource(url);
    setEditing(true);
    setError(null);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("This image is too heavy to upload.");
      return;
    }
    try {
      const url = await readImageFile(file);
      const size = await measureImage(url);
      if (size.w > MAX_EDGE || size.h > MAX_EDGE) {
        setError("This image is too large to upload.");
        return;
      }
      actions.updateProfile({ avatar: null, avatarOriginal: url });
      openAdjust(url);
    } catch {
      setError("That image couldn't be read. Try a JPEG or PNG.");
    }
  }

  return (
    <div className="mb-5 min-w-0 max-w-full">
      {editing && source ? (
        <PhotoAdjust key={source} source={source} onCommit={(avatar) => actions.updateProfile({ avatar, avatarOriginal: source })} onDone={() => setEditing(false)} />
      ) : (
        <div className="relative mx-auto size-24">
          <span className="grid size-24 place-items-center overflow-hidden rounded-full bg-white/10 ring-1 ring-inset ring-white/15">
            {profile.avatar ? <img src={profile.avatar} alt="" className="size-full object-cover" /> : <UserRound className="size-8 text-white/80" aria-hidden />}
          </span>
          <button type="button" className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full bg-white text-[#121211]" aria-label={profile.avatar || profile.avatarOriginal ? "Edit photo" : "Add photo"} onClick={() => (profile.avatarOriginal || profile.avatar ? openAdjust(profile.avatarOriginal || profile.avatar || "") : fileRef.current?.click())}>
            <Pencil className="size-4" aria-hidden />
          </button>
        </div>
      )}
      {editing && (
        <div className="mt-4 flex min-w-0 gap-2">
          <button type="button" className="btn-ghost h-11 min-w-0 flex-1 px-3" onClick={() => fileRef.current?.click()}>Change</button>
          <button
            type="button"
            className="btn-ghost h-11 min-w-0 flex-1 px-3"
            onClick={() => {
              actions.updateProfile({ avatar: null, avatarOriginal: null });
              setSource(null);
              setEditing(false);
            }}
          >
            Remove
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-red-300">{error}</p>}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(event) => void onFile(event)} />
    </div>
  );
}

function Editor({ notice, onSaved, onDismiss }: { notice: Notice | null; onSaved: (n: Notice) => void; onDismiss: () => void }) {
  const state = useAppState();
  const today = useToday();
  const latest = sortedWeights(state.weights).at(-1) ?? null;
  const [d, setD] = useState<ProfileDraft>(() => profileToDraft(state.profile, latest?.weightKg ?? null));
  const [g, setG] = useState<GoalDraft>(() => goalToDraft(state.goal, state.profile.unitSystem));
  const [errors, setErrors] = useState<Errors>({});

  const setProfile = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => setD((p) => ({ ...p, [k]: v }));
  const setGoal = <K extends keyof GoalDraft>(k: K, v: GoalDraft[K]) => setG((p) => ({ ...p, [k]: v }));

  function saveProfile(regenerate: boolean) {
    const problems = { ...validateAbout(d), ...validateBody(d), ...validateHealth(d), ...validateTarget(g, d.unitSystem) };
    setErrors(problems);
    const firstProblem = Object.values(problems)[0];
    if (firstProblem) {
      onSaved({ message: firstProblem, flags: [] });
      requestAnimationFrame(() => document.querySelector("[data-invalid]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    const ageRecordedOn = String(state.profile.age) === d.age && state.profile.ageRecordedOn ? state.profile.ageRecordedOn : today;
    const profile = draftToProfile(d, ageRecordedOn);
    const weightKg = draftWeightKg(d)!;
    const goal = regenerate ? draftToGoal(g, d, newId(), Date.now()) : null;
    const current = getState();
    const plan = goal
      ? programme({
          id: newId(),
          version: Math.max(0, ...current.plans.map((p) => p.version)) + 1,
          profile,
          goal,
          weightKg,
          effectiveFrom: today,
          reason: current.goal?.type !== goal.type ? "Goal changed" : "Profile or goal updated",
          now: Date.now(),
        })?.plan ?? null
      : null;
    if (regenerate && !plan) {
      onSaved({ message: "Height, age and sex are needed before a plan can be made.", flags: [] });
      return;
    }

    actions.updateProfile(profile);
    if (profile.mealsPerDay) actions.setMealsPerDay(profile.mealsPerDay);
    if (!latest || Math.abs(latest.weightKg - weightKg) >= 0.05)
      actions.logWeight({ id: newId(), date: today, weightKg: Math.round(weightKg * 10) / 10, timestamp: Date.now(), timezone: profile.timezone, source: "manual" });

    if (!regenerate || !goal || !plan) {
      onSaved({ message: "Profile saved.", flags: [] });
      return;
    }
    if (current.onboarded) actions.setGoalAndPlan(goal, plan);
    else actions.completeOnboarding(profile, goal, { id: newId(), date: today, weightKg, timestamp: Date.now(), timezone: profile.timezone }, plan);
    onSaved({ message: `Plan V${plan.version} is ready. Earlier plans and your history stay as they were.`, flags: plan.flags });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardTitle>About you</CardTitle>
          <ProfilePicture />
          <AboutFields d={d} set={setProfile} errors={errors} />
        </Card>
        <Card>
          <CardTitle>Body & locale</CardTitle>
          <BodyFields d={d} set={setProfile} errors={errors} />
        </Card>
      </div>
      <Card>
        <CardTitle>Goal</CardTitle>
        <GoalPicker value={g.type} onChange={(t) => setGoal("type", t)} />
        <div className="mt-6">
          <TargetFields g={g} set={setGoal} unit={d.unitSystem} errors={errors} />
        </div>
      </Card>
      <Card>
        <CardTitle>Eating, injuries and health</CardTitle>
        <HealthFields d={d} set={setProfile} errors={errors} />
      </Card>
      <Card>
        <CardTitle>Training setup</CardTitle>
        <TrainingFields g={g} set={setGoal} d={d} setProfile={setProfile} />
      </Card>
      <div className="glass grid gap-3 rounded-card p-4">
        <p className="flex items-start justify-between gap-3 text-sm text-white/70" role="status">
          <span>{notice?.message ?? "Goal, schedule or body changes take effect when you regenerate your plan."}</span>
          {notice && (
            <button type="button" className="shrink-0 text-xs text-white/50" onClick={onDismiss}>
              Close
            </button>
          )}
        </p>
        <button type="button" className="btn-primary h-12 w-full" onClick={() => saveProfile(true)}>
          <RefreshCw className="size-4" aria-hidden /> Save & regenerate plan
        </button>
        <button type="button" className="btn-ghost h-12 w-full" onClick={() => saveProfile(false)}>
          <Check className="size-4" aria-hidden /> Save profile
        </button>
      </div>
      <FlagList flags={notice?.flags ?? []} />
    </div>
  );
}

export function ProfileSettings() {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    if (!notice || notice.flags.length > 0) return;
    if (!notice.message.startsWith("Profile saved") && !notice.message.startsWith("Plan V")) return;
    const timer = window.setTimeout(() => setNotice(null), 1600);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <Editor notice={notice} onSaved={setNotice} onDismiss={() => setNotice(null)} />;
}
