# Assessment 11 - PropertySphere CI/CD Pipeline

## Objective

Implement an automated CI pipeline using GitHub Actions to validate
frontend, backend, Python services, dependencies and Docker images.

## Workflow

File: `.github/workflows/ci.yml`

The workflow is triggered by:

- Pushes to `main`.
- Pushes to `assessment/**` branches.
- Pull requests targeting `main` or `assessment/**`.
- Manual workflow dispatch.

## Automated jobs

### 1. Frontend

- Node.js 22.
- Reproducible dependency installation using npm ci.
- ESLint.
- Vitest unit tests.
- Next.js production build using webpack.
- Build metadata artifact upload.

### 2. Backend

- Node.js 22.
- Reproducible dependency installation.
- Node.js native test runner.
- Isolated CI-only authentication environment variables.

### 3. Python services

Separate matrix executions for:

- analytics-service
- search-service

Both use Python 3.12, requirements.txt and pytest.

### 4. Dependency security

- npm audit for production frontend dependencies.
- npm audit for production backend dependencies.
- pip-audit for analytics dependencies.
- pip-audit for search dependencies.

High and critical dependency findings fail the security job.

### 5. Docker builds

Independent image builds for:

- frontend
- backend
- analytics
- search

Images are built for validation and are not published to a registry.

### 6. CI summary

The final summary job depends on all required validation jobs.
It succeeds only when all dependencies succeed.

## Security controls

- Workflow uses read-only repository contents permission.
- No production credentials are stored in workflow files.
- CI authentication values are disposable test-only values.
- No deployment credentials are required for pull-request validation.
- Docker images are built but not published.
- Dependency audit failures are not silently ignored.

## Deployment boundary

This assessment implements continuous integration and Docker build
validation. It does not claim that production deployment, cloud
hosting, rollback automation or release approvals have been configured.

The Compose deployment currently depends on a separately managed
external Docker network and local backend environment configuration.
Therefore this CI workflow validates individual Docker images rather
than starting the local Compose environment.

## Verification status

Implementation is committed separately from execution evidence.

The GitHub Actions run must be inspected after pushing this branch.
Actual job results, failures, fixes and run identifiers must be
recorded in `ASSESSMENT-11-VERIFICATION.md`.

No successful CI result is claimed until GitHub Actions confirms it.