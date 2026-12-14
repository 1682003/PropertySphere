from fastapi.testclient import TestClient
from app.main import app
from app.geospatial import haversine_distance_km

client = TestClient(app)


def test_health():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "healthy"


def test_readiness():
    response = client.get("/ready")
    assert response.status_code == 200
    assert response.json()["dataset_records"] == 6


def test_search_near_indore():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 22.7533,
            "longitude": 75.8937,
            "radius_km": 20,
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["count"] >= 1
    assert data["results"][0]["id"] == "PS-GEO-001"


def test_search_city_filter():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 22.7533,
            "longitude": 75.8937,
            "radius_km": 500,
            "city": "Indore",
        },
    )
    assert response.status_code == 200
    assert all(x["city"] == "Indore" for x in response.json()["results"])


def test_search_rent_filter():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 22.7533,
            "longitude": 75.8937,
            "radius_km": 500,
            "min_rent": 15000,
            "max_rent": 25000,
        },
    )
    assert response.status_code == 200
    assert all(
        15000 <= x["monthly_rent"] <= 25000
        for x in response.json()["results"]
    )


def test_search_excludes_rented_properties_by_default():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 23.2380,
            "longitude": 77.4010,
            "radius_km": 20,
        },
    )
    assert response.status_code == 200
    assert all(
        x["status"] == "Available"
        for x in response.json()["results"]
    )


def test_search_can_include_rented_properties():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 23.2380,
            "longitude": 77.4010,
            "radius_km": 20,
            "available_only": False,
        },
    )
    assert response.status_code == 200
    assert any(
        x["status"] == "Rented"
        for x in response.json()["results"]
    )


def test_area_analytics():
    response = client.post(
        "/api/v1/search/area-analytics",
        json={"city": "Indore"},
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["property_count"] == 3
    assert data["available_count"] == 3


def test_invalid_rent_range():
    response = client.post(
        "/api/v1/search/properties",
        json={
            "latitude": 22.7533,
            "longitude": 75.8937,
            "radius_km": 20,
            "min_rent": 30000,
            "max_rent": 10000,
        },
    )
    assert response.status_code == 422


def test_haversine_same_point_is_zero():
    assert haversine_distance_km(22.7533, 75.8937, 22.7533, 75.8937) == 0


def test_property_detail():
    response = client.get("/api/v1/search/properties/PS-GEO-001")
    assert response.status_code == 200
    assert response.json()["data"]["city"] == "Indore"


def test_unknown_property():
    response = client.get("/api/v1/search/properties/UNKNOWN")
    assert response.status_code == 404