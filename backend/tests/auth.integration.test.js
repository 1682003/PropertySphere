const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const request = require("supertest");

const { app } = require("../src/app");
const pool = require("../src/db/pool");

test("authentication lifecycle: login, access token, refresh rotation, reuse detection and logout", async () => {
  const suffix = crypto.randomUUID();
  const email = `assessment04-${suffix}@example.test`;
  const organizationName = `Assessment04-${suffix}`;
  const password = "PropertySphere-Test-Password-2026!";
  let organizationId;
  let userId;

  try {
    const organization = await pool.query(
      "INSERT INTO organizations(name) VALUES($1) RETURNING id",
      [organizationName]
    );

    organizationId = organization.rows[0].id;

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await pool.query(
      `INSERT INTO users
        (organization_id,email,full_name,role,password_hash)
       VALUES($1,$2,$3,$4,$5)
       RETURNING id`,
      [
        organizationId,
        email,
        "Assessment Four Test User",
        "property_owner",
        passwordHash
      ]
    );

    userId = user.rows[0].id;

    // Invalid credentials must not issue tokens.
    const invalidLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "incorrect-password" });

    assert.equal(invalidLogin.status, 401);
    assert.equal(invalidLogin.body.success, false);

    // Successful login.
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password });

    assert.equal(login.status, 200);
    assert.equal(login.body.success, true);
    assert.ok(login.body.data.accessToken);
    assert.ok(login.body.data.refreshToken);
    assert.equal(login.body.data.user.email, email);
    assert.equal(login.body.data.user.role, "property_owner");

    const firstAccessToken = login.body.data.accessToken;
    const firstRefreshToken = login.body.data.refreshToken;

    // Access token must authenticate /me.
    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${firstAccessToken}`);

    assert.equal(me.status, 200);
    assert.equal(me.body.data.id, userId);
    assert.equal(me.body.data.organizationId, organizationId);

    // Private resource must require and accept authentication.
    const privateList = await request(app)
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${firstAccessToken}`);

    assert.equal(privateList.status, 200);

    // Refresh rotates the token.
    const refresh = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: firstRefreshToken });

    assert.equal(refresh.status, 200);
    assert.ok(refresh.body.data.accessToken);
    assert.ok(refresh.body.data.refreshToken);

    const secondRefreshToken = refresh.body.data.refreshToken;

    assert.notEqual(secondRefreshToken, firstRefreshToken);

    // Old refresh token must no longer be accepted.
    const oldTokenReuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: firstRefreshToken });

    assert.equal(oldTokenReuse.status, 401);

    // Reuse detection revokes remaining active sessions.
    const secondTokenAfterReuse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: secondRefreshToken });

    assert.equal(secondTokenAfterReuse.status, 401);

    // A fresh login creates a new session.
    const secondLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password });

    assert.equal(secondLogin.status, 200);

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .send({ refreshToken: secondLogin.body.data.refreshToken });

    assert.equal(logout.status, 200);

    const refreshAfterLogout = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: secondLogin.body.data.refreshToken });

    assert.equal(refreshAfterLogout.status, 401);

    // Database stores only hashes, not the plaintext refresh token.
    const storedTokens = await pool.query(
      `SELECT token_hash, revoked_at
       FROM refresh_tokens
       WHERE user_id = $1`,
      [userId]
    );

    assert.ok(storedTokens.rowCount >= 3);

    for (const row of storedTokens.rows) {
      assert.match(row.token_hash, /^[a-f0-9]{64}$/);
    }

    assert.ok(storedTokens.rows.every(row => row.revoked_at !== null));

    console.log("Verified: invalid login rejected");
    console.log("Verified: password hash authentication");
    console.log("Verified: access token and /me");
    console.log("Verified: authenticated private resource");
    console.log("Verified: refresh-token rotation");
    console.log("Verified: old refresh-token reuse rejected");
    console.log("Verified: reuse detection revokes active sessions");
    console.log("Verified: logout revokes refresh token");
    console.log("Verified: refresh tokens stored as SHA-256 hashes");
  } finally {
    if (userId) {
      // Remove test-only dependent records before deleting the user.
      await pool.query(
        "DELETE FROM authorization_events WHERE actor_user_id = $1",
        [userId]
      );

      await pool.query(
        "DELETE FROM audit_events WHERE actor_user_id = $1",
        [userId]
      );

      await pool.query(
        "DELETE FROM property_assignments WHERE user_id = $1",
        [userId]
      );

      await pool.query(
        "DELETE FROM refresh_tokens WHERE user_id = $1",
        [userId]
      );

      await pool.query(
        "DELETE FROM users WHERE id = $1",
        [userId]
      );
    }

    if (organizationId) {
      await pool.query(
        "DELETE FROM organizations WHERE id = $1",
        [organizationId]
      );
    }
  }
});