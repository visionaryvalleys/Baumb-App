import type { Metadata } from "next";
import Link from "next/link";
import { Dumbbell } from "@/components/page-icons";
import { SplitDays } from "@/components/workout/split-days";

export const metadata: Metadata = { title: "Set the split" };

export default function SplitPage() {
  return (
    <>
      <header className="mb-6 min-w-0">
        <div className="mb-2 flex min-w-0 items-center gap-2">
          <Dumbbell className="size-3.5 shrink-0 text-brand" aria-hidden />
          <span className="truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">Your week</span>
        </div>
        <h1 className="text-[34px] font-semibold leading-[1.05] tracking-[-0.03em] text-fg">
          Set the
          <br />
          <span className="font-semibold text-[#CDCBCA]">split</span>
        </h1>
        <Link href="/workouts/new" className="btn-primary mt-4 px-3.5">
          Let&apos;s workout
        </Link>
      </header>
      <SplitDays pick />
    </>
  );
}
