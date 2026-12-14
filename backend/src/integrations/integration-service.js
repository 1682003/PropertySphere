const crypto = require("node:crypto");

const state = {
    objects: new Map(),
    envelopes: new Map(),
    payments: new Map(),
    notifications: new Map(),
    idempotency: new Map()
};

const locations = [
    { name: "Indore", latitude: 22.7196, longitude: 75.8577 },
    { name: "Vijay Nagar, Indore", latitude: 22.7533, longitude: 75.8937 },
    { name: "Palasia, Indore", latitude: 22.7279, longitude: 75.8874 },
    { name: "Bhopal", latitude: 23.2599, longitude: 77.4126 },
    { name: "New Market, Bhopal", latitude: 23.2339, longitude: 77.4010 },
    { name: "Pune", latitude: 18.5204, longitude: 73.8567 }
];

function createId(prefix) {
    return `${prefix}_${crypto.randomUUID()}`;
}

function requireIdentity(req) {
    if (!req.auth || !req.auth.userId || !req.auth.organizationId) {
        const error = new Error("Authentication required.");
        error.status = 401;
        throw error;
    }

    return {
        userId: req.auth.userId,
        organizationId: req.auth.organizationId,
        role: req.auth.role
    };
}

function sameOrganization(record, identity) {
    return record && record.organizationId === identity.organizationId;
}

function getOrganizationRecord(map, id, identity) {
    const record = map.get(id);

    if (!sameOrganization(record, identity)) {
        return null;
    }

    return record;
}

function geocode(query) {
    const normalized = String(query || "").trim().toLowerCase();

    if (!normalized || normalized.length > 120) {
        const error = new Error("A valid location query is required.");
        error.status = 400;
        throw error;
    }

    const result = locations.find(
        (item) => item.name.toLowerCase() === normalized
    );

    return {
        provider: "mock-location-catalogue",
        mode: "sandbox",
        query,
        found: Boolean(result),
        location: result || null
    };
}

function createObject(req, input) {
    const identity = requireIdentity(req);

    const filename = String(input.filename || "").trim();
    const mimeType = String(input.mimeType || "").trim();
    const contentBase64 = String(input.contentBase64 || "");

    if (
        !filename ||
        filename.length > 180 ||
        /[\\/:*?"<>|]/.test(filename)
    ) {
        const error = new Error("Invalid filename.");
        error.status = 400;
        throw error;
    }

    const allowedMimeTypes = new Set([
        "application/pdf",
        "image/jpeg",
        "image/png",
        "text/plain"
    ]);

    if (!allowedMimeTypes.has(mimeType)) {
        const error = new Error("Unsupported MIME type.");
        error.status = 400;
        throw error;
    }

    if (
        !contentBase64 ||
        contentBase64.length > 1400000 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(contentBase64)
    ) {
        const error = new Error("Invalid base64 content.");
        error.status = 400;
        throw error;
    }

    const content = Buffer.from(contentBase64, "base64");

    if (content.length === 0 || content.length > 1024 * 1024) {
        const error = new Error("File must be between 1 byte and 1 MB.");
        error.status = 413;
        throw error;
    }

    const record = {
        id: createId("obj"),
        organizationId: identity.organizationId,
        uploadedBy: identity.userId,
        filename,
        mimeType,
        sizeBytes: content.length,
        sha256: crypto.createHash("sha256").update(content).digest("hex"),
        createdAt: new Date().toISOString(),
        provider: "memory-storage-adapter",
        mode: "sandbox"
    };

    state.objects.set(record.id, record);

    return { ...record };
}

function getObject(req, id) {
    const identity = requireIdentity(req);
    const record = getOrganizationRecord(state.objects, id, identity);

    if (!record) return null;

    // Until document-to-property/lease ACLs are persisted, limit access
    // to the uploader and organization administrators.
    if (
        identity.role !== "administrator" &&
        String(record.uploadedBy) !== String(identity.userId)
    ) {
        return null;
    }

    return { ...record };
}

function createEnvelope(req, input) {
    const identity = requireIdentity(req);

    const leaseId = String(input.leaseId || "").trim();
    const signerEmail = String(input.signerEmail || "").trim().toLowerCase();

    if (!leaseId || leaseId.length > 100) {
        const error = new Error("A valid leaseId is required.");
        error.status = 400;
        throw error;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signerEmail)) {
        const error = new Error("A valid signerEmail is required.");
        error.status = 400;
        throw error;
    }

    const record = {
        id: createId("env"),
        organizationId: identity.organizationId,
        createdBy: identity.userId,
        leaseId,
        signerEmail,
        status: "sent",
        provider: "mock-esignature-adapter",
        mode: "sandbox",
        legalEffect: "none",
        createdAt: new Date().toISOString(),
        completedAt: null
    };

    state.envelopes.set(record.id, record);

    return { ...record };
}

function getEnvelope(req, id) {
    const identity = requireIdentity(req);
    const record = getOrganizationRecord(state.envelopes, id, identity);
    return record ? { ...record } : null;
}

function simulateSignature(req, id) {
    const identity = requireIdentity(req);
    const record = getOrganizationRecord(state.envelopes, id, identity);

    if (!record) return null;

    if (record.status === "completed") {
        return { ...record };
    }

    record.status = "completed";
    record.completedAt = new Date().toISOString();

    return { ...record };
}

function createPaymentIntent(req, input, idempotencyKey) {
    const identity = requireIdentity(req);

    const permittedRoles = new Set([
        "property_owner",
        "active_tenant",
        "administrator"
    ]);

    if (!permittedRoles.has(identity.role)) {
        const error = new Error("Your role cannot create payment intents.");
        error.status = 403;
        throw error;
    }

    if (
        !idempotencyKey ||
        !/^[A-Za-z0-9._:-]{8,120}$/.test(idempotencyKey)
    ) {
        const error = new Error("A valid Idempotency-Key header is required.");
        error.status = 400;
        throw error;
    }

    const amountPaise = input.amountPaise;
    const currency = String(input.currency || "INR").toUpperCase();
    const reference = String(input.reference || "").trim();

    if (
        !Number.isSafeInteger(amountPaise) ||
        amountPaise <= 0 ||
        amountPaise > 100000000000
    ) {
        const error = new Error("amountPaise must be a positive safe integer.");
        error.status = 400;
        throw error;
    }

    if (currency !== "INR") {
        const error = new Error("Only INR is supported by this sandbox.");
        error.status = 400;
        throw error;
    }

    if (!reference || reference.length > 120) {
        const error = new Error("A valid payment reference is required.");
        error.status = 400;
        throw error;
    }

    const key = `${identity.organizationId}:${idempotencyKey}`;
    const fingerprint = crypto
        .createHash("sha256")
        .update(JSON.stringify({ amountPaise, currency, reference }))
        .digest("hex");

    const existing = state.idempotency.get(key);

    if (existing) {
        if (existing.fingerprint !== fingerprint) {
            const error = new Error(
                "Idempotency key was already used with different payment data."
            );
            error.status = 409;
            throw error;
        }

        return {
            ...state.payments.get(existing.paymentId),
            idempotentReplay: true
        };
    }

    const record = {
        id: createId("pay"),
        organizationId: identity.organizationId,
        createdBy: identity.userId,
        amountPaise,
        currency,
        reference,
        status: "pending",
        provider: "mock-payment-adapter",
        mode: "sandbox",
        realMoneyCharged: false,
        providerReference: null,
        createdAt: new Date().toISOString(),
        completedAt: null
    };

    state.payments.set(record.id, record);
    state.idempotency.set(key, {
        fingerprint,
        paymentId: record.id
    });

    return { ...record, idempotentReplay: false };
}

function getPayment(req, id) {
    const identity = requireIdentity(req);
    const record = getOrganizationRecord(state.payments, id, identity);
    return record ? { ...record } : null;
}

function simulatePaymentSuccess(req, id) {
    const identity = requireIdentity(req);
    const record = getOrganizationRecord(state.payments, id, identity);

    if (!record) return null;

    if (record.status === "succeeded") {
        return { ...record };
    }

    if (record.status !== "pending") {
        const error = new Error("Only pending payments can be completed.");
        error.status = 409;
        throw error;
    }

    record.status = "succeeded";
    record.providerReference = createId("mock_ref");
    record.completedAt = new Date().toISOString();

    return { ...record };
}

function createNotification(req, input) {
    const identity = requireIdentity(req);

    const channel = String(input.channel || "").toLowerCase();
    const recipient = String(input.recipient || "").trim();
    const message = String(input.message || "").trim();

    if (!["email", "sms", "push"].includes(channel)) {
        const error = new Error("channel must be email, sms or push.");
        error.status = 400;
        throw error;
    }

    if (!recipient || recipient.length > 180 || !message || message.length > 2000) {
        const error = new Error("A valid recipient and message are required.");
        error.status = 400;
        throw error;
    }

    const record = {
        id: createId("ntf"),
        organizationId: identity.organizationId,
        createdBy: identity.userId,
        channel,
        recipient,
        message,
        status: "queued_simulation",
        provider: "local-notification-simulator",
        mode: "sandbox",
        dispatched: false,
        createdAt: new Date().toISOString()
    };

    state.notifications.set(record.id, record);

    return { ...record };
}

function listNotifications(req) {
    const identity = requireIdentity(req);

    return [...state.notifications.values()]
        .filter((item) => item.organizationId === identity.organizationId)
        .map((item) => ({ ...item }));
}

function resetIntegrationState() {
    for (const map of Object.values(state)) {
        map.clear();
    }
}

module.exports = {
    geocode,
    createObject,
    getObject,
    createEnvelope,
    getEnvelope,
    simulateSignature,
    createPaymentIntent,
    getPayment,
    simulatePaymentSuccess,
    createNotification,
    listNotifications,
    resetIntegrationState
};
