# PropertySphere - Assessment 14
## Deployment, Infrastructure Hardening and Recovery

### 1. Deployment architecture

PropertySphere uses the following application components:

- Next.js frontend
- Express REST backend
- FastAPI analytics service
- FastAPI geospatial search service
- Redis
- Worker container
- PostgreSQL 16 database

PostgreSQL currently runs in a separately managed Docker container named
`propertiesphere-postgres`. It is not a service in the main Compose file.

### 2. Existing local deployment

The existing application Compose stack exposes:

- Frontend: 127.0.0.1:13013
- Backend: 127.0.0.1:14013
- Redis: 127.0.0.1:16313
- PostgreSQL: 127.0.0.1:55437

Analytics and search are internal services.

### 3. Reverse proxy

`deploy/nginx/default.conf` provides an Nginx HTTP reverse proxy.

The optional `docker-compose.edge.yml` adds the reverse proxy on:

`127.0.0.1:18080`

The proxy routes:

- `/` to the frontend
- `/api/` to the Express backend
- `/health` to the backend health endpoint

The edge proxy is an additional Compose overlay. It does not replace
or rebuild the existing application services.

### 4. HTTPS readiness

`deploy/nginx/https.conf.template` is an HTTPS configuration template.

Before activating it:

1. Obtain a domain name.
2. Point DNS records to the deployment server.
3. Obtain a trusted TLS certificate.
4. Place fullchain.pem and privkey.pem in the protected certificate directory.
5. Replace YOUR_DOMAIN_HERE with the real domain.
6. Configure firewall rules and expose ports 80 and 443.
7. Validate the configuration and test certificate renewal.

HTTPS is not claimed as active until a real certificate and public endpoint
have been configured and tested.

### 5. PostgreSQL backups

The script:

`deploy/scripts/backup-postgres.ps1`

creates a PostgreSQL custom-format dump and copies it to `deploy/backups`.

Backups must be encrypted and copied to a separate protected storage
location for production disaster recovery.

A backup stored only on the same machine is not sufficient protection
against machine or disk failure.

### 6. Restore verification

The script:

`deploy/scripts/verify-postgres-restore.ps1`

restores a selected backup into a newly created temporary database.

It checks that restored public tables exist and then removes only the
temporary verification database.

The original `propertiesphere` database is not dropped or overwritten.

### 7. Monitoring

The script:

`deploy/monitoring/check-health.ps1`

checks the frontend, backend, reverse proxy and Compose service status.

It writes a JSON health report to:

`deploy/monitoring/latest-health-report.json`

This is local health monitoring, not a hosted alerting or metrics platform.

### 8. Security controls

- Existing application services remain bound to loopback host interfaces.
- The new edge proxy is also loopback-bound by default.
- No environment secrets are committed by these scripts.
- TLS private keys must never be committed to Git.
- PostgreSQL must not be exposed directly to the public internet.
- Production secrets must be provided through a protected secret manager
  or restricted deployment environment.
- Database backups contain sensitive data and require encryption and access control.

### 9. Current limitations

- No public cloud VM or managed hosting deployment has been verified.
- No public DNS or trusted HTTPS certificate has been activated.
- No external backup destination has been configured.
- No production alerting/metrics service has been connected.
- The current worker healthcheck does not prove successful queue processing.
- PostgreSQL remains separately managed rather than Compose-managed.
- This assessment's local verification does not certify production readiness.

### 10. Verification evidence

Actual command results must be recorded in:

`docs/assessment-14/ASSESSMENT-14-VERIFICATION.txt`

Do not mark a backup restore, HTTPS deployment, public availability,
or cloud deployment successful unless it has been executed and verified.