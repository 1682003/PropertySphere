const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env")
});

async function migrate() {
  const connectionString =
    process.env.MIGRATION_DATABASE_URL ||
    process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("Migration database connection is missing.");
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 10000
  });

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
        const ledger = await client.query(
          "SELECT to_regclass('public.schema_migrations') AS ledger"
        );

        if (ledger.rows[0].ledger !== null) {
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

        const sql = fs.readFileSync(
          path.join(migrationsDirectory, file),
          "utf8"
        );

        await client.query(sql);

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

    console.log(
      `Migration verification complete: ${files.length} migration files inspected.`
    );
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((error) => {
  console.error("Database migration failed:", error.message);
  process.exitCode = 1;
});