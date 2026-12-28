// pnpm next: prints the feature to work on now, with its steps, and how far along the build is.
import { readFileSync } from "node:fs";
const { features } = JSON.parse(readFileSync("feature_list.json", "utf8"));
const count = (status) => features.filter((f) => f.status === status).length;
console.log(`${count("passing")} of ${features.length} passing, ${count("blocked")} blocked`);
const settled = (id) => ["passing", "blocked"].includes(features.find((f) => f.id === id)?.status);
const next = features.find((f) => f.status === "in_progress") ?? features.find((f) => f.status === "not_started" && (f.needs ?? []).every(settled));
if (!next) console.log("Nothing left to start.");
else {
  const stuck = (next.needs ?? []).filter((id) => features.find((f) => f.id === id).status === "blocked");
  console.log(`\n${next.id} ${next.title} (${next.status})\n${next.user_visible_behavior}\n\nScreens: ${next.screens.join(", ") || "none"}\n${next.verification.map((v, i) => `${i + 1}. ${v}`).join("\n")}\n\nOut of scope and hints: ${next.notes || "none"}`);
  if (stuck.length) console.log(`\nIt builds on blocked work: ${stuck.join(", ")}. Read their notes first.`);
}
