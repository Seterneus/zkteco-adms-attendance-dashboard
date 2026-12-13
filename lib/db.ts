import { createClient } from "@libsql/client";

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

let client: ReturnType<typeof createClient> | undefined;
export function getDb() {
  if (!url || !authToken) throw new Error("Database is not configured. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.");
  return client ??= createClient({ url, authToken });
}
