const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "docs", "openapi.json");
const spec = JSON.parse(fs.readFileSync(file, "utf8"));

spec.openapi = spec.openapi || "3.0.3";
spec.info = spec.info || { title: "PropertySphere API", version: "1.0.0" };
spec.paths = spec.paths || {};
spec.components = spec.components || {};
spec.components.securitySchemes = spec.components.securitySchemes || {};
spec.tags = spec.tags || [];

const schemes = spec.components.securitySchemes;
let bearerName = Object.keys(schemes).find(k =>
  schemes[k] && schemes[k].type === "http" && schemes[k].scheme === "bearer"
);

if (!bearerName) {
  bearerName = "BearerAuth";
  schemes[bearerName] = {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description: "JWT access token obtained from the PropertySphere authentication API."
  };
}

if (!spec.tags.some(t => t.name === "Rental Lifecycle")) {
  spec.tags.push({
    name: "Rental Lifecycle",
    description: "PostgreSQL-backed application review, lease activation, rent collection and lease ledger operations."
  });
}

const jsonBody = {
  required: true,
  content: {
    "application/json": {
      schema: {
        type: "object",
        additionalProperties: true
      }
    }
  }
};

function response(description, schema) {
  const value = { description };
  if (schema) {
    value.content = {
      "application/json": {
        schema: {
          type: "object",
          additionalProperties: true
        }
      }
    };
  }
  return value;
}

function operation(summary, description, operationId, body, successCode, successDescription) {
  const op = {
    tags: ["Rental Lifecycle"],
    summary,
    description,
    operationId,
    security: [{ [bearerName]: [] }],
    responses: {
      [String(successCode)]: response(successDescription, true),
      "400": response("Invalid request or validation failure.", true),
      "401": response("Authentication is required.", true),
      "403": response("The authenticated user is not authorized for this resource.", true),
      "404": response("The requested application or lease was not found.", true),
      "409": response("The operation conflicts with the current application, lease, or idempotency state.", true),
      "422": response("The requested business operation is not valid.", true),
      "500": response("Unexpected server error.", true)
    }
  };
  if (body) op.requestBody = body;
  return op;
}

spec.paths["/api/v1/lifecycle/applications/{id}/review"] = {
  ...(spec.paths["/api/v1/lifecycle/applications/{id}/review"] || {}),
  post: {
    ...operation(
      "Review a rental application",
      "Reviews an existing application. The backend enforces property access and application workflow rules before updating PostgreSQL state. Request fields are validated by the lifecycle route.",
      "reviewRentalApplication",
      jsonBody,
      200,
      "Application review completed."
    ),
    parameters: [{
      name: "id",
      in: "path",
      required: true,
      description: "Application identifier.",
      schema: { type: "string" }
    }]
  }
};

spec.paths["/api/v1/lifecycle/leases"] = {
  ...(spec.paths["/api/v1/lifecycle/leases"] || {}),
  post: operation(
    "Create and activate a lease",
    "Creates a lease from an approved application. The backend checks application approval, organization/property/unit relationships and lease constraints, then persists the lease and rent schedule transactionally. An application is not a confirmed tenancy until the required approval and lease steps complete.",
    "createRentalLease",
    jsonBody,
    201,
    "Lease and rent schedule created."
  )
};

spec.paths["/api/v1/lifecycle/leases/{leaseId}/rent-payments"] = {
  ...(spec.paths["/api/v1/lifecycle/leases/{leaseId}/rent-payments"] || {}),
  post: {
    ...operation(
      "Record a rent payment",
      "Records a rent payment against the specified lease. The backend applies transaction and idempotency checks, rejects invalid or excessive payments, and updates the PostgreSQL rent ledger.",
      "recordLeaseRentPayment",
      jsonBody,
      201,
      "Rent payment recorded."
    ),
    parameters: [{
      name: "leaseId",
      in: "path",
      required: true,
      description: "Lease identifier.",
      schema: { type: "string" }
    }]
  }
};

spec.paths["/api/v1/lifecycle/leases/{leaseId}/ledger"] = {
  ...(spec.paths["/api/v1/lifecycle/leases/{leaseId}/ledger"] || {}),
  get: {
    ...operation(
      "Get a lease rent ledger",
      "Returns the rent ledger for a lease. Access is restricted to authorized owners, assigned brokers where applicable, administrators, and the active tenant associated with that lease.",
      "getLeaseRentLedger",
      null,
      200,
      "Lease ledger returned."
    ),
    parameters: [{
      name: "leaseId",
      in: "path",
      required: true,
      description: "Lease identifier.",
      schema: { type: "string" }
    }]
  }
};

fs.writeFileSync(file, JSON.stringify(spec, null, 2) + "\n", "utf8");

const expected = [
  "/api/v1/lifecycle/applications/{id}/review",
  "/api/v1/lifecycle/leases",
  "/api/v1/lifecycle/leases/{leaseId}/rent-payments",
  "/api/v1/lifecycle/leases/{leaseId}/ledger"
];

for (const p of expected) {
  if (!spec.paths[p]) throw new Error("OpenAPI lifecycle path missing: " + p);
}
console.log("Lifecycle OpenAPI paths verified:", expected.length);
console.log("Total documented paths:", Object.keys(spec.paths).length);
