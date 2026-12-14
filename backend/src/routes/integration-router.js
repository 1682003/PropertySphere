const express = require("express");
const jwt = require("jsonwebtoken");
const service = require("../integrations/integration-service");

const router = express.Router();

function authenticate(req, res, next) {
    try {
        const header = req.headers.authorization || "";
        const match = header.match(/^Bearer\s+(.+)$/i);

        if (!match) {
            return res.status(401).json({
                error: "Authentication required.",
                requestId: req.requestId
            });
        }

        const secret = process.env.JWT_ACCESS_SECRET;

        if (!secret) {
            return res.status(503).json({
                error: "Authentication is not configured."
            });
        }

        const payload = jwt.verify(match[1], secret, {
            algorithms: ["HS256"],
            issuer: process.env.JWT_ISSUER || "propertiesphere-api",
            audience: process.env.JWT_AUDIENCE || "propertiesphere-client"
        });

        const userId = payload.sub || payload.userId;
        const organizationId = payload.organizationId || payload.organization_id;
        const role = payload.role;

        if (!userId || !organizationId || !role) {
            return res.status(401).json({
                error: "Access token does not contain required identity claims."
            });
        }

        req.auth = {
            userId,
            organizationId,
            role,
            email: payload.email
        };

        return next();
    } catch (error) {
        return res.status(401).json({
            error: "Invalid or expired access token."
        });
    }
}

function handle(handler) {
    return (req, res) => {
        try {
            const result = handler(req);

            if (result === null) {
                return res.status(404).json({
                    error: "Integration resource not found.",
                    requestId: req.requestId
                });
            }

            return res.status(200).json({
                data: result,
                requestId: req.requestId
            });
        } catch (error) {
            const status = Number.isInteger(error.status) ? error.status : 500;

            return res.status(status).json({
                error: status === 500 ? "Integration operation failed." : error.message,
                requestId: req.requestId
            });
        }
    };
}

router.use(authenticate);

router.get("/maps/geocode", handle((req) => {
    return service.geocode(req.query.q);
}));

router.post("/storage/objects", handle((req) => {
    return service.createObject(req, req.body || {});
}));

router.get("/storage/objects/:id", handle((req) => {
    return service.getObject(req, req.params.id);
}));

router.post("/esignature/envelopes", handle((req) => {
    const data = service.createEnvelope(req, req.body || {});
    return { ...data, httpStatus: 201 };
}));

router.get("/esignature/envelopes/:id", handle((req) => {
    return service.getEnvelope(req, req.params.id);
}));

router.post("/esignature/envelopes/:id/simulate-sign", handle((req) => {
    return service.simulateSignature(req, req.params.id);
}));

router.post("/payments/intents", (req, res) => {
    try {
        const data = service.createPaymentIntent(
            req,
            req.body || {},
            req.get("Idempotency-Key")
        );

        return res.status(data.idempotentReplay ? 200 : 201).json({
            data,
            requestId: req.requestId
        });
    } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 500;

        return res.status(status).json({
            error: status === 500 ? "Payment intent operation failed." : error.message,
            requestId: req.requestId
        });
    }
});

router.get("/payments/intents/:id", handle((req) => {
    return service.getPayment(req, req.params.id);
}));

router.post("/payments/intents/:id/simulate-success", handle((req) => {
    return service.simulatePaymentSuccess(req, req.params.id);
}));

router.post("/notifications", (req, res) => {
    try {
        const data = service.createNotification(req, req.body || {});

        return res.status(202).json({
            data,
            requestId: req.requestId
        });
    } catch (error) {
        const status = Number.isInteger(error.status) ? error.status : 500;

        return res.status(status).json({
            error: status === 500 ? "Notification operation failed." : error.message,
            requestId: req.requestId
        });
    }
});

router.get("/notifications", handle((req) => {
    return service.listNotifications(req);
}));

module.exports = router;