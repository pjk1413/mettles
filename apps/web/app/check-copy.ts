export function waitText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return [
    minutes > 0 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}` : "",
    remainder > 0 ? `${remainder} ${remainder === 1 ? "second" : "seconds"}` : "",
  ].filter(Boolean).join(" and ");
}
