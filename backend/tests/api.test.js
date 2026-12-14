const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { app } = require("../src/app");

test("root endpoint returns service metadata", async () => {
  const response = await request(app).get("/");
  assert.equal(response.status, 200);
  assert.equal(response.body.service, "PropertySphere Backend API");
});

test("health endpoint reports healthy", async () => {
  const response = await request(app).get("/health");
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "healthy");
});

test("readiness endpoint identifies current in-memory persistence", async () => {
  const response = await request(app).get("/ready");
  assert.equal(response.status, 200);
  assert.equal(response.body.persistence, "in-memory");
});

test("API index lists resource modules", async () => {
  const response = await request(app).get("/api/v1");
  assert.equal(response.status, 200);
  assert.equal(response.body.resources.length, 10);
});

test("property listing is publicly readable", async () => {
  const response = await request(app).get("/api/v1/properties");
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(response.body.data));
});

test("property details are publicly readable", async () => {
  const response = await request(app).get("/api/v1/properties/PS-1001");
  assert.equal(response.status, 200);
  assert.equal(response.body.data.id, "PS-1001");
});

test("unknown property returns 404", async () => {
  const response = await request(app).get("/api/v1/properties/UNKNOWN");
  assert.equal(response.status, 404);
});

test("property creation requires authentication", async () => {
  const response = await request(app)
    .post("/api/v1/properties")
    .send({ title: "Test property" });

  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("property update requires authentication", async () => {
  const response = await request(app)
    .patch("/api/v1/properties/PS-1001")
    .send({ title: "Unauthorized update" });

  assert.equal(response.status, 401);
});

test("property deletion requires authentication", async () => {
  const response = await request(app)
    .delete("/api/v1/properties/PS-1001");

  assert.equal(response.status, 401);
});

test("inquiry creation requires authentication", async () => {
  const response = await request(app)
    .post("/api/v1/inquiries")
    .send({
      applicantName: "Synthetic User",
      email: "synthetic@example.test"
    });

  assert.equal(response.status, 401);
});

test("maintenance creation requires authentication", async () => {
  const response = await request(app)
    .post("/api/v1/maintenance")
    .send({
      title: "Synthetic maintenance request",
      priority: "High"
    });

  assert.equal(response.status, 401);
});

test("payment creation requires authentication", async () => {
  const response = await request(app)
    .post("/api/v1/payments")
    .send({ amount: -100 });

  assert.equal(response.status, 401);
});

test("private units endpoint requires authentication", async () => {
  const response = await request(app).get("/api/v1/units");
  assert.equal(response.status, 401);
});

test("private lease endpoint requires authentication", async () => {
  const response = await request(app).get("/api/v1/leases");
  assert.equal(response.status, 401);
});

test("request ID is propagated", async () => {
  const response = await request(app)
    .get("/health")
    .set("X-Request-ID", "assessment04-test-request");

  assert.equal(response.status, 200);
  assert.equal(response.body.requestId, "assessment04-test-request");
});

test("unknown routes return structured 404", async () => {
  const response = await request(app).get("/this-route-does-not-exist");
  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
});