import mysql from "mysql2/promise";

/**
 * The payment tests need a database and are skipped without one. That is fine on
 * a laptop, but in CI a skipped payment test would look like a pass, so the run
 * fails here instead. The database must be a throwaway one on the same machine.
 */
export default async function requireTestDatabase() {
  if (!process.env.CI) return;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set: payment tests would be skipped");
  }
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
    throw new Error(
      "CI tests may only use a temporary database on this machine"
    );
  }
  const connection = await mysql.createConnection(url);
  try {
    // Fails if the database is reachable but its tables were never created.
    await connection.query("SELECT id FROM enrollments LIMIT 1");
  } finally {
    await connection.end();
  }
}
