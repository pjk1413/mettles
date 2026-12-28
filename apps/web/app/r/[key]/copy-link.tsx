"use client";

import { Button } from "@mettles/ui";
import { useState } from "react";

export function CopyResultLink({ path }: { path: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(new URL(path, location.origin).href);
      setMessage("Link copied");
    } catch {
      setMessage("Copy the address from your browser.");
    }
  }
  return <><Button variant="outline" onClick={copy}>Copy link</Button>{message && <p role="status">{message}</p>}</>;
}
