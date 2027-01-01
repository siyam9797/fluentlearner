// Builds the temporary database for CI from the SQL files, applied in name order.
// It only ever writes to an empty database on this machine.
import { readFile, readdir } from "node:fs/promises";
import mysql from "mysql2/promise";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("Refusing to build a test database on another machine");
}

const connection = await mysql.createConnection({
  uri: url,
  multipleStatements: true,
});
try {
  const [tables] = await connection.query("SHOW TABLES");
  if (tables.length) throw new Error("The database is not empty");

  const folder = new URL("../server/database/", import.meta.url);
  const files = (await readdir(folder))
    .filter(name => /^\d{4}_.*\.sql$/.test(name) && !name.includes("rollback"))
    .sort();
  for (const name of files) {
    const sql = await readFile(new URL(name, folder), "utf8");
    try {
      await connection.query(sql.replaceAll("--> statement-breakpoint", ""));
    } catch (error) {
      throw new Error(`${name}: ${error.message}`);
    }
  }
  console.log(`Test database built from ${files.length} SQL files`);
} finally {
  await connection.end();
}
