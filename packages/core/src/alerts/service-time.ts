type QuietPreferences = { timeZone: string; quietStart?: number | null; quietEnd?: number | null };

function quietClock(preferences: QuietPreferences) {
  const { quietStart, quietEnd, timeZone } = preferences;
  if (quietStart == null || quietEnd == null) return () => false;
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  return (at: Date) => {
    const parts = clock.formatToParts(at);
    const hour = Number(parts.find(part => part.type === "hour")?.value);
    const minute = Number(parts.find(part => part.type === "minute")?.value);
    const local = hour * 60 + minute;
    return quietStart > quietEnd ? local >= quietStart || local < quietEnd : local >= quietStart && local < quietEnd;
  };
}

export function quietNow(preferences: QuietPreferences, at: Date): boolean {
  return quietClock(preferences)(at);
}

export function quietRelease(preferences: QuietPreferences, at: Date) {
  const quiet = quietClock(preferences);
  if (!quiet(at)) return undefined;
  const minute = 60_000;
  const first = Math.floor(at.getTime() / minute) * minute + minute;
  for (let time = first; time < first + 27 * 60 * minute; time += minute) {
    const candidate = new Date(time);
    if (!quiet(candidate)) return candidate;
  }
  return undefined;
}

export function minuteOfDay(text: string): number | null {
  if (!text) return null;
  const [hours, minutes] = text.split(":").map(Number);
  return hours! * 60 + minutes!;
}
