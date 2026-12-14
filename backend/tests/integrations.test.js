const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const request = require("supertest");

require("../src/db/pool");

const { app } = require("../src/app");
const service = require("../src/integrations/integration-service");

const secret = process.env.JWT_ACCESS_SECRET;
const issuer = process.env.JWT_ISSUER || "propertiesphere-api";
const audience = process.env.JWT_AUDIENCE || "propertiesphere-client";

if (!secret) {
    throw new Error("JWT_ACCESS_SECRET is required by integration tests.");
}

function token({
    userId = "integration-user-1",
    organizationId = "integration-org-1",
    role = "administrator"
} = {}) {
    return jwt.sign(
        {
            sub: userId,
            organizationId,
            role,
            email: `${userId}@example.test`
        },
        secret,
        {
            algorithm: "HS256",
            expiresIn: "10m",
            issuer,
            audience
        }
    );
}

function client(identity) {
    const authorization = `Bearer ${token(identity)}`;

    return {
        get(path) {
            return request(app).get(path).set("Authorization", authorization);
        },
        post(path) {
            return request(app).post(path).set("Authorization", authorization);
        },
        patch(path) {
            return request(app).patch(path).set("Authorization", authorization);
        },
        delete(path) {
            return request(app).delete(path).set("Authorization", authorization);
        }
    };
}

test.beforeEach(() => {
    service.resetIntegrationState();
});

test("integration endpoints reject unauthenticated requests", async () => {
    const response = await request(app)
        .get("/api/v1/integrations/maps/geocode?q=Indore");

    assert.equal(response.status, 401);
});

test("mock geocoding returns deterministic sandbox location", async () => {
    const response = await client()
        .get("/api/v1/integrations/maps/geocode?q=Indore");

    assert.equal(response.status, 200);
    assert.equal(response.body.data.mode, "sandbox");
    assert.equal(response.body.data.found, true);
    assert.equal(response.body.data.location.name, "Indore");
});

test("unknown mock geocoding location returns found false", async () => {
    const response = await client()
        .get("/api/v1/integrations/maps/geocode?q=Unknown%20Town");

    assert.equal(response.status, 200);
    assert.equal(response.body.data.found, false);
});

test("storage creates metadata and SHA-256 without returning raw content", async () => {
    const response = await client().post("/api/v1/integrations/storage/objects")
        .send({
            filename: "lease.pdf",
            mimeType: "application/pdf",
            contentBase64: Buffer.from("synthetic lease document").toString("base64")
        });

    assert.equal(response.status, 200);
    assert.match(response.body.data.sha256, /^[a-f0-9]{64}$/);
    assert.equal(response.body.data.filename, "lease.pdf");
    assert.equal(response.body.data.mode, "sandbox");
    assert.equal("contentBase64" in response.body.data, false);
});

test("storage rejects unsupported MIME types", async () => {
    const response = await client().post("/api/v1/integrations/storage/objects")
        .send({
            filename: "payload.exe",
            mimeType: "application/x-msdownload",
            contentBase64: Buffer.from("test").toString("base64")
        });

    assert.equal(response.status, 400);
});

test("storage objects cannot be read across organizations", async () => {
    const created = await client().post("/api/v1/integrations/storage/objects")
        .send({
            filename: "private.pdf",
            mimeType: "application/pdf",
            contentBase64: Buffer.from("private").toString("base64")
        });

    assert.equal(created.status, 200);

    const response = await client({
        userId: "other-user",
        organizationId: "different-organization",
        role: "administrator"
    }).get(`/api/v1/integrations/storage/objects/${created.body.data.id}`);

    assert.equal(response.status, 404);
});

test("e-signature envelope is explicitly non-binding", async () => {
    const response = await client()
        .post("/api/v1/integrations/esignature/envelopes")
        .send({
            leaseId: "LEASE-1001",
            signerEmail: "tenant@example.test"
        });

    assert.equal(response.status, 200);
    assert.equal(response.body.data.status, "sent");
    assert.equal(response.body.data.legalEffect, "none");
    assert.equal(response.body.data.mode, "sandbox");
});

test("e-signature completion is simulated and retrievable", async () => {
    const created = await client()
        .post("/api/v1/integrations/esignature/envelopes")
        .send({
            leaseId: "LEASE-1002",
            signerEmail: "tenant@example.test"
        });

    const completed = await client()
        .post(`/api/v1/integrations/esignature/envelopes/${created.body.data.id}/simulate-sign`);

    assert.equal(completed.status, 200);
    assert.equal(completed.body.data.status, "completed");
    assert.ok(completed.body.data.completedAt);
    assert.equal(completed.body.data.legalEffect, "none");
});

test("payment intent requires idempotency key", async () => {
    const response = await client()
        .post("/api/v1/integrations/payments/intents")
        .send({
            amountPaise: 1500000,
            currency: "INR",
            reference: "RENT-1001"
        });

    assert.equal(response.status, 400);
});

test("payment idempotency returns the original intent for identical input", async () => {
    const payload = {
        amountPaise: 1500000,
        currency: "INR",
        reference: "RENT-1002"
    };

    const first = await client()
        .post("/api/v1/integrations/payments/intents")
        .set("Idempotency-Key", "rent-payment-1002")
        .send(payload);

    const second = await client()
        .post("/api/v1/integrations/payments/intents")
        .set("Idempotency-Key", "rent-payment-1002")
        .send(payload);

    assert.equal(first.status, 201);
    assert.equal(second.status, 200);
    assert.equal(first.body.data.id, second.body.data.id);
    assert.equal(second.body.data.idempotentReplay, true);
});

test("reusing payment idempotency key with different data returns conflict", async () => {
    const endpoint = "/api/v1/integrations/payments/intents";

    await client()
        .post(endpoint)
        .set("Idempotency-Key", "rent-payment-conflict")
        .send({
            amountPaise: 100000,
            currency: "INR",
            reference: "RENT-A"
        });

    const response = await client()
        .post(endpoint)
        .set("Idempotency-Key", "rent-payment-conflict")
        .send({
            amountPaise: 200000,
            currency: "INR",
            reference: "RENT-B"
        });

    assert.equal(response.status, 409);
});

test("broker role cannot create payment intents", async () => {
    const response = await client({
        userId: "broker-1",
        organizationId: "integration-org-1",
        role: "broker"
    })
        .post("/api/v1/integrations/payments/intents")
        .set("Idempotency-Key", "broker-payment-001")
        .send({
            amountPaise: 100000,
            currency: "INR",
            reference: "RENT-BROKER"
        });

    assert.equal(response.status, 403);
});

test("payment success endpoint only simulates completion", async () => {
    const created = await client()
        .post("/api/v1/integrations/payments/intents")
        .set("Idempotency-Key", "rent-payment-success")
        .send({
            amountPaise: 250000,
            currency: "INR",
            reference: "RENT-1003"
        });

    assert.equal(created.status, 201);

    const completed = await client()
        .post(`/api/v1/integrations/payments/intents/${created.body.data.id}/simulate-success`);

    assert.equal(completed.status, 200);
    assert.equal(completed.body.data.status, "succeeded");
    assert.equal(completed.body.data.realMoneyCharged, false);
    assert.ok(completed.body.data.providerReference);
});

test("notifications are queued locally and visible within organization", async () => {
    const created = await client()
        .post("/api/v1/integrations/notifications")
        .send({
            channel: "email",
            recipient: "tenant@example.test",
            message: "Your rent reminder is ready."
        });

    assert.equal(created.status, 202);
    assert.equal(created.body.data.status, "queued_simulation");
    assert.equal(created.body.data.dispatched, false);

    const listed = await client()
        .get("/api/v1/integrations/notifications");

    assert.equal(listed.status, 200);
    assert.equal(listed.body.data.length, 1);
});

test("notifications are isolated by organization", async () => {
    await client().post("/api/v1/integrations/notifications")
        .send({
            channel: "sms",
            recipient: "+910000000000",
            message: "Synthetic notification."
        });

    const response = await client({
        userId: "other-user",
        organizationId: "other-org",
        role: "administrator"
    }).get("/api/v1/integrations/notifications");

    assert.equal(response.status, 200);
    assert.equal(response.body.data.length, 0);
});