# Assessment 08 — Property Integrations

## Implemented scope

PropertySphere includes five isolated sandbox integration adapters:

1. Location lookup / geocoding.
2. Object metadata storage and SHA-256 content hashing.
3. Electronic-signature envelope simulation.
4. Payment-intent simulation with idempotency.
5. Local notification queue simulation.

## API routes

All routes are mounted under `/api/v1/integrations` and require a bearer access token.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/maps/geocode?q=Indore` | Synthetic location lookup |
| POST | `/storage/objects` | Store object metadata and content hash |
| GET | `/storage/objects/:id` | Read organization-scoped metadata |
| POST | `/esignature/envelopes` | Create signature envelope |
| GET | `/esignature/envelopes/:id` | Read signature envelope |
| POST | `/esignature/envelopes/:id/simulate-sign` | Simulate signature completion |
| POST | `/payments/intents` | Create idempotent payment intent |
| GET | `/payments/intents/:id` | Read payment intent |
| POST | `/payments/intents/:id/simulate-success` | Simulate payment completion |
| POST | `/notifications` | Queue local notification |
| GET | `/notifications` | List organization notifications |

## Security and validation

- Integration endpoints require a valid signed access token.
- Resource records are scoped to the authenticated organization.
- Payment creation is restricted to property owners, active tenants and administrators.
- Payment requests require an Idempotency-Key.
- Reusing an idempotency key with different payment details returns HTTP 409.
- Storage validates filename, MIME type, base64 content and decoded size.
- Raw file content is not included in API responses.
- Request IDs are returned where provided by the existing request middleware.

## Sandbox disclosures

These are local simulations, not real external provider integrations.

- Maps uses a fixed synthetic location catalogue.
- Storage retains metadata and SHA-256 hashes in process memory. It does not provide durable object storage.
- E-signature completion is not a legally binding electronic signature.
- Payment simulation never charges real money.
- Notification simulation does not send email or SMS.

No external provider credentials are used.

## Reliability limitations

Integration state is stored in in-memory Maps. Data is lost when the backend process restarts. Idempotency records are process-local and are not safe across multiple backend instances.

Production deployment would require durable object storage, a real payment provider and verified webhooks, an appropriate e-signature provider, persistent idempotency records, a durable notification queue, retries and dead-letter handling.

## Verification

Automated tests are in `tests/integrations.test.js`.

The verification record is `docs/ASSESSMENT-08-VERIFICATION.txt`.