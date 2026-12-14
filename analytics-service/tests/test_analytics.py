from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_and_readiness():
    assert client.get("/health").status_code == 200
    assert client.get("/ready").json()["status"] == "ready"


def test_occupancy_calculation():
    response = client.post(
        "/api/v1/analytics/occupancy",
        json={
            "total_units": 100,
            "occupied_units": 80,
        },
    )

    assert response.status_code == 200
    data = response.json()["data"]

    assert data["occupancy_rate_percent"] == 80
    assert data["vacancy_rate_percent"] == 20
    assert data["vacant_units"] == 20


def test_occupancy_rejects_invalid_counts():
    response = client.post(
        "/api/v1/analytics/occupancy",
        json={
            "total_units": 10,
            "occupied_units": 15,
        },
    )

    assert response.status_code == 422


def test_rental_yield_calculation():
    response = client.post(
        "/api/v1/analytics/rental-yield",
        json={
            "property_value": 10000000,
            "monthly_rent": 50000,
            "annual_expenses": 120000,
        },
    )

    assert response.status_code == 200
    data = response.json()["data"]

    assert data["annual_rent"] == 600000
    assert data["net_operating_income"] == 480000
    assert data["gross_rental_yield_percent"] == 6
    assert data["net_rental_yield_percent"] == 4.8


def test_arrears_and_aging():
    as_of = date(2026, 12, 13)

    response = client.post(
        "/api/v1/analytics/arrears",
        json={
            "as_of_date": str(as_of),
            "items": [
                {
                    "tenant_reference": "TENANT-001",
                    "amount_due": 10000,
                    "amount_paid": 4000,
                    "due_date": str(as_of - timedelta(days=15)),
                },
                {
                    "tenant_reference": "TENANT-002",
                    "amount_due": 20000,
                    "amount_paid": 0,
                    "due_date": str(as_of - timedelta(days=45)),
                },
                {
                    "tenant_reference": "TENANT-003",
                    "amount_due": 5000,
                    "amount_paid": 0,
                    "due_date": str(as_of + timedelta(days=5)),
                },
            ],
        },
    )

    assert response.status_code == 200
    data = response.json()["data"]

    assert data["total_due"] == 35000
    assert data["total_paid"] == 4000
    assert data["outstanding_balance"] == 31000
    assert data["overdue_balance"] == 26000
    assert data["aging"]["1_to_30_days"] == 6000
    assert data["aging"]["31_to_60_days"] == 20000
    assert data["aging"]["not_due"] == 5000


def test_maintenance_cost_by_category():
    response = client.post(
        "/api/v1/analytics/maintenance-cost",
        json={
            "items": [
                {
                    "category": "Plumbing",
                    "cost": 5000,
                    "status": "completed",
                },
                {
                    "category": "Electrical",
                    "cost": 3000,
                    "status": "open",
                },
                {
                    "category": "Plumbing",
                    "cost": 2000,
                    "status": "completed",
                },
            ],
        },
    )

    assert response.status_code == 200
    data = response.json()["data"]

    assert data["total_cost"] == 10000
    assert data["completed_cost"] == 7000
    assert data["completed_count"] == 2
    assert data["cost_by_category"]["Plumbing"] == 7000


def test_valuation_indicators():
    response = client.post(
        "/api/v1/analytics/valuation-indicators",
        json={
            "property_value": 10000000,
            "monthly_rent": 50000,
            "annual_operating_expenses": 100000,
            "annual_other_income": 20000,
        },
    )

    assert response.status_code == 200
    data = response.json()["data"]

    assert data["annual_rental_income"] == 600000
    assert data["net_operating_income"] == 520000
    assert data["gross_rental_yield_percent"] == 6
    assert data["capitalization_rate_percent"] == 5.2
    assert len(data["limitations"]) >= 3


def test_valuation_rejects_zero_property_value():
    response = client.post(
        "/api/v1/analytics/valuation-indicators",
        json={
            "property_value": 0,
            "monthly_rent": 50000,
        },
    )

    assert response.status_code == 422


def test_empty_maintenance_list():
    response = client.post(
        "/api/v1/analytics/maintenance-cost",
        json={"items": []},
    )

    assert response.status_code == 200
    assert response.json()["data"]["total_cost"] == 0