import type { Metadata } from "next";
import { ActivityView } from "@/components/home-activity";

export const metadata: Metadata = { title: "Activity" };

export default function ActivityPage() {
  return <ActivityView />;
}
