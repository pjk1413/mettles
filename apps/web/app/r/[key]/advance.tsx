"use client";

import type { ResultTool } from "@mettles/core/results";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

export function Advance({ resultKey, pending }: { resultKey: string; pending: ResultTool[] }) {
  const router = useRouter();
  const requested = useRef(new Set<string>());
  const waiting = pending.join(",");
  useEffect(() => {
    if (!waiting) return;
    let active = true;
    const run = () => {
      for (const tool of waiting.split(",")) {
        if (requested.current.has(tool)) continue;
        requested.current.add(tool);
        void fetch(`/api/checks/${resultKey}/${tool}`, { method: "POST" }).catch(() => {}).finally(() => {
          requested.current.delete(tool);
          if (active) router.refresh();
        });
      }
    };
    run();
    const timer = setInterval(() => { run(); router.refresh(); }, 1500);
    return () => { active = false; clearInterval(timer); };
  }, [waiting, resultKey, router]);

  return null;
}
