import { closeDb } from "../packages/core/src/providers";
import { setFreeChecksEnabled } from "../packages/core/src/limits";

const [, , name, value, ...extra] = process.argv;
if (name !== "free-checks" || (value !== "on" && value !== "off") || extra.length) {
  process.stderr.write("Use pnpm switch free-checks on or pnpm switch free-checks off.\n");
  process.exitCode = 2;
} else {
  try {
    await setFreeChecksEnabled(value === "on");
    process.stdout.write(`Free checks are ${value}.\n`);
  } finally {
    await closeDb();
  }
}
