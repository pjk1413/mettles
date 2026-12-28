import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Text and background pairs the design uses. Each needs 4.5:1.
const PAIRS = [["#ffffff", "blue"], ["#ffffff", "blue-dark"], ["ink", "orange"], ["muted", "#ffffff"], ["quiet", "#ffffff"], ["alert-text", "alert-bg"], ["ink", "tint"], ["ink", "alert-bg"], ["muted", "panel"], ["blue", "#ffffff"], ["blue", "tint"]] as const;

const css = readFileSync("packages/ui/src/styles.css", "utf8");
const value = (name: string) => (name.startsWith("#") ? name : css.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))![1]!);
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

it.each(PAIRS)("%s on %s has enough contrast", (text, background) => {
  const [a, b] = [luminance(value(text)), luminance(value(background))].sort((x, y) => y - x);
  expect((a! + 0.05) / (b! + 0.05)).toBeGreaterThanOrEqual(4.5);
});
