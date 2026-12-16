import { StatusPill } from "@/components/shared/status-pill";

import { EVENT_STATUS } from "../status";

export function EventStatusBadge({ status }: { status: keyof typeof EVENT_STATUS }) {
  const { label, tone } = EVENT_STATUS[status];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}
