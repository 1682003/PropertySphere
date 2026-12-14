"use strict";

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const docs = path.join(root, "docs");
const output = path.join(docs, "openapi.json");
const postmanOutput = path.join(docs, "PropertySphere.postman_collection.json");

const resources = {
  properties: {
    tag: "Properties",
    required: ["title", "propertyType", "city", "locality", "address", "monthlyRent", "bedrooms", "bathrooms", "areaSqFt"],
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      propertyType: { type: "string", enum: ["Apartment", "Villa", "Independent House", "Studio", "Commercial"] },
      city: { type: "string" },
      locality: { type: "string" },
      address: { type: "string" },
      monthlyRent: { type: "number", exclusiveMinimum: 0 },
      bedrooms: { type: "number", minimum: 0 },
      bathrooms: { type: "number", minimum: 0 },
      areaSqFt: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Available", "Under Review", "Rented", "Draft"], default: "Available" }
    }
  },
  units: {
    tag: "Units",
    required: ["propertyId", "unitNumber", "bedrooms", "bathrooms", "monthlyRent"],
    properties: {
      propertyId: { type: "string" },
      unitNumber: { type: "string" },
      bedrooms: { type: "number", minimum: 0 },
      bathrooms: { type: "number", minimum: 0 },
      monthlyRent: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Available", "Occupied", "Maintenance"], default: "Available" }
    }
  },
  listings: {
    tag: "Listings",
    required: ["propertyId", "title", "description", "monthlyRent"],
    properties: {
      propertyId: { type: "string" },
      title: { type: "string" },
      description: { type: "string", minLength: 1, maxLength: 5000 },
      monthlyRent: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Draft", "Published", "Paused", "Closed"], default: "Draft" }
    }
  },
  inquiries: {
    tag: "Inquiries",
    required: ["propertyId", "name", "email", "phone", "message"],
    properties: {
      propertyId: { type: "string" },
      name: { type: "string" },
      email: { type: "string", format: "email" },
      phone: { type: "string" },
      message: { type: "string", minLength: 1, maxLength: 3000 },
      status: { type: "string", enum: ["New", "Contacted", "Qualified", "Closed"], default: "New" }
    }
  },
  visits: {
    tag: "Visits",
    required: ["propertyId", "visitorName", "scheduledAt"],
    properties: {
      propertyId: { type: "string" },
      visitorName: { type: "string" },
      scheduledAt: { type: "string", minLength: 10 },
      status: { type: "string", enum: ["Requested", "Confirmed", "Completed", "Cancelled"], default: "Requested" }
    }
  },
  applications: {
    tag: "Applications",
    required: ["propertyId", "applicantName", "email", "monthlyIncome"],
    properties: {
      propertyId: { type: "string" },
      applicantName: { type: "string" },
      email: { type: "string", format: "email" },
      monthlyIncome: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Submitted", "UnderReview", "Approved", "Rejected", "Withdrawn"], default: "Submitted" }
    }
  },
  leases: {
    tag: "Leases",
    required: ["propertyId", "unitId", "tenantName", "startDate", "endDate", "monthlyRent"],
    properties: {
      propertyId: { type: "string" },
      unitId: { type: "string" },
      tenantName: { type: "string" },
      startDate: { type: "string", minLength: 10 },
      endDate: { type: "string", minLength: 10 },
      monthlyRent: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Draft", "Pending", "Active", "Expired", "Terminated"], default: "Draft" }
    }
  },
  rentSchedules: {
    tag: "Rent Schedules",
    required: ["leaseId", "dueDate", "amount"],
    properties: {
      leaseId: { type: "string" },
      dueDate: { type: "string", minLength: 10 },
      amount: { type: "number", exclusiveMinimum: 0 },
      status: { type: "string", enum: ["Upcoming", "Due", "Paid", "Overdue"], default: "Upcoming" }
    }
  },
  payments: {
    tag: "Payments",
    required: ["leaseId", "amount"],
    properties: {
      leaseId: { type: "string" },
      amount: { type: "number", exclusiveMinimum: 0 },
      method: { type: "string", enum: ["UPI", "BankTransfer", "Card", "Cash"] },
      reference: { type: "string", maxLength: 200 },
      status: { type: "string", enum: ["Pending", "Succeeded", "Failed", "Refunded"], default: "Pending" }
    }
  },
  maintenance: {
    tag: "Maintenance",
    required: ["propertyId", "title", "description"],
    properties: {
      propertyId: { type: "string" },
      title: { type: "string" },
      description: { type: "string", minLength: 1, maxLength: 3000 },
      priority: { type: "string", enum: ["Low", "Medium", "High", "Urgent"], default: "Medium" },
      status: { type: "string", enum: ["Open", "Assigned", "InProgress", "Resolved", "Closed"], default: "Open" }
    }
  }
};

const ref = name => ({ $ref: `#/components/schemas/${name}` });

const genericSuccess = {
  description: "Successful operation.",
  content: {
    "application/json": {
      schema: ref("SuccessResponse")
    }
  }
};

const errorResponse = {
  description: "Request failed. Actual error envelope varies by route.",
  content: {
    "application/json": {
      schema: ref("ErrorResponse")
    }
  }
};

const paths = {};

function addPath(url, method, operation) {
  if (!paths[url]) paths[url] = {};
  paths[url][method] = operation;
}

function operationId(resource, action) {
  return `${action}${resource.charAt(0).toUpperCase()}${resource.slice(1)}`;
}

for (const [resource, config] of Object.entries(resources)) {
  const base = `/api/v1/${resource}`;
  const publicRead = ["properties", "listings"].includes(resource);
  const security = publicRead ? [] : [{ bearerAuth: [] }];

  addPath(base, "get", {
    tags: [config.tag],
    operationId: operationId(resource, "list"),
    summary: `List ${resource}`,
    description: publicRead
      ? "Public read endpoint. Authenticated callers are additionally scoped by authorization checks."
      : "Requires bearer authentication and record-level access checks.",
    security,
    parameters: [
      { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
      { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
      { name: "city", in: "query", schema: { type: "string" } },
      { name: "status", in: "query", schema: { type: "string" } },
      { name: "propertyId", in: "query", schema: { type: "string" } },
      { name: "leaseId", in: "query", schema: { type: "string" } },
      { name: "q", in: "query", description: "Case-insensitive substring search across record values.", schema: { type: "string" } },
      { name: "X-Request-ID", in: "header", schema: { type: "string", maxLength: 100 } }
    ],
    responses: {
      "200": {
        description: "Paginated resource collection.",
        content: {
          "application/json": {
            schema: ref("PaginatedResponse")
          }
        }
      },
      "401": errorResponse,
      "403": errorResponse
    }
  });

  addPath(`${base}/{id}`, "get", {
    tags: [config.tag],
    operationId: operationId(resource, "get"),
    summary: `Get ${resource} record`,
    security,
    parameters: [{ $ref: "#/components/parameters/ResourceId" }],
    responses: {
      "200": genericSuccess,
      "401": errorResponse,
      "403": errorResponse,
      "404": errorResponse
    }
  });

  addPath(base, "post", {
    tags: [config.tag],
    operationId: operationId(resource, "create"),
    summary: `Create ${resource} record`,
    security: [{ bearerAuth: [] }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: ref(`${resource}Input`)
        }
      }
    },
    responses: {
      "201": genericSuccess,
      "400": errorResponse,
      "401": errorResponse,
      "403": errorResponse
    }
  });

  addPath(`${base}/{id}`, "patch", {
    tags: [config.tag],
    operationId: operationId(resource, "update"),
    summary: `Update ${resource} record`,
    description: "Partial JSON body is merged with the existing record and validated against the complete resource schema.",
    security: [{ bearerAuth: [] }],
    parameters: [{ $ref: "#/components/parameters/ResourceId" }],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: ref(`${resource}Patch`)
        }
      }
    },
    responses: {
      "200": genericSuccess,
      "400": errorResponse,
      "401": errorResponse,
      "403": errorResponse,
      "404": errorResponse
    }
  });

  addPath(`${base}/{id}`, "delete", {
    tags: [config.tag],
    operationId: operationId(resource, "delete"),
    summary: `Delete ${resource} record`,
    security: [{ bearerAuth: [] }],
    parameters: [{ $ref: "#/components/parameters/ResourceId" }],
    responses: {
      "200": genericSuccess,
      "401": errorResponse,
      "403": errorResponse,
      "404": errorResponse
    }
  });
}

addPath("/", "get", {
  tags: ["System"],
  operationId: "getServiceRoot",
  summary: "Service information",
  responses: { "200": genericSuccess }
});

addPath("/health", "get", {
  tags: ["System"],
  operationId: "getHealth",
  summary: "Health check",
  responses: { "200": genericSuccess }
});

addPath("/ready", "get", {
  tags: ["System"],
  operationId: "getReadiness",
  summary: "Readiness check",
  description: "Current implementation reports in-memory persistence.",
  responses: { "200": genericSuccess }
});

addPath("/api/v1", "get", {
  tags: ["System"],
  operationId: "getApiIndex",
  summary: "API resource index",
  responses: { "200": genericSuccess }
});

const authBase = "/api/v1/auth";

addPath(`${authBase}/bootstrap`, "post", {
  tags: ["Authentication"],
  operationId: "bootstrapOrganization",
  summary: "Create initial organization and administrator",
  description: "One-time bootstrap. Requires X-Bootstrap-Secret. Does not issue tokens.",
  parameters: [{ name: "X-Bootstrap-Secret", in: "header", required: true, schema: { type: "string" } }],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: ref("BootstrapRequest")
      }
    }
  },
  responses: {
    "201": genericSuccess,
    "403": errorResponse,
    "409": errorResponse
  }
});

addPath(`${authBase}/login`, "post", {
  tags: ["Authentication"],
  operationId: "login",
  summary: "Authenticate user",
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: ref("LoginRequest")
      }
    }
  },
  responses: {
    "200": genericSuccess,
    "401": errorResponse
  }
});

addPath(`${authBase}/refresh`, "post", {
  tags: ["Authentication"],
  operationId: "refreshSession",
  summary: "Rotate refresh token",
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: ref("RefreshRequest")
      }
    }
  },
  responses: {
    "200": genericSuccess,
    "401": errorResponse
  }
});

addPath(`${authBase}/logout`, "post", {
  tags: ["Authentication"],
  operationId: "logout",
  summary: "Revoke refresh token",
  requestBody: {
    required: true,
    content: {
      "application/json": {
        schema: ref("RefreshRequest")
      }
    }
  },
  responses: {
    "200": genericSuccess
  }
});

addPath(`${authBase}/me`, "get", {
  tags: ["Authentication"],
  operationId: "getCurrentUser",
  summary: "Get authenticated user profile",
  security: [{ bearerAuth: [] }],
  responses: {
    "200": genericSuccess,
    "401": errorResponse
  }
});

const integrationBase = "/api/v1/integrations";

function integrationOperation(method, suffix, id, summary, requestSchema, extra = {}) {
  const parameters = [];
  if (id) parameters.push({ name: "id", in: "path", required: true, schema: { type: "string" } });

  if (extra.query) parameters.push(...extra.query);
  if (extra.headers) parameters.push(...extra.headers);

  const operation = {
    tags: ["Integrations"],
    operationId: extra.operationId,
    summary,
    security: [{ bearerAuth: [] }],
    parameters,
    responses: extra.responses || {
      "200": genericSuccess,
      "400": errorResponse,
      "401": errorResponse,
      "404": errorResponse
    }
  };

  if (requestSchema) {
    operation.requestBody = {
      required: true,
      content: {
        "application/json": {
          schema: ref(requestSchema)
        }
      }
    };
  }

  addPath(`${integrationBase}${suffix}`, method, operation);
}

integrationOperation("get", "/maps/geocode", false, "Geocode a location using the mock catalogue", null, {
  operationId: "geocodeLocation",
  query: [{ name: "q", in: "query", required: true, schema: { type: "string", maxLength: 120 } }]
});

integrationOperation("post", "/storage/objects", false, "Create sandbox storage object metadata", "StorageObjectRequest", {
  operationId: "createStorageObject",
  responses: { "200": genericSuccess, "400": errorResponse, "401": errorResponse, "413": errorResponse }
});

integrationOperation("get", "/storage/objects/{id}", true, "Get storage object metadata", null, {
  operationId: "getStorageObject"
});

integrationOperation("post", "/esignature/envelopes", false, "Create non-binding sandbox signature envelope", "EnvelopeRequest", {
  operationId: "createSignatureEnvelope",
  responses: { "200": genericSuccess, "400": errorResponse, "401": errorResponse }
});

integrationOperation("get", "/esignature/envelopes/{id}", true, "Get signature envelope", null, {
  operationId: "getSignatureEnvelope"
});

integrationOperation("post", "/esignature/envelopes/{id}/simulate-sign", true, "Simulate signature completion", null, {
  operationId: "simulateSignature"
});

integrationOperation("post", "/payments/intents", false, "Create sandbox payment intent", "PaymentIntentRequest", {
  operationId: "createPaymentIntent",
  headers: [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8, maxLength: 120, pattern: "^[A-Za-z0-9._:-]+$" } }],
  responses: { "201": genericSuccess, "200": genericSuccess, "400": errorResponse, "401": errorResponse, "403": errorResponse, "409": errorResponse }
});

integrationOperation("get", "/payments/intents/{id}", true, "Get sandbox payment intent", null, {
  operationId: "getPaymentIntent"
});

integrationOperation("post", "/payments/intents/{id}/simulate-success", true, "Simulate payment success", null, {
  operationId: "simulatePaymentSuccess",
  responses: { "200": genericSuccess, "401": errorResponse, "404": errorResponse, "409": errorResponse }
});

integrationOperation("post", "/notifications", false, "Queue a simulated notification", "NotificationRequest", {
  operationId: "createNotification",
  responses: { "202": genericSuccess, "400": errorResponse, "401": errorResponse }
});

integrationOperation("get", "/notifications", false, "List organization notifications", null, {
  operationId: "listNotifications"
});

const schemas = {
  SuccessResponse: {
    type: "object",
    properties: {
      success: { type: "boolean" },
      data: {},
      message: { type: "string" },
      requestId: { type: "string" }
    }
  },
  PaginatedResponse: {
    type: "object",
    required: ["success", "data", "pagination"],
    properties: {
      success: { type: "boolean", const: true },
      data: { type: "array", items: { type: "object", additionalProperties: true } },
      pagination: {
        type: "object",
        properties: {
          page: { type: "integer" },
          limit: { type: "integer" },
          total: { type: "integer" },
          totalPages: { type: "integer" }
        }
      },
      requestId: { type: "string" }
    }
  },
  ErrorResponse: {
    type: "object",
    properties: {
      success: { type: "boolean" },
      error: {
        type: "object",
        properties: {
          code: { type: "string" },
          message: { type: "string" },
          details: { type: "array", items: { type: "object" } }
        }
      },
      requestId: { type: "string" }
    }
  },
  BootstrapRequest: {
    type: "object",
    required: ["email", "fullName", "organizationName", "password"],
    properties: {
      email: { type: "string", format: "email" },
      fullName: { type: "string" },
      organizationName: { type: "string" },
      password: { type: "string", minLength: 12 }
    }
  },
  LoginRequest: {
    type: "object",
    required: ["email", "password"],
    properties: {
      email: { type: "string", format: "email" },
      password: { type: "string" }
    }
  },
  RefreshRequest: {
    type: "object",
    required: ["refreshToken"],
    properties: {
      refreshToken: { type: "string" }
    }
  },
  StorageObjectRequest: {
    type: "object",
    required: ["filename", "mimeType", "contentBase64"],
    properties: {
      filename: { type: "string", maxLength: 180 },
      mimeType: { type: "string", enum: ["application/pdf", "image/jpeg", "image/png", "text/plain"] },
      contentBase64: { type: "string", contentEncoding: "base64", maxLength: 1400000 }
    }
  },
  EnvelopeRequest: {
    type: "object",
    required: ["leaseId", "signerEmail"],
    properties: {
      leaseId: { type: "string", maxLength: 100 },
      signerEmail: { type: "string", format: "email" }
    }
  },
  PaymentIntentRequest: {
    type: "object",
    required: ["amountPaise", "reference"],
    properties: {
      amountPaise: { type: "integer", minimum: 1, maximum: 100000000000 },
      currency: { type: "string", enum: ["INR"], default: "INR" },
      reference: { type: "string", minLength: 1, maxLength: 120 }
    }
  },
  NotificationRequest: {
    type: "object",
    required: ["channel", "recipient", "message"],
    properties: {
      channel: { type: "string", enum: ["email", "sms", "push"] },
      recipient: { type: "string", maxLength: 180 },
      message: { type: "string", minLength: 1, maxLength: 2000 }
    }
  }
};

for (const [name, config] of Object.entries(resources)) {
  schemas[`${name}Input`] = {
    type: "object",
    required: config.required,
    properties: config.properties
  };

  schemas[`${name}Patch`] = {
    type: "object",
    minProperties: 1,
    properties: config.properties
  };
}

const openapi = {
  openapi: "3.1.0",
  info: {
    title: "PropertySphere API",
    version: "1.0.0",
    description: [
      "Property listings, rental lifecycle and facility management API.",
      "",
      "This contract documents the current Express implementation.",
      "Resource CRUD currently uses in-memory collections and resets on process restart.",
      "Authentication uses PostgreSQL-backed users and refresh-token records.",
      "Integration adapters are local mock/sandbox implementations.",
      "Payment endpoints do not charge real money. E-signature simulation has no legal effect.",
      "No dedicated HTTP rental-lifecycle workflow endpoints are currently mounted."
    ].join("\n")
  },
  servers: [{ url: "/", description: "Current backend host" }],
  tags: [
    { name: "System" },
    { name: "Authentication" },
    { name: "Properties" },
    { name: "Units" },
    { name: "Listings" },
    { name: "Inquiries" },
    { name: "Visits" },
    { name: "Applications" },
    { name: "Leases" },
    { name: "Rent Schedules" },
    { name: "Payments" },
    { name: "Maintenance" },
    { name: "Integrations" }
  ],
  paths,
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Access token returned by login or refresh."
      }
    },
    parameters: {
      ResourceId: {
        name: "id",
        in: "path",
        required: true,
        schema: { type: "string" }
      }
    },
    schemas
  }
};

fs.mkdirSync(docs, { recursive: true });
fs.writeFileSync(output, JSON.stringify(openapi, null, 2) + "\n", "utf8");

const collectionItems = [];

function requestItem(name, method, url, body, auth = true, headers = []) {
  const request = {
    method,
    header: headers,
    url: {
      raw: url,
      host: ["{{baseUrl}}"],
      path: url.replace("{{baseUrl}}/", "").split("/")
    }
  };

  if (auth) request.auth = {
    type: "bearer",
    bearer: [{ key: "token", value: "{{accessToken}}", type: "string" }]
  };

  if (body !== undefined) {
    request.header.push({ key: "Content-Type", value: "application/json" });
    request.body = {
      mode: "raw",
      raw: JSON.stringify(body, null, 2),
      options: { raw: { language: "json" } }
    };
  }

  collectionItems.push({ name, request });
}

requestItem("Health", "GET", "{{baseUrl}}/health", undefined, false);
requestItem("Readiness", "GET", "{{baseUrl}}/ready", undefined, false);
requestItem("API Index", "GET", "{{baseUrl}}/api/v1", undefined, false);

requestItem("Bootstrap Organization", "POST", "{{baseUrl}}/api/v1/auth/bootstrap", {
  email: "admin@example.test",
  fullName: "Synthetic Administrator",
  organizationName: "Example Property Organization",
  password: "ChangeThisPassword123!"
}, false, [{ key: "X-Bootstrap-Secret", value: "{{bootstrapSecret}}" }]);

requestItem("Login", "POST", "{{baseUrl}}/api/v1/auth/login", {
  email: "{{email}}",
  password: "{{password}}"
}, false);

requestItem("Refresh Token", "POST", "{{baseUrl}}/api/v1/auth/refresh", {
  refreshToken: "{{refreshToken}}"
}, false);

requestItem("Logout", "POST", "{{baseUrl}}/api/v1/auth/logout", {
  refreshToken: "{{refreshToken}}"
}, false);

requestItem("Current User", "GET", "{{baseUrl}}/api/v1/auth/me");

for (const resource of Object.keys(resources)) {
  requestItem(`List ${resource}`, "GET", `{{baseUrl}}/api/v1/${resource}`);

  requestItem(`Create ${resource}`, "POST", `{{baseUrl}}/api/v1/${resource}`, {
    ...Object.fromEntries(
      resources[resource].required.map(key => {
        const property = resources[resource].properties[key];
        if (property.enum) return [key, property.enum[0]];
        if (property.type === "number") return [key, 1];
        if (property.format === "email") return [key, "tenant@example.test"];
        if (key.toLowerCase().includes("date") || key === "scheduledAt") return [key, "2027-01-01T10:00:00Z"];
        if (key === "description" || key === "message") return [key, "Synthetic example"];
        if (key === "address") return [key, "Synthetic Address"];
        if (key === "title") return [key, "Synthetic Property"];
        if (key === "tenantName" || key === "applicantName" || key === "visitorName" || key === "name") return [key, "Synthetic Person"];
        if (key === "phone") return [key, "+910000000000"];
        return [key, "SYNTHETIC-001"];
      })
    )
  });

  requestItem(`Get ${resource} by ID`, "GET", `{{baseUrl}}/api/v1/${resource}/{{resourceId}}`);
  requestItem(`Update ${resource}`, "PATCH", `{{baseUrl}}/api/v1/${resource}/{{resourceId}}`, { status: "Draft" });
  requestItem(`Delete ${resource}`, "DELETE", `{{baseUrl}}/api/v1/${resource}/{{resourceId}}`);
}

requestItem("Geocode", "GET", "{{baseUrl}}/api/v1/integrations/maps/geocode?q=Indore");

requestItem("Create Storage Object", "POST", "{{baseUrl}}/api/v1/integrations/storage/objects", {
  filename: "sample.txt",
  mimeType: "text/plain",
  contentBase64: "SGVsbG8="
});

requestItem("Get Storage Object", "GET", "{{baseUrl}}/api/v1/integrations/storage/objects/{{objectId}}");

requestItem("Create E-signature Envelope", "POST", "{{baseUrl}}/api/v1/integrations/esignature/envelopes", {
  leaseId: "LEASE-SYNTHETIC-001",
  signerEmail: "tenant@example.test"
});

requestItem("Get E-signature Envelope", "GET", "{{baseUrl}}/api/v1/integrations/esignature/envelopes/{{envelopeId}}");

requestItem("Simulate Signature", "POST", "{{baseUrl}}/api/v1/integrations/esignature/envelopes/{{envelopeId}}/simulate-sign");

requestItem("Create Payment Intent", "POST", "{{baseUrl}}/api/v1/integrations/payments/intents", {
  amountPaise: 100000,
  currency: "INR",
  reference: "SYNTHETIC-RENT-001"
}, true, [{ key: "Idempotency-Key", value: "synthetic-payment-001" }]);

requestItem("Get Payment Intent", "GET", "{{baseUrl}}/api/v1/integrations/payments/intents/{{paymentId}}");

requestItem("Simulate Payment Success", "POST", "{{baseUrl}}/api/v1/integrations/payments/intents/{{paymentId}}/simulate-success");

requestItem("Queue Notification", "POST", "{{baseUrl}}/api/v1/integrations/notifications", {
  channel: "email",
  recipient: "tenant@example.test",
  message: "Synthetic notification test."
});

requestItem("List Notifications", "GET", "{{baseUrl}}/api/v1/integrations/notifications");

const collection = {
  info: {
    name: "PropertySphere API",
    description: "Generated from the current PropertySphere Express API contract. Uses synthetic test data and sandbox integrations.",
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
  },
  variable: [
    { key: "baseUrl", value: "http://127.0.0.1:14013" },
    { key: "accessToken", value: "" },
    { key: "refreshToken", value: "" },
    { key: "email", value: "admin@example.test" },
    { key: "password", value: "" },
    { key: "bootstrapSecret", value: "" },
    { key: "resourceId", value: "" },
    { key: "objectId", value: "" },
    { key: "envelopeId", value: "" },
    { key: "paymentId", value: "" }
  ],
  item: collectionItems
};

fs.writeFileSync(postmanOutput, JSON.stringify(collection, null, 2) + "\n", "utf8");

console.log(`OpenAPI generated: ${output}`);
console.log(`Postman generated: ${postmanOutput}`);
console.log(`OpenAPI paths: ${Object.keys(paths).length}`);
console.log(`OpenAPI operations: ${Object.values(paths).reduce((sum, item) => sum + Object.keys(item).length, 0)}`);
console.log(`Postman requests: ${collectionItems.length}`);