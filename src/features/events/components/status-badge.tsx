import { StatusBadge, type Tone } from "@/components/shared/status-badge";

import { EVENT_STATUS } from "../status";

const TONE: Record<(typeof EVENT_STATUS)[keyof typeof EVENT_STATUS]["tone"], Tone> = {
  muted: "neutral",
  primary: "primary",
  success: "success",
  destructive: "destructive",
};

export function EventStatusBadge({ status }: { status: keyof typeof EVENT_STATUS }) {
  const { label, tone } = EVENT_STATUS[status];
  return <StatusBadge tone={TONE[tone]}>{label}</StatusBadge>;
}
