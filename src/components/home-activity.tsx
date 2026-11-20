"use client";

import { type FormEvent, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Footprints, HeartPulse, Plus } from "lucide-react";
import { calculateStepExpenditure, isDeviceSource } from "@/calculations/energy";
import { lastNDays, weekdayShort } from "@/lib/date";
import { useDaySummary, useToday } from "@/lib/hooks";
import { actions, newId, useAppState } from "@/lib/store";
import type { DataSource, LocalDate } from "@/lib/types";
import { formatDistance } from "@/lib/units";
import { BarChart } from "./charts";
import { DateNav } from "./date-nav";
import { EnergyBreakdown } from "./energy-breakdown";
import { Segmented, cn } from "./ui";
import { ProgressView, type ProgressSection } from "./progress-view";

const SOURCES: { value: DataSource; label: string }[] = [
  { value: "manual", label: "Manual" },
  { value: "phone", label: "Phone" },
  { value: "wearable", label: "Wearable" },
  { value: "health_platform", label: "Health app" },
];

const KM_PER_MI = 1.609344;

function ActivityForm({ date }: { date: LocalDate }) {
  const { activity, profile } = useAppState();
  const existing = activity.find((a) => a.date === date);
  const imperial = profile.unitSystem === "imperial";
  const [steps, setSteps] = useState(existing?.steps != null ? String(existing.steps) : "");
  const [distance, setDistance] = useState(existing?.distanceKm != null ? String(Math.round((imperial ? existing.distanceKm / KM_PER_MI : existing.distanceKm) * 100) / 100) : "");
  const [source, setSource] = useState<DataSource>(existing?.source ?? "manual");
  const [active, setActive] = useState(existing?.activeCalories != null ? String(existing.activeCalories) : "");
  const [minutes, setMinutes] = useState(existing?.activeMinutes != null ? String(existing.activeMinutes) : "");
  const [saved, setSaved] = useState(false);
  const device = source === "wearable" || source === "health_platform";

  function save(e: FormEvent) {
    e.preventDefault();
    const s = steps.trim() ? Math.max(0, Math.round(Number(steps))) : null;
    const d = distance.trim() ? Math.max(0, Number(distance) * (imperial ? KM_PER_MI : 1)) : null;
    const a = device && active.trim() ? Math.max(0, Math.round(Number(active))) : null;
    const m = minutes.trim() ? Math.max(1, Math.round(Number(minutes))) : null;
    actions.logActivity({ id: existing?.id ?? newId(), date, steps: s, distanceKm: d, activeMinutes: m, activeCalories: a, source, timestamp: Date.now(), timezone: profile.timezone });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div>
        <span className="label">Source</span>
        <Segmented size="sm" value={source} onChange={setSource} options={SOURCES} />
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <div className="min-w-0">
          <label htmlFor="home-steps" className="label">Steps</label>
          <input id="home-steps" type="number" inputMode="numeric" min={0} className="field" value={steps} onChange={(e) => setSteps(e.target.value)} placeholder="e.g. 8500" />
        </div>
        <div className="min-w-0">
          <label htmlFor="home-dist" className="label">Distance ({imperial ? "mi" : "km"}, optional)</label>
          <input id="home-dist" type="number" inputMode="decimal" step="0.01" min={0} className="field" value={distance} onChange={(e) => setDistance(e.target.value)} />
        </div>
      </div>
      <div>
        <label htmlFor="home-minutes" className="label">Walking / moving time (min, optional)</label>
        <input id="home-minutes" type="number" inputMode="numeric" min={1} max={1440} className="field" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="e.g. 75" />
        <p className="mt-1.5 text-xs text-white/45">With time, Ostin works out your pace: brisk walking and running cost more per km than strolling.</p>
      </div>
      {device && (
        <div>
          <label htmlFor="home-active" className="label">Active calories from device (optional)</label>
          <input id="home-active" type="number" inputMode="numeric" min={0} className="field" value={active} onChange={(e) => setActive(e.target.value)} />
          <p className="mt-1.5 text-xs text-white/45">When provided, this replaces Ostin&apos;s step and workout estimates for the day so nothing is counted twice.</p>
        </div>
      )}
      <button type="submit" className="btn-primary w-full">
        <Check className="size-4" aria-hidden /> {saved ? "Saved" : "Save activity"}
      </button>
    </form>
  );
}

function RecoveryForm({ date }: { date: LocalDate }) {
  const { recovery, profile } = useAppState();
  const existing = recovery.find((r) => r.date === date);
  const [sleep, setSleep] = useState(existing?.sleepHours != null ? String(existing.sleepHours) : "");
  const [rhr, setRhr] = useState(existing?.restingHr != null ? String(existing.restingHr) : "");
  const [hrv, setHrv] = useState(existing?.hrv != null ? String(existing.hrv) : "");
  const [stress, setStress] = useState<number>(existing?.stress ?? 0);
  const [saved, setSaved] = useState(false);
  const num = (v: string) => (v.trim() ? Number(v) : null);

  function save(e: FormEvent) {
    e.preventDefault();
    actions.logRecovery({
      id: existing?.id ?? newId(),
      date,
      sleepHours: num(sleep),
      restingHr: num(rhr),
      hrv: num(hrv),
      stress: stress || null,
      source: "manual",
      timestamp: Date.now(),
      timezone: profile.timezone,
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid min-w-0 grid-cols-3 gap-3">
        <div className="min-w-0">
          <label htmlFor="home-sleep" className="label">Sleep (h)</label>
          <input id="home-sleep" type="number" step="0.1" min={0} max={16} className="field" value={sleep} onChange={(e) => setSleep(e.target.value)} />
        </div>
        <div className="min-w-0">
          <label htmlFor="home-rhr" className="label">Resting HR</label>
          <input id="home-rhr" type="number" min={25} max={150} className="field" value={rhr} onChange={(e) => setRhr(e.target.value)} />
        </div>
        <div className="min-w-0">
          <label htmlFor="home-hrv" className="label">HRV (ms)</label>
          <input id="home-hrv" type="number" min={0} max={300} className="field" value={hrv} onChange={(e) => setHrv(e.target.value)} />
        </div>
      </div>
      <div>
        <span className="label">Stress</span>
        <Segmented size="sm" value={stress} onChange={setStress} options={[{ value: 0, label: "—" }, ...[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))]} />
      </div>
      <button type="submit" className="btn-ghost w-full">
        <Check className="size-4" aria-hidden /> {saved ? "Saved" : "Save recovery"}
      </button>
    </form>
  );
}

const RED = "#D41514";
const SILVER = "#CDCBCA";
const GRAPHITE = "#8E8C8B";

function count(value: number) {
  return Math.round(value).toLocaleString("en-US");
}

function hours(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function StepRing({ value, max }: { value: number; max: number }) {
  const radius = 30;
  const circ = 2 * Math.PI * radius;
  const filled = (max > 0 ? Math.max(0, Math.min(1, value / max)) : 0) * circ;
  return (
    <div className="relative grid size-[92px] shrink-0 place-items-center">
      <svg viewBox="0 0 76 76" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="38" cy="38" r={radius} fill="none" stroke="rgba(205,203,202,0.12)" strokeWidth="6" />
        <circle cx="38" cy="38" r={radius} fill="none" stroke={RED} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${filled} ${circ}`} transform="rotate(-90 38 38)" style={{ filter: "drop-shadow(0 0 6px #D41514)" }} />
      </svg>
      <div className="text-center leading-none">
        <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/55">Today</p>
        <p className="stat-num mt-1 text-[15px] leading-none">{count(value)}</p>
        <p className="mt-0.5 text-[9px] tabular-nums text-white/55">/ {count(max)}</p>
      </div>
    </div>
  );
}

function Meter({ label, value, max, unit, color, known }: { label: string; value: number; max: number; unit: string; color: string; known: boolean }) {
  const pct = known && max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const shown = known ? (unit === "h" ? hours(value) : count(value)) : "—";
  const cap = max > 0 ? (unit === "h" ? hours(max) : count(max)) : "—";
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1.5 text-white/80">
          <span className="size-1.5 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 6px ${color}` }} />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 tabular-nums text-white/70">{max > 0 ? `${shown} / ${cap} ${unit}` : `${shown} ${unit}`}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
      </div>
    </div>
  );
}

function HomeRing({ pct, color, value, detail }: { pct: number; color: string; value: string; detail: string }) {
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  const filled = Math.max(0, Math.min(1, pct)) * circ;
  return (
    <div className="relative mx-auto grid aspect-square w-full max-w-[78px] place-items-center">
      <svg viewBox="0 0 72 72" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="36" cy="36" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="5" />
        <circle cx="36" cy="36" r={radius} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeDasharray={`${filled} ${circ}`} transform="rotate(-90 36 36)" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
      </svg>
      <div className="relative text-center leading-none">
        <p className="text-[13px] font-semibold tabular-nums">{value}</p>
        <p className="mt-1 max-w-full break-words px-0.5 text-[8px] leading-tight tabular-nums text-white/50">{detail}</p>
      </div>
    </div>
  );
}

/** Home summary. The log, the report, and the chart open on the activity page. */
export function HomeActivity() {
  const { recovery } = useAppState();
  const today = useToday();
  const summary = useDaySummary(today);
  const act = summary.activity;
  const steps = act?.steps ?? null;
  const stepTarget = summary.info.plan?.targets.steps ?? 0;
  const sleep = recovery.find((row) => row.date === today)?.sleepHours ?? null;
  const sleepTarget = summary.info.plan?.targets.sleepHours?.[1] ?? 0;

  return (
    <article id="activity" className="glass min-w-0 max-w-full px-3.5 py-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">
            <Footprints className="size-3.5 text-[#D41514]" aria-hidden /> Activity
          </p>
          <p className="mt-0.5 text-[12px] text-white/45">Today&apos;s movement</p>
        </div>
        <span className="chip">{steps != null ? "Logged" : "Not logged"}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-1">
        {[
          { label: "Steps", color: RED, value: steps != null ? count(steps) : "—", target: stepTarget, detail: stepTarget > 0 ? ` / ${count(stepTarget)}` : " steps", pct: stepTarget > 0 && steps != null ? steps / stepTarget : 0 },
          { label: "Sleep", color: SILVER, value: sleep != null ? hours(sleep) : "—", target: sleepTarget, detail: sleepTarget > 0 ? ` / ${hours(sleepTarget)} h` : " h", pct: sleepTarget > 0 && sleep != null ? sleep / sleepTarget : 0 },
        ].map((item) => (
          <div key={item.label} className="min-w-0 text-center">
            <HomeRing pct={item.pct} color={item.color} value={item.value} detail={item.detail} />
            <p className="mt-1 text-[11px] text-white/70">{item.label}</p>
            <p className="text-[10px] tabular-nums text-white/40">{item.value === "—" || item.target <= 0 ? "—" : `${Math.max(0, Math.min(100, Math.round(item.pct * 100)))}%`}</p>
          </div>
        ))}
      </div>
      <Link href="/activity" className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-control border border-[#CDCBCA]/30 bg-white/[0.04] text-[13px] font-semibold text-[#F8F9FA]">
        <Plus className="size-3.5" aria-hidden /> Log Activity <ArrowRight className="size-3.5" aria-hidden />
      </Link>
      <p className="mt-2 text-center text-[10px] leading-snug text-white/40">Track your steps, energy, and recovery.</p>
    </article>
  );
}

/** Steps, the day's energy report, recovery, and the 14-day progress batch. */
export function ActivityView() {
  const { activity, profile, recovery } = useAppState();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState<"log" | "recovery" | "progress">("log");
  const [progressSection, setProgressSection] = useState<ProgressSection>("report");
  const summary = useDaySummary(date);
  const target = summary.info.plan?.targets.steps ?? 0;
  const sleepBand = summary.info.plan?.targets.sleepHours;
  const sleepTarget = sleepBand?.[1] ?? 0;
  const days = lastNDays(14, today);
  const stepSeries = days.map((d) => ({ label: weekdayShort(d).slice(0, 2), value: activity.find((a) => a.date === d)?.steps ?? 0 }));
  const recorded = days.map((d) => activity.find((a) => a.date === d)?.steps).filter((v): v is number => v != null);
  const avg = recorded.length ? Math.round(recorded.reduce((a, b) => a + b, 0) / recorded.length) : null;
  const act = summary.activity;
  const steps = act?.steps ?? 0;
  const sleepEntry = recovery.find((row) => row.date === date)?.sleepHours;
  const sleep = sleepEntry ?? 0;
  const est =
    act?.steps != null && summary.weight.value != null && profile.heightCm != null
      ? calculateStepExpenditure({ steps: act.steps, weightKg: summary.weight.value, heightCm: profile.heightCm, sex: profile.sex, distanceKm: act.distanceKm, durationMin: act.activeMinutes })
      : null;
  const recent = [...recovery].filter((r) => r.date <= today && r.date !== date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  const left = target > 0 && act?.steps != null ? Math.round(target - act.steps) : null;
  let balance = "Finish your plan to see today's step target.";
  if (target > 0 && act?.steps == null) balance = `Nothing is logged. ${count(target)} steps is still open.`;
  else if (left != null && left > 0) balance = `${count(left)} steps left.`;
  else if (left != null) balance = `${count(Math.abs(left))} steps over today's target.`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-[11rem] flex-1">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#CDCBCA]">
            <Footprints className="size-3.5" aria-hidden /> Steps · Energy · Recovery
          </p>
          <h1 className="mt-2 text-[34px] font-semibold leading-[1.02] tracking-[-0.03em]">
            Move Your
            <br />
            <span className="text-[#CDCBCA]">Day</span>
          </h1>
          <p className="mt-2 text-[13px] text-white/70">Log the day. See what it cost.</p>
        </div>
        <div className="flex min-w-[210px] flex-1 items-center gap-3">
          <StepRing value={steps} max={target} />
          <div className="grid min-w-0 flex-1 gap-2">
            <Meter label="Sleep" value={sleep} max={sleepTarget} unit="h" color={SILVER} known={sleepEntry != null} />
            <Meter label="Moving" value={est?.kcal ?? 0} max={0} unit="kcal" color={GRAPHITE} known={est != null} />
          </div>
        </div>
      </div>
      <p className="text-[13px] font-semibold text-[#CDCBCA]">{balance}</p>
      {est && (
        <p className="text-[12px] text-white/55">
          ≈ {formatDistance(est.distanceKm, profile.unitSystem)}
          {est.paceKmh != null ? ` at ${profile.unitSystem === "imperial" ? `${(est.paceKmh / KM_PER_MI).toFixed(1)} mph` : `${est.paceKmh} km/h`}` : ""} · ~{est.kcal} kcal of movement
          {act && isDeviceSource(act.source) ? " (device steps)" : ""}
        </p>
      )}

      <div className="border-t border-white/20 pt-1" role="tablist">
        <div className="flex min-w-0 items-stretch">
        {(
          [
            { id: "log", label: "Log Activity" },
            { id: "recovery", label: "Recovery" },
            { id: "progress", label: "Progress" },
          ] as const
        ).map((item, index) => (
          <div key={item.id} className="flex min-w-0 flex-1 items-stretch">
            {index > 0 && <span className="w-px shrink-0 self-stretch bg-white/20" aria-hidden />}
            <button
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                "min-w-0 flex-1 px-1 py-1 text-center font-tab text-sm font-medium leading-tight",
                tab === item.id ? "text-[#F8F9FA] [text-shadow:0_0_8px_rgba(212,21,20,0.95)]" : "text-white/45",
              )}
            >
              {item.label}
            </button>
          </div>
        ))}
        </div>
      </div>

      {tab === "log" && (
        <>
          <section className="glass min-w-0 max-w-full p-4 ![background:linear-gradient(160deg,rgb(205_203_202/0.06),rgb(205_203_202/0.015)_55%),rgb(16_16_16/0.62)]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Log activity</h2>
              <DateNav date={date} today={today} onChange={setDate} />
            </div>
            <ActivityForm key={date} date={date} />
          </section>

          <section className="glass min-w-0 max-w-full p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold">{date === today ? "Today" : "This day"}</h2>
              <p className="text-[12px] text-white/55">{act?.steps != null ? `${count(act.steps)} steps` : "Not logged"}</p>
            </div>
            <EnergyBreakdown summary={summary} />
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[13px] font-semibold">14-day progress</p>
                <span className="text-[10px] text-white/50">{avg != null ? `Avg ${avg.toLocaleString()} on ${recorded.length} recorded days` : "No step data yet"}</span>
              </div>
              <BarChart data={stepSeries} />
              <p className="mt-2 text-xs text-white/40">Days without data show as empty bars and are excluded from the average.</p>
            </div>
          </section>
        </>
      )}

      {tab === "recovery" && (
        <>
          <section className="glass min-w-0 max-w-full p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-1.5 text-[15px] font-semibold">
                <HeartPulse className="size-4 shrink-0 text-white/50" aria-hidden /> Recovery
              </h2>
              <DateNav date={date} today={today} onChange={setDate} />
            </div>
            <RecoveryForm key={`recovery-${date}`} date={date} />
          </section>

          <section>
            <h2 className="mb-2 text-[13px] font-semibold text-white/80">Recent recovery</h2>
            {recent.length === 0 ? (
              <p className="text-sm text-white/50">Earlier recovery shows up here after you log it.</p>
            ) : (
              <ul className="divide-y divide-white/10 text-sm">
                {recent.map((r) => (
                  <li key={r.id} className="flex min-w-0 justify-between gap-3 py-2.5">
                    <span className="text-white/60">{weekdayShort(r.date)}</span>
                    <span className="min-w-0 truncate tabular-nums text-white">
                      {r.sleepHours != null ? `${r.sleepHours} h` : "—"} · {r.restingHr != null ? `${r.restingHr} bpm` : "—"} · stress {r.stress ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {tab === "progress" && (
        <div className="min-w-0 max-w-full space-y-4">
          <div className="border-t border-white/20 pt-3" role="tablist" aria-label="Progress sections">
            <div className="flex min-w-0 items-stretch">
            {(
              [
                ["report", "Monthly report"],
                ["weight", "Body weight"],
                ["consistency", "Consistency"],
              ] as const
            ).map(([id, label], index) => (
              <div key={id} className="flex min-w-0 flex-1 items-stretch">
                {index > 0 && <span className="w-px shrink-0 self-stretch bg-white/20" aria-hidden />}
                <button
                  type="button"
                  role="tab"
                  aria-selected={progressSection === id}
                  onClick={() => setProgressSection(id)}
                  className={cn(
                    "min-w-0 flex-1 whitespace-nowrap px-1 py-2 text-center text-[12px] font-semibold leading-tight",
                    progressSection === id ? "text-[#F8F9FA] [text-shadow:0_0_8px_rgba(248,249,250,0.95)]" : "text-white/45",
                  )}
                >
                  {label}
                </button>
              </div>
            ))}
            </div>
          </div>
          <ProgressView section={progressSection} />
        </div>
      )}
    </div>
  );
}
