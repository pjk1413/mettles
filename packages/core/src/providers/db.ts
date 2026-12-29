import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "./env";

// The single database connection. Repos receive it through db(); nothing else opens connections.
let client: ReturnType<typeof postgres> | undefined;
let database: PostgresJsDatabase | undefined;

type Connection = Pick<PostgresJsDatabase, "select" | "selectDistinct" | "selectDistinctOn" | "insert" | "update" | "delete" | "execute" | "transaction">;
const scope = new AsyncLocalStorage<Connection>();
function rootDb(): PostgresJsDatabase {
  if (!database) {
    client = postgres(env().DATABASE_URL, { max: 5, idle_timeout: 20, connect_timeout: 5 });
    database = drizzle(client);
  }
  return database;
}

export function db(): Connection { return scope.getStore() ?? rootDb(); }
export async function transaction<T>(work: () => Promise<T>): Promise<T> {
  if (scope.getStore()) return work();
  return rootDb().transaction((tx) => scope.run(tx, work));
}

/** True when the database answers a trivial query. */
export async function dbIsUp(): Promise<boolean> {
  try {
    await db().execute("select 1");
    return true;
  } catch {
    return false;
  }
}

export async function closeDb(): Promise<void> {
  await client?.end({ timeout: 5 });
  client = undefined;
  database = undefined;
}
