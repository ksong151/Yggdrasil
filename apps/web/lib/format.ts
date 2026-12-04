/** "2026-12-01 14:03 UTC": fixed format, so server and client render the same text. */
export function formatUtc(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}
