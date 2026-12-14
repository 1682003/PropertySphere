# PropertySphere Assessment 05
## Python Property Analytics Service

### Implemented capabilities

1. Occupancy rate and vacancy rate.
2. Gross rental yield and net rental yield.
3. Rent arrears and overdue aging.
4. Maintenance expenditure by category.
5. Property income and capitalization-rate indicators.

### Technology

- Python 3.12
- FastAPI
- Pydantic
- Pytest
- HTTPX

### API endpoints

- GET /health
- GET /ready
- POST /api/v1/analytics/occupancy
- POST /api/v1/analytics/rental-yield
- POST /api/v1/analytics/arrears
- POST /api/v1/analytics/maintenance-cost
- POST /api/v1/analytics/valuation-indicators

### Calculation definitions

Occupancy rate = occupied units / total units * 100.

Gross rental yield = annual rental income / property value * 100.

Net rental yield = (annual rental income - annual expenses) / property value * 100.

Outstanding rent = amount due - amount paid.

Capitalization rate = net operating income / property value * 100.

### Assumptions and limitations

- Analytics calculations use request-supplied data.
- This service does not yet query PostgreSQL.
- Financial outputs are indicative calculations, not financial advice.
- Valuation indicators are not certified appraisals.
- No external market data or comparable-property dataset is used.
- Currency is represented as numeric input; no currency conversion is performed.
- Synthetic data must be used for demonstrations.

### Run locally

Activate the virtual environment and run:

    python -m uvicorn app.main:app --host 127.0.0.1 --port 18015

API documentation:

    http://127.0.0.1:18015/docs

### Tests

    python -m pytest -q

Assessment evidence should record the actual test output and service health checks.