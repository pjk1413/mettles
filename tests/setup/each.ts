import { afterAll } from "vitest";
import { closeDb } from "../../packages/core/src/providers/db";
import { useTestDatabase } from "./test-env";

useTestDatabase();
afterAll(closeDb);
