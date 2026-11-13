"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Dumbbell, Home, UtensilsCrossed } from "lucide-react";

/** Bottom bar on the home page only. */
export function AppTabBar() {
  const pathname = usePathname();
  if (pathname !== "/dashboard") return null;

  return (
      <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.6rem,env(safe-area-inset-bottom))]" aria-label="Main">
        <div className="relative mx-auto grid h-16 w-full max-w-[448px] grid-cols-3 overflow-hidden rounded-[20px] border border-[#CDCBCA]/15 bg-[#121212]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-xl">
          <span aria-hidden className="pointer-events-none absolute -bottom-10 left-1/2 h-16 w-36 -translate-x-1/2 rounded-full bg-[#D41514]/35 blur-2xl" />
          <Link href="/workouts/new" className="relative grid place-items-center text-white/55">
            <span className="grid justify-items-center gap-1 text-[10px] font-medium">
              <Dumbbell className="size-5" aria-hidden />
              Session
            </span>
          </Link>
          <Link href="/dashboard" aria-current="page" className="relative grid place-items-center text-[#F8F9FA]">
            <span className="grid justify-items-center gap-1 text-[10px] font-semibold">
              <Home className="size-5 drop-shadow-[0_0_6px_rgba(212,21,20,0.6)]" aria-hidden />
              Home
              <span className="h-0.5 w-6 rounded-full bg-[#D41514] shadow-[0_0_6px_rgba(212,21,20,0.9)]" />
            </span>
          </Link>
          <Link href="/nutrition" className="relative grid place-items-center text-white/55">
            <span className="grid justify-items-center gap-1 text-[10px] font-medium">
              <UtensilsCrossed className="size-5" aria-hidden />
              Meals
            </span>
          </Link>
        </div>
      </nav>
  );
}
