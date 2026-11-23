"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { musclesFor } from "@/lib/anatomy";
import { getExercise } from "@/lib/exercises";

const VIEW_W = 360;
const VIEW_H = 220;
const NEUTRAL = "#9AABBA";
const PRIMARY = "#D41514";
const SECONDARY = "#E2B15A";
const METAL = "#C5CED6";

type Pose = {
  x: number;
  y: number;
  torso: number;
  thigh: number;
  shin: number;
  arm: number;
  fore: number;
  backThigh?: number;
  backShin?: number;
};

type Pt = { x: number; y: number };

function pose(x: number, y: number, torso: number, thigh: number, shin: number, arm: number, fore: number, backThigh?: number, backShin?: number): Pose {
  return { x, y, torso, thigh, shin, arm, fore, backThigh, backShin };
}

/** Published only after a fixed, reviewed movement asset exists. The lat pulldown has none, so its drawing stays off the card. */
export function approvedDemo(exerciseId: string): boolean {
  return exerciseId !== "lat-pulldown" && demoKind(exerciseId) != null;
}

/** Which movement this exercise demonstrates. Same pattern can share a motion; the gear and muscles still follow the exercise. */
export function demoKind(exerciseId: string): string | null {
  const exercise = getExercise(exerciseId);
  if (!exercise) return null;
  const id = exercise.id;
  if (id === "leg-press") return "leg-press";
  if (id === "hip-thrust" || id === "glute-bridge" || id === "single-leg-glute-bridge") return "hip-thrust";
  if (id === "leg-extension") return "leg-extension";
  if (id === "leg-curl" || id === "lying-leg-curl" || id === "seated-leg-curl") return "leg-curl";
  if (id === "calf-raise" || id === "seated-calf-raise") return "calf-raise";
  if (id === "cable-fly" || id === "db-fly" || id === "pec-deck") return "fly";
  if (id === "pull-up" || id === "chin-up") return "pull-up";
  if (id === "db-pullover") return "pullover";
  if (id === "straight-arm-pulldown") return "straight-pulldown";
  if (id === "lateral-raise" || id === "cable-lateral-raise") return "lateral-raise";
  if (id === "front-raise") return "front-raise";
  if (id === "db-shrug") return "shrug";
  if (id === "face-pull" || id === "reverse-fly" || id === "reverse-pec-deck") return "reverse-fly";
  if (id === "overhead-db-extension" || id === "overhead-cable-extension") return "overhead-extension";
  if (id === "skull-crusher") return "skull-crusher";
  if (id === "dips" || id === "bench-dip") return "dip";
  if (id === "plank" || id === "side-plank") return "plank";
  if (id === "dead-bug" || id === "bird-dog") return "dead-bug";
  if (id === "hanging-leg-raise" || id === "hanging-knee-raise") return "leg-raise";
  if (id === "cable-crunch" || id === "crunch" || id === "reverse-crunch" || id === "ab-wheel") return "crunch";
  if (id === "kettlebell-swing") return "swing";
  if (id === "thruster") return "thruster";
  if (id === "burpee") return "burpee";
  if (id === "mountain-climber") return "climber";
  if (id === "rowing") return "rower";
  if (id === "cycling" || id === "elliptical" || id === "outdoor-cycling") return "cycle";
  if (id === "jump-rope") return "jump-rope";
  if (id === "running" || id === "treadmill-walk" || id === "treadmill-jog" || id === "stair-climber") return "run";
  if (id === "mobility-flow") return "mobility";
  switch (exercise.pattern) {
    case "squat":
      return "squat";
    case "hinge":
      return "hinge";
    case "lunge":
      return "lunge";
    case "horizontal_push":
      return "bench";
    case "vertical_pull":
      return "pulldown";
    case "horizontal_pull":
      return "row";
    case "vertical_push":
      return "overhead-press";
    case "shoulder_iso":
      return "lateral-raise";
    case "rear_delt":
      return "reverse-fly";
    case "biceps":
      return "curl";
    case "triceps":
      return "pushdown";
    case "quad_iso":
      return "leg-extension";
    case "hamstring_iso":
      return "leg-curl";
    case "calves":
      return "calf-raise";
    case "core":
      return "crunch";
    case "conditioning":
      return "run";
    default:
      return "mobility";
  }
}

const REPS: Record<string, [Pose, Pose]> = {
  "leg-press": [
    pose(132, 142, -2.55, -0.35, 0.2, -2.5, -1.7),
    pose(122, 150, -2.7, -0.85, -0.72, -2.6, -2.05),
  ],
  squat: [
    pose(168, 104, -1.6, 1.55, 1.6, 0.45, 1.15),
    pose(168, 140, -1.15, 0.5, 1.8, 0.2, 0.85),
  ],
  hinge: [
    pose(176, 102, -1.55, 1.58, 1.6, 1.2, 1.45),
    pose(156, 112, -0.45, 1.05, 1.4, 0.55, 1.05),
  ],
  "hip-thrust": [
    pose(168, 152, 0.15, 2.35, 1.5, 2.7, 2.4),
    pose(168, 132, -0.08, 3.05, 1.55, 2.9, 2.55),
  ],
  lunge: [
    pose(150, 100, -1.55, 1.7, 1.62, 1.25, 1.45, 2.15, 1.9),
    pose(150, 136, -1.4, 0.65, 1.8, 1.05, 1.3, 2.55, 1.15),
  ],
  "leg-extension": [
    pose(168, 128, -1.7, 0.85, 2.15, -2.4, -1.4),
    pose(168, 128, -1.7, 0.7, 0.45, -2.4, -1.4),
  ],
  "leg-curl": [
    pose(150, 124, 0.12, 0.15, -0.1, 2.6, 2.3),
    pose(150, 124, 0.12, 0.2, 1.7, 2.6, 2.3),
  ],
  "calf-raise": [
    pose(170, 112, -1.57, 1.57, 1.57, 0.3, 1.1),
    pose(170, 100, -1.57, 1.57, 1.25, 0.3, 1.1),
  ],
  bench: [
    pose(214, 146, 3.08, 0.35, 0.55, -1.05, -2.05),
    pose(214, 146, 3.08, 0.35, 0.55, -1.57, -1.57),
  ],
  fly: [
    pose(214, 146, 3.08, 0.35, 0.55, -0.35, -0.45),
    pose(214, 146, 3.08, 0.35, 0.55, -1.45, -1.7),
  ],
  pullover: [
    pose(200, 142, 3.05, 0.4, 0.6, -2.4, -2.5),
    pose(200, 142, 3.05, 0.4, 0.6, -0.8, -0.7),
  ],
  pulldown: [
    pose(176, 146, -1.62, 1.35, 1.55, -2.25, -1.85),
    pose(176, 146, -1.62, 1.35, 1.55, -0.55, 0.35),
  ],
  "straight-pulldown": [
    pose(176, 146, -1.62, 1.35, 1.55, -2.2, -2.05),
    pose(176, 146, -1.62, 1.35, 1.55, -0.15, 0.05),
  ],
  "pull-up": [
    pose(176, 154, -1.57, 1.5, 1.55, -2.15, -1.65),
    pose(176, 112, -1.5, 1.45, 1.5, 0.55, -2.3),
  ],
  row: [
    pose(168, 124, -0.7, 1.15, 1.45, 0.85, 0.95),
    pose(168, 124, -0.7, 1.15, 1.45, 2.45, 2.9),
  ],
  "overhead-press": [
    pose(168, 116, -1.57, 1.57, 1.57, -0.75, -2.25),
    pose(168, 116, -1.57, 1.57, 1.57, -1.57, -1.57),
  ],
  "lateral-raise": [
    pose(168, 116, -1.57, 1.57, 1.57, 1.35, 1.45),
    pose(168, 116, -1.57, 1.57, 1.57, 0.05, 0.1),
  ],
  "front-raise": [
    pose(168, 116, -1.57, 1.57, 1.57, 1.4, 1.5),
    pose(168, 116, -1.57, 1.57, 1.57, -0.35, -0.25),
  ],
  shrug: [
    pose(168, 118, -1.57, 1.57, 1.57, 0.35, 1.15),
    pose(168, 112, -1.57, 1.57, 1.57, 0.2, 1.0),
  ],
  "reverse-fly": [
    pose(168, 126, -0.65, 1.2, 1.45, 0.9, 1.0),
    pose(168, 126, -0.65, 1.2, 1.45, 2.6, 2.4),
  ],
  curl: [
    pose(168, 114, -1.57, 1.57, 1.57, 1.3, 1.5),
    pose(168, 114, -1.57, 1.57, 1.57, 1.22, -0.55),
  ],
  pushdown: [
    pose(168, 116, -1.57, 1.57, 1.57, 1.05, 0.15),
    pose(168, 116, -1.57, 1.57, 1.57, 1.15, 1.5),
  ],
  "overhead-extension": [
    pose(168, 116, -1.57, 1.57, 1.57, -0.45, 0.85),
    pose(168, 116, -1.57, 1.57, 1.57, -0.5, -0.55),
  ],
  "skull-crusher": [
    pose(210, 146, 3.08, 0.35, 0.55, -1.7, -0.4),
    pose(210, 146, 3.08, 0.35, 0.55, -1.7, -1.7),
  ],
  dip: [
    pose(168, 108, -1.35, 1.5, 1.55, 0.55, 1.7),
    pose(168, 142, -1.2, 1.35, 1.5, 1.15, 2.15),
  ],
  plank: [
    pose(150, 132, 0.06, 0.08, 0.12, 1.65, 1.6),
    pose(150, 130, -0.04, 0.06, 0.1, 1.65, 1.6),
  ],
  "dead-bug": [
    pose(170, 140, 3.1, 1.2, 1.45, -2.3, -2.1),
    pose(170, 140, 3.1, -0.45, -0.35, 0.35, 0.5),
  ],
  "leg-raise": [
    pose(176, 130, -1.57, 1.55, 1.6, -2.1, -1.6),
    pose(176, 130, -1.57, -0.35, -0.2, -2.1, -1.6),
  ],
  crunch: [
    pose(180, 148, 0.25, 1.15, 1.7, 2.4, 2.2),
    pose(180, 148, -0.65, 1.05, 1.85, 2.2, 1.8),
  ],
  swing: [
    pose(160, 130, -0.4, 1.05, 1.35, 0.7, 0.85),
    pose(172, 104, -1.5, 1.55, 1.58, -0.4, -0.25),
  ],
  thruster: [
    pose(168, 142, -1.15, 0.5, 1.8, -0.7, -2.2),
    pose(168, 108, -1.57, 1.57, 1.57, -1.57, -1.57),
  ],
  burpee: [
    pose(168, 140, -1.1, 0.55, 1.75, 1.2, 1.45),
    pose(150, 132, 0.08, 0.1, 0.12, 1.65, 1.6),
  ],
  mobility: [
    pose(168, 116, -1.57, 1.57, 1.57, 1.2, 1.0),
    pose(168, 116, -1.45, 1.4, 1.5, -0.8, -1.2),
  ],
};

function at(x: number, y: number, length: number, angle: number): Pt {
  return { x: x + Math.cos(angle) * length, y: y + Math.sin(angle) * length };
}

function mix(a: Pose, b: Pose, t: number): Pose {
  const n = (left: number, right: number) => left + (right - left) * t;
  const backThigh = a.backThigh == null || b.backThigh == null ? undefined : n(a.backThigh, b.backThigh);
  const backShin = a.backShin == null || b.backShin == null ? undefined : n(a.backShin, b.backShin);
  return {
    x: n(a.x, b.x),
    y: n(a.y, b.y),
    torso: n(a.torso, b.torso),
    thigh: n(a.thigh, b.thigh),
    shin: n(a.shin, b.shin),
    arm: n(a.arm, b.arm),
    fore: n(a.fore, b.fore),
    backThigh,
    backShin,
  };
}

function frame(kind: string, phase: number): Pose {
  if (kind === "run") {
    const s = Math.sin(phase * Math.PI * 2);
    return pose(168, 108 + Math.abs(s) * 4, -1.5, 1.15 + s * 0.85, 1.35 + Math.max(0, -s) * 0.65, 1.15 - s * 0.7, 1.3 - s * 0.35, 1.15 - s * 0.85, 1.35 + Math.max(0, s) * 0.65);
  }
  if (kind === "cycle") {
    const s = phase * Math.PI * 2;
    return pose(176, 132, -1.62, s, s + 0.9, -2.3, -1.6);
  }
  if (kind === "jump-rope") {
    const s = Math.sin(phase * Math.PI * 2);
    return pose(168, 112 - Math.abs(s) * 10, -1.57, 1.57, 1.45 + s * 0.15, 0.4 + s * 0.5, 1.2);
  }
  if (kind === "rower") {
    const t = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
    return mix(pose(150, 140, -1.7, 0.7, 1.7, 0.4, 0.8), pose(188, 140, -1.45, 1.4, 1.5, -0.9, -0.4), t);
  }
  if (kind === "climber") {
    const s = Math.sin(phase * Math.PI * 2);
    return pose(150, 132, 0.05, 0.15 + Math.max(0, s) * 1.1, 0.2 + Math.max(0, s) * 0.8, 1.65, 1.6, 0.15 + Math.max(0, -s) * 1.1, 0.2 + Math.max(0, -s) * 0.8);
  }
  const pair = REPS[kind] ?? REPS.mobility;
  const ping = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
  const eased = ping * ping * (3 - 2 * ping);
  return mix(pair[0], pair[1], eased);
}

function tones(exerciseId: string) {
  const { primary, secondary } = musclesFor(exerciseId);
  const rank = new Map<string, number>();
  secondary.forEach((muscle) => rank.set(muscle.region, 1));
  primary.forEach((muscle) => rank.set(muscle.region, 2));
  const color = (regions: string[]) => {
    const best = regions.reduce((high, region) => Math.max(high, rank.get(region) ?? 0), 0);
    if (best === 2) return PRIMARY;
    if (best === 1) return SECONDARY;
    return NEUTRAL;
  };
  return {
    chest: color(["pecs", "upperPecs"]),
    back: color(["lats", "traps", "lowerBack"]),
    shoulder: color(["delts", "rearDelts"]),
    biceps: color(["biceps"]),
    triceps: color(["triceps"]),
    forearm: color(["forearms"]),
    abs: color(["abs", "obliques"]),
    glute: color(["glutes"]),
    quad: color(["quads"]),
    ham: color(["hamstrings"]),
    calf: color(["calves"]),
  };
}

function stroke(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, width: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function segment(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, width: number, front: string, back: string, flip: number) {
  const main = front !== NEUTRAL ? front : back;
  stroke(ctx, a, b, width + 2, "#14181d");
  stroke(ctx, a, b, width, main);
  if (back === NEUTRAL || back === main) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ox = (-dy / len) * width * 0.34 * flip;
  const oy = (dx / len) * width * 0.34 * flip;
  stroke(ctx, { x: a.x + ox, y: a.y + oy }, { x: b.x + ox, y: b.y + oy }, width * 0.45, back);
}

function leg(ctx: CanvasRenderingContext2D, hip: Pt, thigh: number, shin: number, color: ReturnType<typeof tones>, flip: number) {
  const knee = at(hip.x, hip.y, 46, thigh);
  const ankle = at(knee.x, knee.y, 42, shin);
  segment(ctx, hip, knee, 16, color.quad, color.ham, flip);
  segment(ctx, knee, ankle, 11, color.calf === NEUTRAL ? NEUTRAL : color.calf, NEUTRAL, flip);
  ctx.fillStyle = "#d5dde4";
  ctx.beginPath();
  ctx.arc(knee.x, knee.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  return ankle;
}

function points(current: Pose) {
  const hip = { x: current.x, y: current.y };
  const shoulder = at(hip.x, hip.y, 56, current.torso);
  const head = at(shoulder.x, shoulder.y, 16, current.torso);
  const elbow = at(shoulder.x, shoulder.y, 30, current.arm);
  const hand = at(elbow.x, elbow.y, 26, current.fore);
  const knee = at(hip.x, hip.y, 46, current.thigh);
  const ankle = at(knee.x, knee.y, 42, current.shin);
  return { hip, shoulder, head, elbow, hand, knee, ankle };
}

function body(ctx: CanvasRenderingContext2D, current: Pose, color: ReturnType<typeof tones>, flip: number) {
  const hip = { x: current.x, y: current.y };
  const shoulder = at(hip.x, hip.y, 56, current.torso);
  const head = at(shoulder.x, shoulder.y, 16, current.torso);
  const elbow = at(shoulder.x, shoulder.y, 30, current.arm);
  const hand = at(elbow.x, elbow.y, 26, current.fore);
  ctx.fillStyle = color.glute;
  ctx.beginPath();
  ctx.arc(hip.x, hip.y, 11, 0, Math.PI * 2);
  ctx.fill();
  segment(ctx, hip, shoulder, 18, color.chest !== NEUTRAL || color.abs !== NEUTRAL ? (color.chest !== NEUTRAL ? color.chest : color.abs) : NEUTRAL, color.back, flip);
  segment(ctx, shoulder, elbow, 11, color.biceps, color.triceps, flip);
  segment(ctx, elbow, hand, 8, color.forearm, NEUTRAL, flip);
  ctx.fillStyle = color.shoulder;
  ctx.beginPath();
  ctx.arc(shoulder.x, shoulder.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d7e0e8";
  ctx.beginPath();
  ctx.arc(head.x, head.y, 11, 0, Math.PI * 2);
  ctx.fill();
  const ankle = leg(ctx, hip, current.thigh, current.shin, color, flip);
  if (current.backThigh != null && current.backShin != null) leg(ctx, hip, current.backThigh, current.backShin, color, flip);
  return { hip, shoulder, head, elbow, hand, ankle };
}

function line(ctx: CanvasRenderingContext2D, a: Pt, b: Pt) {
  stroke(ctx, a, b, 4, METAL);
}

function barAt(ctx: CanvasRenderingContext2D, hand: Pt) {
  line(ctx, { x: hand.x - 34, y: hand.y }, { x: hand.x + 34, y: hand.y });
  ctx.fillStyle = "#3c454e";
  ctx.strokeStyle = METAL;
  ctx.lineWidth = 2;
  [hand.x - 28, hand.x + 28].forEach((x) => {
    ctx.beginPath();
    ctx.ellipse(x, hand.y, 5, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

function bellAt(ctx: CanvasRenderingContext2D, hand: Pt) {
  ctx.fillStyle = "#3c454e";
  ctx.strokeStyle = METAL;
  ctx.lineWidth = 2;
    ctx.fillRect(hand.x - 8, hand.y - 14, 16, 28);
    ctx.strokeRect(hand.x - 8, hand.y - 14, 16, 28);
}

function gearBack(ctx: CanvasRenderingContext2D, kind: string, equipment: string, joints: ReturnType<typeof body>) {
  ctx.save();
  if (kind === "leg-press") {
    line(ctx, { x: 48, y: 186 }, { x: 292, y: 62 });
    line(ctx, { x: 62, y: 198 }, { x: 306, y: 74 });
  } else if (kind === "bench" || kind === "fly" || kind === "pullover" || kind === "skull-crusher" || kind === "hip-thrust" || kind === "leg-curl") {
    ctx.fillStyle = "#2a3138";
    ctx.strokeStyle = METAL;
    ctx.lineWidth = 2;
    const y = kind === "hip-thrust" ? joints.shoulder.y + 8 : joints.hip.y + 8;
    ctx.fillRect(70, y, 210, 16);
    ctx.strokeRect(70, y, 210, 16);
  } else if (kind === "pulldown" || kind === "straight-pulldown" || kind === "pushdown" || (equipment === "cable" && kind !== "fly")) {
    ctx.fillStyle = "#2c343c";
    ctx.fillRect(292, 18, 10, 176);
    ctx.strokeStyle = METAL;
    ctx.lineWidth = 2;
    ctx.strokeRect(292, 18, 10, 176);
    line(ctx, { x: 297, y: 24 }, joints.hand);
  } else if (kind === "pull-up" || kind === "leg-raise") {
    line(ctx, { x: 70, y: 28 }, { x: 290, y: 28 });
    line(ctx, { x: 86, y: 28 }, { x: 86, y: 8 });
    line(ctx, { x: 274, y: 28 }, { x: 274, y: 8 });
  } else if (kind === "cycle") {
    ctx.strokeStyle = METAL;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(230, 168, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(120, 168, 28, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "rower") {
    line(ctx, { x: 80, y: 176 }, { x: 280, y: 176 });
  } else if (kind === "dip") {
    line(ctx, { x: joints.hand.x - 18, y: joints.hand.y }, { x: joints.hand.x - 18, y: joints.hand.y + 70 });
    line(ctx, { x: joints.hand.x + 18, y: joints.hand.y }, { x: joints.hand.x + 18, y: joints.hand.y + 70 });
  }
  ctx.restore();
}

function gearFront(ctx: CanvasRenderingContext2D, kind: string, equipment: string, joints: ReturnType<typeof body>) {
  if (kind === "leg-press") {
    const dx = joints.ankle.x - joints.hip.x;
    const dy = joints.ankle.y - joints.hip.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = (-dy / len) * 22;
    const py = (dx / len) * 22;
    line(ctx, { x: joints.ankle.x - px, y: joints.ankle.y - py }, { x: joints.ankle.x + px, y: joints.ankle.y + py });
    ctx.fillStyle = "#3c454e";
    ctx.beginPath();
    ctx.arc(joints.ankle.x - 16, joints.ankle.y + 8, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = METAL;
    ctx.stroke();
    return;
  }
  if (kind === "pull-up" || kind === "leg-raise" || kind === "dip" || kind === "plank" || kind === "climber" || kind === "crunch" || kind === "dead-bug" || kind === "leg-curl" || kind === "run" || kind === "jump-rope" || kind === "mobility" || kind === "burpee") return;
  if (equipment === "dumbbell" || equipment === "kettlebell" || kind === "lateral-raise" || kind === "front-raise") {
    bellAt(ctx, joints.hand);
    return;
  }
  if (equipment === "bodyweight" || equipment === "none") return;
  if (kind === "squat" || kind === "overhead-press" || kind === "thruster") {
    barAt(ctx, kind === "squat" ? joints.shoulder : joints.hand);
    return;
  }
  barAt(ctx, joints.hand);
}

function paint(ctx: CanvasRenderingContext2D, exerciseId: string, phase: number) {
  const exercise = getExercise(exerciseId);
  const kind = demoKind(exerciseId) ?? "mobility";
  ctx.fillStyle = "#070708";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const current = frame(kind, phase);
  const color = tones(exerciseId);
  const flip = kind === "leg-press" || kind === "bench" || kind === "fly" || kind === "pullover" || kind === "skull-crusher" || kind === "hip-thrust" || kind === "leg-curl" || kind === "plank" || kind === "crunch" || kind === "dead-bug" ? -1 : 1;
  const joints = points(current);
  gearBack(ctx, kind, exercise?.equipment ?? "none", joints);
  body(ctx, current, color, flip);
  gearFront(ctx, kind, exercise?.equipment ?? "none", joints);
}

function draw(canvas: HTMLCanvasElement, exerciseId: string, phase: number) {
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (!cssW || !cssH) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pw = Math.round(cssW * dpr);
  const ph = Math.round(cssH * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(pw / VIEW_W, 0, 0, ph / VIEW_H, 0, 0);
  paint(ctx, exerciseId, phase);
}

export function ExerciseDemo({ exerciseId }: { exerciseId: string }) {
  const thumbRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLCanvasElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const kind = demoKind(exerciseId);
  const published = approvedDemo(exerciseId);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const canvas = thumbRef.current;
    if (!canvas || !kind || !published) return;
    const paintThumb = () => draw(canvas, exerciseId, 0);
    paintThumb();
    const observer = new ResizeObserver(paintThumb);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [exerciseId, kind, published]);

  useEffect(() => {
    if (!open) return;
    const canvas = stageRef.current;
    if (!canvas) return;
    closeRef.current?.focus();
    let frameId = 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const started = performance.now();
    const tick = (now: number) => {
      if (document.visibilityState === "hidden") return;
      const phase = reduced ? 0 : ((now - started) / 2600) % 1;
      draw(canvas, exerciseId, phase);
      if (!reduced) frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    const onHide = () => {
      cancelAnimationFrame(frameId);
      if (document.visibilityState === "visible") frameId = requestAnimationFrame(tick);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("visibilitychange", onHide);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", onHide);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, exerciseId]);

  if (!published) {
    if (exerciseId !== "lat-pulldown") return null;
    return (
      <div className="mr-1 grid h-12 w-[7rem] shrink-0 place-items-center self-center rounded-md bg-black px-1 text-center text-[10px] leading-tight text-white/70" role="img" aria-label="Lat Pulldown demo unavailable">
        Demo unavailable
      </div>
    );
  }
  const name = getExercise(exerciseId)?.name ?? "Exercise";

  return (
    <>
      <button
        type="button"
        className="relative h-[4.5rem] w-[5.25rem] shrink-0 overflow-hidden rounded-md bg-black"
        aria-label={`Play ${name} demo`}
        onClick={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <canvas ref={thumbRef} className="block size-full" />
        <span className="pointer-events-none absolute inset-0 grid place-items-center text-[11px] font-semibold lowercase tracking-wide text-white" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.85)" }}>
          demo
        </span>
      </button>
      {mounted && open && createPortal(
        <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/80 px-4 pt-16" role="dialog" aria-modal="true" aria-labelledby={titleId}>
          <div className="relative w-full max-w-[480px]">
            <p id={titleId} className="sr-only">{name} demo</p>
            <canvas ref={stageRef} className="block w-full bg-black" style={{ aspectRatio: "360 / 220" }} />
            <button
              ref={closeRef}
              type="button"
              className="absolute right-1 top-1 grid size-10 place-items-center bg-transparent text-white/85"
              aria-label="Close demo"
              onClick={() => setOpen(false)}
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
