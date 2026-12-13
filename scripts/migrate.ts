import { readFile } from "node:fs/promises";
import { loadEnvConfig } from "@next/env";

async function main() {
  loadEnvConfig(process.cwd());
  const { getDb } = await import("../lib/db");
  const db = getDb();
  try {
    const schema = await readFile(new URL("./0001_init.sql", import.meta.url), "utf8");
    await db.executeMultiple(schema);
    console.log("Database schema ready.");
  } finally {
    db.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
