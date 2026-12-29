import type { Reading } from "./types";

function mailHosts(value: Reading | null) {
  if (value?.type !== "records") return [];
  return [...new Set(value.values.flatMap(record => record.split(/\s+/u).slice(1).filter(host => host !== ".")))].sort();
}

function nullMx(value: Reading | null) {
  return value?.type === "records" && value.values.length === 1 && value.values[0] === "0 .";
}

export function mxChange(before: Reading | null, after: Reading | null) {
  if (after?.type !== "records") return "changed";
  if (!after.values.length) return "removed";
  if (nullMx(after)) return "stopped";
  const oldHosts = mailHosts(before);
  const newHosts = mailHosts(after);
  if (nullMx(before) && newHosts.length) return "started";
  if (oldHosts.length && newHosts.length &&
    (oldHosts.length !== newHosts.length || oldHosts.some((value, index) => value !== newHosts[index]))) return "new_host";
  return "changed";
}
