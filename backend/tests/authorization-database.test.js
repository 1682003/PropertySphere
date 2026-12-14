const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/db/pool");

test("authorization migration created required database structures", async () => {
  const result = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name = ANY($1::text[])`,
    [[
      "refresh_tokens",
      "authorization_events",
      "property_assignments"
    ]]
  );

  const names = result.rows.map(row => row.table_name);

  assert.ok(names.includes("refresh_tokens"));
  assert.ok(names.includes("authorization_events"));
  assert.ok(names.includes("property_assignments"));

  const columns = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'users'`
  );

  assert.ok(columns.rows.some(row => row.column_name === "password_hash"));
});