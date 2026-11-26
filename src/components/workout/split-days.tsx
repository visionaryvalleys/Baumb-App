"use client";

import { useState } from "react";
import { groupsInSplit, joinGroups, MUSCLE_PICKS, splitLabel, splitsForWeek, type MusclePick } from "@/calculations/day-split";
import { buildSplitSession, exerciseDayNote, prescribe } from "@/calculations/workout";
import { goalConfig } from "@/data/goals";
import { EXERCISES, getExercise } from "@/lib/exercises";
import { actions, useAppState } from "@/lib/store";
import type { ExercisePrescription } from "@/lib/types";
import { Card, cn } from "../ui";

const DAY_COUNTS = [1, 2, 3, 4, 5, 6] as const;

export function DayCount({ days, saved }: { days: number; saved: string[] | undefined }) {
  return (
    <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label="Training days">
      {DAY_COUNTS.map((count) => (
        <button
          key={count}
          type="button"
          aria-pressed={days === count}
          className={cn(
            "grid size-7 place-items-center rounded-full border text-[11px] font-semibold",
            days === count ? "border-[#D41514] bg-[#D41514] text-white" : "border-white/20 text-white/70",
          )}
          onClick={() => actions.setTrainingDays(count, splitsForWeek(count, saved))}
        >
          {count}
        </button>
      ))}
    </div>
  );
}

export function SplitDays({ pick = false }: { pick?: boolean }) {
  const { goal, profile, plans, activePlanId, workouts, recovery } = useAppState();
  const days = Math.min(6, goal?.daysPerWeek ?? plans.find((plan) => plan.id === activePlanId)?.goal.daysPerWeek ?? 4);
  const splits = splitsForWeek(days, goal?.daySplits);
  const [editing, setEditing] = useState<number | null>(null);
  const place = goal?.trainingPlace ?? null;
  const access = place === "home" ? "bodyweight" : place === "gym" ? "full_gym" : profile.equipment;
  const minutes = goal?.sessionMinutes ?? 45;
  const plan = plans.find((item) => item.id === activePlanId) ?? null;

  function exercisesFor(index: number, splitId: string): ExercisePrescription[] {
    const saved = goal?.dayRoutines?.[index];
    if (saved && saved.splitId === splitId) return saved.exercises;
    if (!goal) return [];
    return buildSplitSession(splitId, goal, access, minutes, {
      sex: profile.sex,
      weightKg: plan?.bodyWeightKg ?? 75,
      injuries: profile.injuries,
      conditions: profile.conditions,
      workouts,
      recovery,
    });
  }

  function toggleGroup(index: number, group: MusclePick) {
    const current = groupsInSplit(splits[index]);
    const next = current.includes(group) ? current.filter((item) => item !== group) : [...current, group];
    if (next.length === 0) return;
    const copy = splits.slice();
    copy[index] = joinGroups(next);
    actions.setDaySplits(copy);
  }

  function saveExercises(index: number, splitId: string, exercises: ExercisePrescription[]) {
    actions.setDayRoutine(index, { splitId, exercises });
  }

  function addExercise(index: number, splitId: string, exerciseId: string) {
    const exercise = getExercise(exerciseId);
    if (!exercise || !goal) return;
    const current = exercisesFor(index, splitId);
    if (current.some((item) => item.exerciseId === exerciseId)) return;
    saveExercises(index, splitId, [...current, prescribe(exercise, goalConfig(goal.type).repScheme, goal.experience)]);
  }

  return (
    <Card>
      <h2 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">{pick ? "Training days" : "This week"}</h2>
      {pick && <p className="mt-2 text-xs leading-relaxed text-white/50">Choose up to six days. One day stays a rest day.</p>}
      <div className="mt-3">
        <DayCount days={days} saved={goal?.daySplits} />
      </div>
      <ul className="mt-4 min-w-0 space-y-2">
        {splits.map((id, index) => {
          const open = editing === index;
          const selected = groupsInSplit(id);
          const exercises = pick ? exercisesFor(index, id) : [];
          const names = exercises.map((item) => getExercise(item.exerciseId)?.name ?? item.exerciseId);
          return (
            <li key={`${index}-${id}`} className="min-w-0 max-w-full rounded-[16px] border border-white/10 bg-white/[0.03] px-3 py-3">
              <div className="flex min-w-0 items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#CDCBCA]">Day {index + 1}</div>
                  <div className="truncate text-sm font-semibold text-[#F8F9FA]">{splitLabel(id)}</div>
                </div>
                <button
                  type="button"
                  className="grid h-8 shrink-0 place-items-center rounded-lg border border-dashed border-white/45 px-2.5 text-[11px] font-semibold text-[#F8F9FA]"
                  aria-expanded={open}
                  aria-label={`Edit Day ${index + 1} split`}
                  onClick={() => setEditing(open ? null : index)}
                >
                  {open ? "Close" : "Edit"}
                </button>
              </div>
              {pick && !open && names.length > 0 && <p className="mt-1.5 break-words text-[11px] leading-snug text-white/50">{names.join(" · ")}</p>}
              {open && (
                <div className="mt-3 min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Muscles</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {MUSCLE_PICKS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={selected.includes(option.id)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs",
                          selected.includes(option.id) ? "border-brand bg-brand/20 text-[#F8F9FA]" : "border-white/15 text-[#CDCBCA]",
                        )}
                        onClick={() => toggleGroup(index, option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                  {pick && <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Exercises</p>}
                  {pick && <ul className="mt-2 space-y-2">
                    {exercises.map((item) => {
                      const exercise = getExercise(item.exerciseId);
                      const verdict = exercise ? exerciseDayNote(exercise, id) : null;
                      return (
                        <li key={item.exerciseId} className="min-w-0">
                          <div className="flex min-w-0 items-center justify-between gap-2">
                            <span className="min-w-0 break-words text-sm text-[#F8F9FA]">{exercise?.name ?? item.exerciseId}</span>
                            <button
                              type="button"
                              className="shrink-0 text-xs text-[#CDCBCA]"
                              aria-label={`Remove ${exercise?.name ?? "exercise"}`}
                              onClick={() => saveExercises(index, id, exercises.filter((entry) => entry.exerciseId !== item.exerciseId))}
                            >
                              Remove
                            </button>
                          </div>
                          {verdict && <p className={cn("mt-0.5 break-words text-[11px] leading-snug", verdict.fits ? "text-white/45" : "text-[#E0B07A]")}>{verdict.detail}</p>}
                        </li>
                      );
                    })}
                  </ul>}
                  {pick && <label className="mt-3 block min-w-0 text-xs text-[#CDCBCA]">
                    Add an exercise
                    <select
                      className="field mt-1 h-11 w-full min-w-0 text-sm"
                      value=""
                      onChange={(event) => {
                        const exerciseId = event.target.value;
                        if (exerciseId) addExercise(index, id, exerciseId);
                      }}
                    >
                      <option value="">Choose</option>
                      {EXERCISES.map((exercise) => (
                        <option key={exercise.id} value={exercise.id}>
                          {exercise.name}
                        </option>
                      ))}
                    </select>
                  </label>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
