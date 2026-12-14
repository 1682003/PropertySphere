# PropertySphere Git Branching Strategy

## Branch Types

- master: stable integration branch.
- assessment/<number>-<description>: assessment implementation.
- feature/<description>: new functionality.
- fix/<description>: defect correction.
- hotfix/<description>: urgent correction.

## Development Rules

1. Do not implement features directly on master.
2. Use focused branches.
3. Write descriptive commits.
4. Open Pull Requests before merging.
5. Run relevant tests before requesting review.
6. Resolve blocking review comments.
7. Do not force-push shared branches.
8. Never commit credentials or environment files.
9. Use versioned database migrations.
10. Associate releases with Git tags.

## Commit Convention

Use type(scope): description.

Examples:

- feat(properties): add listing search
- fix(leases): prevent overlapping leases
- test(auth): verify tenant isolation
- docs(api): update endpoint documentation
- chore(ci): improve security checks

## Pull Request Requirements

Every PR must explain:

- What changed.
- Why the change is needed.
- Assessment or requirement addressed.
- Actual tests executed and results.
- Database migration impact.
- Security and authorization impact.
- Known limitations.

## Merge Policy

Prefer squash merges for focused assessment work.

Do not merge when required checks fail or blocking review comments remain.

Remote branch protection must be configured and verified separately
in GitHub. This document alone does not enable branch protection.