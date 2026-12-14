const express = require("express");
const pool = require("./db/pool");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const swaggerUi = require("swagger-ui-express");
const openApiDocument = require("../docs/openapi.json");

const store = require("./data/store");
const { requestContext } = require("./middleware/request-context");
const { notFound, errorHandler } = require("./middleware/errors");
const { createResourceRouter } = require("./routes/resource-router");
const { createPostgresResourceRouter } = require("./routes/postgres-resource-router");
const authRouter = require("./routes/auth-router");
const integrationRouter = require("./routes/integration-router");
const lifecycleRouter = require("./routes/lifecycle-router");

const app = express();

app.disable("x-powered-by");
app.use(requestContext);
app.use(helmet());

app.use(cors({
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map(value => value.trim())
    : ["http://localhost:3000", "http://127.0.0.1:3000"],
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Request-ID", "Idempotency-Key"]
}));

app.use(express.json({ limit: "1mb" }));

app.use("/api/", rateLimit({
  windowMs: 60000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

app.get("/", (req, res) => {
  res.json({
    success: true,
    service: "PropertySphere Backend API",
    version: "1.0.0",
    requestId: req.requestId
  });
});

app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "healthy",
    service: "propertysphere-backend",
    timestamp: new Date().toISOString(),
    requestId: req.requestId
  });
});

app.get("/ready", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    return res.status(200).json({
      success: true,
      status: "ready",
      persistence: process.env.PERSISTENCE_MODE === "postgres" ? "postgres" : "in-memory",
      database: "connected",
      requestId: req.requestId
    });
  } catch (error) {
    console.error("Readiness database check failed:", {
      requestId: req.requestId,
      message: error.message
    });

    return res.status(503).json({
      success: false,
      status: "not_ready",
      persistence: process.env.PERSISTENCE_MODE === "postgres" ? "postgres" : "in-memory",
      database: "unavailable",
      requestId: req.requestId
    });
  }
});

app.get("/api/v1", (req, res) => {
  res.json({
    success: true,
    name: "PropertySphere API",
    version: "v1",
    resources: store.resourceNames.map(name => ({
      name,
      endpoint: `/api/v1/${name}`
    })),
    requestId: req.requestId
  });
});

app.get("/api/docs.json", (req, res) => {
  res.json(openApiDocument);
});

app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument, {
  explorer: true,
  customSiteTitle: "PropertySphere API Documentation"
}));
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/integrations", integrationRouter);
app.use("/api/v1/lifecycle", lifecycleRouter);

for (const resource of store.resourceNames) {
  const router = process.env.PERSISTENCE_MODE === "postgres"
    ? createPostgresResourceRouter(resource)
    : createResourceRouter(resource);
  app.use(`/api/v1/${resource}`, router);
}

app.use(notFound);
app.use(errorHandler);

module.exports = { app };
