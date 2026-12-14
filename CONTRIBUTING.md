# Contributing to PropertySphere

PropertySphere is an educational property listings, rental lifecycle
and facility management platform.

## Core Principles

- Preserve organization and tenant isolation.
- Enforce resource-level authorization.
- Prevent overlapping active leases.
- Make payment operations idempotent.
- Validate inputs on the server.
- Record important state transitions.
- Use synthetic data and sandbox integrations.

## Contribution Workflow

1. Identify the requirement or issue.
2. Create a focused branch.
3. Implement the change.
4. Add or update tests.
5. Update documentation.
6. Open a Pull Request.
7. Address review feedback.
8. Merge after required checks pass.

## Security

Never commit:

- .env files containing credentials.
- JWT secrets.
- Database passwords.
- API keys.
- Private keys.
- Real tenant documents or personal information.

Use synthetic data for development and assessment evidence.