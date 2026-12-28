import { now } from "../providers";
import { add, count } from "./repo";
import type { JoinInput } from "./types";

/** Joining twice is the same as joining once, and the caller can't tell whether an email was already there. */
export async function joinLaunchList(input: JoinInput): Promise<void> {
  await add(input, now());
}

export const launchListSize = count;
