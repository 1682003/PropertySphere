const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const pool = require("./pool");

async function migrate() {
  const file = path.join(__dirname, "migrations", "001_initial_property_schema.sql");
  const sql = fs.readFileSync(file, "utf8");

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");
    console.log("Migration applied:", path.basename(file));
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Migration failed:", error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
  await pool.end();
});