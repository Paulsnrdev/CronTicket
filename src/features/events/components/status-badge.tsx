import { StatusPill } from "@/components/shared/status-pill";

import { EVENT_STATUS } from "../status";

// A published event keeps that status after it ends, so "Ended" comes from the end time.
export function EventStatusBadge({ status, endsAt }: { status: keyof typeof EVENT_STATUS; endsAt: Date }) {
  if (status === "published" && endsAt <= new Date()) return <StatusPill>Ended</StatusPill>;
  const { label, tone } = EVENT_STATUS[status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}
