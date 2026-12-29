export function quietNow(preferences: { timeZone: string; quietStart?: number | null; quietEnd?: number | null }, at: Date): boolean {
  const { quietStart, quietEnd, timeZone } = preferences;
  if (quietStart === null || quietStart === undefined || quietEnd === null || quietEnd === undefined) return false;
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(at);
  const hour = Number(parts.find(part => part.type === "hour")?.value);
  const minute = Number(parts.find(part => part.type === "minute")?.value);
  const local = hour * 60 + minute;
  return quietStart > quietEnd ? local >= quietStart || local < quietEnd : local >= quietStart && local < quietEnd;
}

export function minuteOfDay(text: string): number | null {
  if (!text) return null;
  const [hours, minutes] = text.split(":").map(Number);
  return hours! * 60 + minutes!;
}
