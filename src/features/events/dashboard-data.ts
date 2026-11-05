export const eventStatuses = [
  "DRAFT",
  "READY",
  "LOCKED",
  "RUNNING",
  "COMPLETED",
  "ARCHIVED",
] as const;

export type DashboardEventStatus = (typeof eventStatuses)[number];

export function buildEventStatusCounts(
  rows: readonly { status: DashboardEventStatus; total: number }[],
): Record<DashboardEventStatus, number> {
  const counts = Object.fromEntries(
    eventStatuses.map((status) => [status, 0]),
  ) as Record<DashboardEventStatus, number>;
  for (const row of rows) counts[row.status] = row.total;
  return counts;
}
