# PropertySphere Assessment 06 — Geospatial Property Search

## Implemented
- FastAPI geospatial search service.
- Haversine great-circle distance approximation.
- Radius-based property discovery.
- City, property type, rent and bedroom filters.
- Available-property filtering.
- Distance-sorted search results.
- Area-level rental and availability indicators.
- Property detail lookup.
- Health and readiness endpoints.
- Pydantic request validation.
- Automated API and distance tests.
- Swagger/OpenAPI documentation.

## Demonstration data
The service currently uses six synthetic property records across Indore,
Bhopal and Pune. These records are not live listings or market data.

## Geospatial method
The Haversine formula estimates great-circle distance between two latitude/
longitude points. The implementation uses an approximate Earth radius of
6371.0088 km.

## Important limitations
This assessment does not claim PostGIS integration, spatial database
indexing, live geocoding, map-provider integration or production search
persistence. The dataset is held in memory and resets when the process
restarts. A production implementation should query PostgreSQL/PostGIS,
apply tenant authorization and use indexed geography columns.

## Run
Use the service virtual environment:
- python -m pytest -q
- python -m uvicorn app.main:app --host 127.0.0.1 --port 18016

Swagger UI: http://127.0.0.1:18016/docs
Health: http://127.0.0.1:18016/health