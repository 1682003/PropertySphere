const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});

const pool = require("./pool");

async function migrate() {
  const migrationsDirectory = path.join(__dirname, "migrations");

  const files = fs
    .readdirSync(migrationsDirectory)
    .filter((file) => /^\d+.*\.sql$/i.test(file))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (files.length === 0) {
    throw new Error("No SQL migration files were found.");
  }

  const client = await pool.connect();

  try {
    for (const file of files) {
      await client.query("BEGIN");

      try {
        // The first migration creates schema_migrations itself.
        // Every subsequent migration is checked against that ledger.
        if (file !== files[0]) {
          const applied = await client.query(
            "SELECT 1 FROM schema_migrations WHERE version = $1",
            [file]
          );

          if (applied.rowCount > 0) {
            await client.query("COMMIT");
            console.log("Migration already applied:", file);
            continue;
          }
        }

        const fullPath = path.join(migrationsDirectory, file);
        const sql = fs.readFileSync(fullPath, "utf8");

        await client.query(sql);

        // Migration 001 already records itself. ON CONFLICT makes
        // this safe for both the initial and subsequent migrations.
        await client.query(
          `INSERT INTO schema_migrations(version)
           VALUES ($1)
           ON CONFLICT (version) DO NOTHING`,
          [file]
        );

        await client.query("COMMIT");
        console.log("Migration applied:", file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${error.message}`, {
          cause: error
        });
      }
    }

    console.log(`Migration verification complete: ${files.length} migration files inspected.`);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch(async (error) => {
  console.error("Database migration failed:", error.message);
  process.exitCode = 1;

  try {
    await pool.end();
  } catch (_) {
    // Preserve the original migration error.
  }
});