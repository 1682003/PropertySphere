# PropertySphere Release Checklist

## Before Release

- [ ] Intended release branch identified.
- [ ] Pull Requests reviewed.
- [ ] Automated tests pass.
- [ ] Frontend production build passes.
- [ ] Backend tests pass.
- [ ] Python analytics tests pass.
- [ ] Python search tests pass.
- [ ] Docker images build successfully.
- [ ] Services report healthy.
- [ ] Database migrations reviewed.
- [ ] No secrets included.
- [ ] API documentation updated.
- [ ] Known limitations documented.

## Deployment

- [ ] Correct environment selected.
- [ ] Environment variables verified securely.
- [ ] Database backup completed.
- [ ] Migration plan reviewed.
- [ ] Health checks verified.
- [ ] Smoke tests completed.
- [ ] Logs reviewed.

## Release Identification

Use semantic versioning:

- MAJOR: incompatible changes.
- MINOR: backward-compatible functionality.
- PATCH: backward-compatible fixes.

Example: v1.0.0

## After Release

- [ ] Release notes published.
- [ ] Deployment evidence stored.
- [ ] Health monitoring reviewed.
- [ ] Backup status verified.
- [ ] Rollback procedure available.