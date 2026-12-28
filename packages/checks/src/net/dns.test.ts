import { createSocket, type Socket } from "node:dgram";
import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { dnsQuery } from "./dns";

vi.mock("node:dgram", () => ({ createSocket: vi.fn() }));

it("closes a failed UDP connection without sending or closing twice", async () => {
  const failure = new Error("Connection failed");
  const socket = Object.assign(new EventEmitter(), {
    connect: vi.fn((_port: number, _address: string, callback: (error: Error) => void) => {
      queueMicrotask(() => {
        callback(failure);
        socket.emit("error", failure);
      });
    }),
    send: vi.fn(),
    close: vi.fn(),
  });
  vi.mocked(createSocket).mockReturnValue(socket as unknown as Socket);

  await expect(dnsQuery([{ address: "127.0.0.1", port: 4414 }], 100, "alpha.example", "A")).rejects.toBe(failure);
  expect(socket.send).not.toHaveBeenCalled();
  expect(socket.close).toHaveBeenCalledOnce();
});
