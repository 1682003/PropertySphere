"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const spec = require("../docs/openapi.json");
const collection = require("../docs/PropertySphere.postman_collection.json");

const resources = [
  "properties",
  "units",
  "listings",
  "inquiries",
  "visits",
  "applications",
  "leases",
  "rentSchedules",
  "payments",
  "maintenance"
];

test("OpenAPI document uses version 3.1", () => {
  assert.equal(spec.openapi, "3.1.0");
});

test("OpenAPI document has title and version", () => {
  assert.equal(spec.info.title, "PropertySphere API");
  assert.equal(spec.info.version, "1.0.0");
});

test("All ten resource collection paths are documented", () => {
  for (const resource of resources) {
    assert.ok(spec.paths[`/api/v1/${resource}`], `${resource} collection path missing`);
  }
});

test("Every resource has list, create, get, update and delete operations", () => {
  for (const resource of resources) {
    const collectionPath = spec.paths[`/api/v1/${resource}`];
    const recordPath = spec.paths[`/api/v1/${resource}/{id}`];

    assert.ok(collectionPath.get);
    assert.ok(collectionPath.post);
    assert.ok(recordPath.get);
    assert.ok(recordPath.patch);
    assert.ok(recordPath.delete);
  }
});

test("Authentication endpoints are documented", () => {
  const expected = [
    ["/api/v1/auth/bootstrap", "post"],
    ["/api/v1/auth/login", "post"],
    ["/api/v1/auth/refresh", "post"],
    ["/api/v1/auth/logout", "post"],
    ["/api/v1/auth/me", "get"]
  ];

  for (const [url, method] of expected) {
    assert.ok(spec.paths[url]?.[method], `${method.toUpperCase()} ${url} missing`);
  }
});

test("All integration endpoints are documented", () => {
  const expected = [
    ["/api/v1/integrations/maps/geocode", "get"],
    ["/api/v1/integrations/storage/objects", "post"],
    ["/api/v1/integrations/storage/objects/{id}", "get"],
    ["/api/v1/integrations/esignature/envelopes", "post"],
    ["/api/v1/integrations/esignature/envelopes/{id}", "get"],
    ["/api/v1/integrations/esignature/envelopes/{id}/simulate-sign", "post"],
    ["/api/v1/integrations/payments/intents", "post"],
    ["/api/v1/integrations/payments/intents/{id}", "get"],
    ["/api/v1/integrations/payments/intents/{id}/simulate-success", "post"],
    ["/api/v1/integrations/notifications", "post"],
    ["/api/v1/integrations/notifications", "get"]
  ];

  for (const [url, method] of expected) {
    assert.ok(spec.paths[url]?.[method], `${method.toUpperCase()} ${url} missing`);
  }
});

test("Bearer JWT security scheme is defined", () => {
  assert.equal(spec.components.securitySchemes.bearerAuth.type, "http");
  assert.equal(spec.components.securitySchemes.bearerAuth.scheme, "bearer");
});

test("Public resource reads are documented without bearer security", () => {
  assert.deepEqual(spec.paths["/api/v1/properties"].get.security, []);
  assert.deepEqual(spec.paths["/api/v1/listings"].get.security, []);
});

test("Protected resource writes require bearer security", () => {
  assert.deepEqual(spec.paths["/api/v1/properties"].post.security, [{ bearerAuth: [] }]);
  assert.deepEqual(spec.paths["/api/v1/leases/{id}"].patch.security, [{ bearerAuth: [] }]);
});

test("Payment intent documents idempotency header", () => {
  const parameters = spec.paths["/api/v1/integrations/payments/intents"].post.parameters;
  assert.ok(parameters.some(item => item.name === "Idempotency-Key" && item.required === true));
});

test("Resource schemas include required fields", () => {
  for (const resource of resources) {
    assert.ok(spec.components.schemas[`${resource}Input`]);
    assert.ok(spec.components.schemas[`${resource}Input`].required.length > 0);
    assert.ok(spec.components.schemas[`${resource}Patch`]);
  }
});

test("Operation IDs are unique", () => {
  const ids = [];

  for (const item of Object.values(spec.paths)) {
    for (const operation of Object.values(item)) {
      if (operation.operationId) ids.push(operation.operationId);
    }
  }

  assert.equal(new Set(ids).size, ids.length);
});

test("Every local OpenAPI reference resolves", () => {
  const schemas = spec.components.schemas;

  function walk(value) {
    if (!value || typeof value !== "object") return;

    if (typeof value.$ref === "string") {
      const match = value.$ref.match(/^#\/components\/schemas\/(.+)$/);
      if (match) assert.ok(schemas[match[1]], `Unresolved schema reference: ${value.$ref}`);
    }

    for (const child of Object.values(value)) walk(child);
  }

  walk(spec.paths);
});

test("Postman collection is version 2.1 and contains requests", () => {
  assert.match(collection.info.schema, /collection\/v2\.1\.0/);
  assert.ok(collection.item.length >= 60);
});

test("Documentation routes are registered in Express application", () => {
  const appSource = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  assert.match(appSource, /api\/docs\.json/);
  assert.match(appSource, /api\/docs/);
  assert.match(appSource, /swaggerUi\.setup/);
});

test("API CORS configuration permits Idempotency-Key header", () => {
  const appSource = fs.readFileSync(path.join(root, "src", "app.js"), "utf8");
  assert.match(appSource, /Idempotency-Key/);
});

test("Documentation explicitly discloses current persistence and sandbox limitations", () => {
  assert.match(spec.info.description, /in-memory/);
  assert.match(spec.info.description, /sandbox/);
  assert.match(spec.info.description, /no dedicated HTTP rental-lifecycle workflow endpoints/i);
});
const request = require("supertest");
const { app } = require("../src/app");

test("Swagger UI JSON endpoint responds over HTTP", async () => {
  const response = await request(app).get("/api/docs.json");

  assert.equal(response.status, 200);
  assert.equal(response.body.openapi, "3.1.0");
  assert.ok(response.body.paths);
});

test("Swagger UI page responds over HTTP", async () => {
  const response = await request(app).get("/api/docs/");

  assert.equal(response.status, 200);
  assert.match(response.text, /swagger/i);
});
