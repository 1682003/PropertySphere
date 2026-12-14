const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../db/pool");

const ROLES = Object.freeze([
  "property_owner",
  "broker",
  "prospective_tenant",
  "active_tenant",
  "facility_manager",
  "administrator"
]);

const ACCESS_TTL = process.env.JWT_ACCESS_TTL || "15m";
const REFRESH_DAYS = Number(process.env.JWT_REFRESH_DAYS || 7);

function requiredSecret(name) {
  const value = process.env[name];
  if (!value || value.length < 32) {
    throw new Error(`${name} must contain at least 32 characters.`);
  }
  return value;
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      organizationId: user.organization_id,
      role: user.role,
      email: user.email
    },
    requiredSecret("JWT_ACCESS_SECRET"),
    {
      algorithm: "HS256",
      expiresIn: ACCESS_TTL,
      issuer: process.env.JWT_ISSUER || "propertiesphere-api",
      audience: process.env.JWT_AUDIENCE || "propertiesphere-client"
    }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, requiredSecret("JWT_ACCESS_SECRET"), {
    algorithms: ["HS256"],
    issuer: process.env.JWT_ISSUER || "propertiesphere-api",
    audience: process.env.JWT_AUDIENCE || "propertiesphere-client"
  });
}

function createRefreshToken() {
  return crypto.randomBytes(48).toString("base64url");
}

function refreshExpiry() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + REFRESH_DAYS);
  return expiry;
}

async function audit(client, values) {
  await client.query(
    `INSERT INTO authorization_events
      (organization_id, actor_user_id, event_type, resource_type,
       resource_id, request_id, ip_address, metadata)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
    [
      values.organizationId || null,
      values.userId || null,
      values.eventType,
      values.resourceType || null,
      values.resourceId || null,
      values.requestId || null,
      values.ip || null,
      JSON.stringify(values.metadata || {})
    ]
  );
}

async function bootstrapOrganization(input, context = {}) {
  const email = normalizeEmail(input.email);
  const fullName = String(input.fullName || "").trim();
  const organizationName = String(input.organizationName || "").trim();
  const password = String(input.password || "");

  if (!email || !fullName || !organizationName) {
    throw Object.assign(new Error("Organization, name and email are required."), {
      status: 400,
      code: "INVALID_REGISTRATION"
    });
  }

  if (password.length < 12) {
    throw Object.assign(new Error("Password must contain at least 12 characters."), {
      status: 400,
      code: "WEAK_PASSWORD"
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("A valid email address is required."), {
      status: 400,
      code: "INVALID_EMAIL"
    });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const organization = await client.query(
      "INSERT INTO organizations(name) VALUES($1) RETURNING id,name",
      [organizationName]
    );

    const user = await client.query(
      `INSERT INTO users(organization_id,email,full_name,role,password_hash)
       VALUES($1,$2,$3,'administrator',$4)
       RETURNING id,organization_id,email,full_name,role,created_at`,
      [organization.rows[0].id, email, fullName, passwordHash]
    );

    await audit(client, {
      organizationId: organization.rows[0].id,
      userId: user.rows[0].id,
      eventType: "AUTH_ORGANIZATION_BOOTSTRAPPED",
      requestId: context.requestId,
      ip: context.ip
    });

    await client.query("COMMIT");
    return { organization: organization.rows[0], user: user.rows[0] };
  } catch (error) {
    await client.query("ROLLBACK");
    if (error.code === "23505") {
      throw Object.assign(new Error("An account with this email already exists."), {
        status: 409,
        code: "ACCOUNT_EXISTS"
      });
    }
    throw error;
  } finally {
    client.release();
  }
}

async function login(emailInput, password, context = {}) {
  const email = normalizeEmail(emailInput);
  const result = await pool.query(
    `SELECT id, organization_id, email, full_name, role, password_hash
     FROM users
     WHERE email = $1
     ORDER BY created_at ASC
     LIMIT 2`,
    [email]
  );

  if (result.rows.length !== 1 || !result.rows[0].password_hash) {
    throw Object.assign(new Error("Invalid email or password."), {
      status: 401,
      code: "INVALID_CREDENTIALS"
    });
  }

  const user = result.rows[0];
  const valid = await bcrypt.compare(String(password || ""), user.password_hash);

  if (!valid || !ROLES.includes(user.role)) {
    throw Object.assign(new Error("Invalid email or password."), {
      status: 401,
      code: "INVALID_CREDENTIALS"
    });
  }

  const refreshToken = createRefreshToken();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO refresh_tokens
        (user_id, organization_id, token_hash, expires_at, created_ip)
       VALUES($1,$2,$3,$4,$5)`,
      [
        user.id,
        user.organization_id,
        hashToken(refreshToken),
        refreshExpiry(),
        context.ip || null
      ]
    );

    await audit(client, {
      organizationId: user.organization_id,
      userId: user.id,
      eventType: "AUTH_LOGIN_SUCCESS",
      requestId: context.requestId,
      ip: context.ip
    });

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  const publicUser = {
    id: user.id,
    organizationId: user.organization_id,
    email: user.email,
    fullName: user.full_name,
    role: user.role
  };

  return {
    user: publicUser,
    accessToken: createAccessToken(user),
    refreshToken
  };
}

async function rotateRefreshToken(token, context = {}) {
  if (!token || typeof token !== "string") {
    throw Object.assign(new Error("Refresh token is required."), {
      status: 401,
      code: "INVALID_REFRESH_TOKEN"
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const found = await client.query(
      `SELECT rt.id, rt.user_id, rt.organization_id, rt.expires_at,
              rt.revoked_at, u.email, u.full_name, u.role
       FROM refresh_tokens rt
       JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1
       FOR UPDATE OF rt`,
      [hashToken(token)]
    );

    if (!found.rowCount) {
      await client.query("ROLLBACK");
      throw Object.assign(new Error("Refresh token is invalid."), {
        status: 401,
        code: "INVALID_REFRESH_TOKEN"
      });
    }

    const old = found.rows[0];

    if (old.revoked_at || new Date(old.expires_at) <= new Date()) {
      await client.query(
        `UPDATE refresh_tokens
         SET revoked_at = COALESCE(revoked_at, NOW())
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [old.user_id]
      );

      await client.query("COMMIT");

      throw Object.assign(new Error("Refresh token expired or already used. Sessions were revoked."), {
        status: 401,
        code: "REFRESH_TOKEN_REUSE"
      });
    }

    const nextToken = createRefreshToken();

    const inserted = await client.query(
      `INSERT INTO refresh_tokens
        (user_id, organization_id, token_hash, expires_at, created_ip)
       VALUES($1,$2,$3,$4,$5)
       RETURNING id`,
      [
        old.user_id,
        old.organization_id,
        hashToken(nextToken),
        refreshExpiry(),
        context.ip || null
      ]
    );

    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW(), replaced_by = $2
       WHERE id = $1`,
      [old.id, inserted.rows[0].id]
    );

    await audit(client, {
      organizationId: old.organization_id,
      userId: old.user_id,
      eventType: "AUTH_REFRESH_ROTATED",
      requestId: context.requestId,
      ip: context.ip
    });

    await client.query("COMMIT");

    const user = {
      id: old.user_id,
      organization_id: old.organization_id,
      email: old.email,
      full_name: old.full_name,
      role: old.role
    };

    return {
      user: {
        id: user.id,
        organizationId: user.organization_id,
        email: user.email,
        fullName: user.full_name,
        role: user.role
      },
      accessToken: createAccessToken(user),
      refreshToken: nextToken
    };
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}
    throw error;
  } finally {
    client.release();
  }
}

async function logout(token, context = {}) {
  if (!token) return;

  const result = await pool.query(
    `UPDATE refresh_tokens
     SET revoked_at = NOW()
     WHERE token_hash = $1 AND revoked_at IS NULL
     RETURNING user_id, organization_id`,
    [hashToken(token)]
  );

  if (result.rowCount) {
    await pool.query(
      `INSERT INTO authorization_events
        (organization_id, actor_user_id, event_type, request_id, ip_address)
       VALUES($1,$2,'AUTH_LOGOUT',$3,$4)`,
      [
        result.rows[0].organization_id,
        result.rows[0].user_id,
        context.requestId || null,
        context.ip || null
      ]
    );
  }
}

module.exports = {
  ROLES,
  bootstrapOrganization,
  login,
  logout,
  rotateRefreshToken,
  verifyAccessToken
};