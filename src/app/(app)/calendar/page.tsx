import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarDays } from "@/components/page-icons";
import { CalendarView } from "@/components/calendar/calendar-view";
import { ReviewView } from "@/components/review/review-view";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <>
      <PageHeader
        icon={CalendarDays}
        subtitle="Workouts · Rest · Vacation · Injury"
        title={
          <>
            Training
            <br />
            <span className="font-semibold">Calendar</span>
          </>
        }
      />
      <CalendarView />
      <Suspense fallback={null}>
        <ReviewView />
      </Suspense>
    </>
  );
}
