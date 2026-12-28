import { expect, it, vi } from "vitest";
import { reportError } from "./instrumentation-node";

it("writes one unexpected-error line without the exception contents", () => {
  const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  try {
    const error = Object.assign(new Error("private details"), { digest: "reference" });
    reportError(error, "POST");
    expect(write).toHaveBeenCalledTimes(1);
    const [line] = write.mock.calls[0]!;
    expect(String(line).trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(String(line))).toEqual({
      digest: "reference",
      event: "unexpected_error",
      level: "error",
      method: "POST",
      time: expect.any(String),
    });
  } finally {
    write.mockRestore();
  }
});
