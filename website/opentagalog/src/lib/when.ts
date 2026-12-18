// Date and time as shown to people, in their own time zone: "18 Dec 2026, 10:27".
export const whenText = (t: number | null | undefined): string =>
  t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "";

/** "recorded 18 Dec 2026, 10:27", plus the first time when a recording was made again later. */
export const recordedText = (latest: number, first?: number | null): string =>
  `recorded ${whenText(latest)}${first && Math.abs(first - latest) > 60_000 ? ` (first recorded ${whenText(first)})` : ""}`;
