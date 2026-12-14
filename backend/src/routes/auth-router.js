const express = require("express");
const rateLimit = require("express-rate-limit");
const {
  bootstrapOrganization,
  login,
  logout,
  rotateRefreshToken
} = require("../auth/auth-service");
const { authenticate } = require("../middleware/authorization");
const pool = require("../db/pool");

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

function context(req) {
  return {
    requestId: req.requestId,
    ip: req.ip
  };
}

function safeError(res, req, error) {
  const status = error.status || 500;
  res.status(status).json({
    success: false,
    error: {
      code: error.code || "AUTHENTICATION_ERROR",
      message: status >= 500 ? "Authentication service error." : error.message
    },
    requestId: req.requestId
  });
}

router.post("/bootstrap", authLimiter, async (req, res) => {
  try {
    const supplied = req.headers["x-bootstrap-secret"];
    const expected = process.env.PROPERTYSPHERE_BOOTSTRAP_SECRET;

    if (!expected || !supplied || supplied !== expected) {
      return res.status(403).json({
        success: false,
        error: { code: "BOOTSTRAP_FORBIDDEN", message: "Invalid bootstrap authorization." },
        requestId: req.requestId
      });
    }

    const existing = await pool.query("SELECT COUNT(*)::int AS count FROM users");
    if (existing.rows[0].count > 0) {
      return res.status(409).json({
        success: false,
        error: { code: "BOOTSTRAP_ALREADY_USED", message: "Initial bootstrap has already been used." },
        requestId: req.requestId
      });
    }

    const result = await bootstrapOrganization(req.body, context(req));

    res.status(201).json({
      success: true,
      data: result,
      message: "Initial administrator created. Use the login endpoint to obtain tokens.",
      requestId: req.requestId
    });
  } catch (error) {
    safeError(res, req, error);
  }
});

router.post("/login", authLimiter, async (req, res) => {
  try {
    const result = await login(req.body.email, req.body.password, context(req));
    res.json({
      success: true,
      data: result,
      requestId: req.requestId
    });
  } catch (error) {
    safeError(res, req, error);
  }
});

router.post("/refresh", authLimiter, async (req, res) => {
  try {
    const result = await rotateRefreshToken(req.body.refreshToken, context(req));
    res.json({
      success: true,
      data: result,
      requestId: req.requestId
    });
  } catch (error) {
    safeError(res, req, error);
  }
});

router.post("/logout", async (req, res) => {
  try {
    await logout(req.body.refreshToken, context(req));
    res.json({
      success: true,
      message: "Refresh token revoked.",
      requestId: req.requestId
    });
  } catch (error) {
    safeError(res, req, error);
  }
});

router.get("/me", authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, organization_id, email, full_name, role, created_at
       FROM users WHERE id = $1 AND organization_id = $2`,
      [req.auth.userId, req.auth.organizationId]
    );

    if (!result.rowCount) {
      return res.status(401).json({
        success: false,
        error: { code: "USER_NOT_FOUND", message: "Authenticated user no longer exists." },
        requestId: req.requestId
      });
    }

    const user = result.rows[0];

    res.json({
      success: true,
      data: {
        id: user.id,
        organizationId: user.organization_id,
        email: user.email,
        fullName: user.full_name,
        role: user.role,
        createdAt: user.created_at
      },
      requestId: req.requestId
    });
  } catch (error) {
    safeError(res, req, error);
  }
});

module.exports = router;