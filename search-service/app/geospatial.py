from math import asin, cos, radians, sin, sqrt
from typing import Optional

from pydantic import BaseModel, Field


PROPERTY_DATA = [
    {
        "id": "PS-GEO-001",
        "title": "Vijay Nagar Premium Apartment",
        "city": "Indore",
        "locality": "Vijay Nagar",
        "latitude": 22.7533,
        "longitude": 75.8937,
        "property_type": "Apartment",
        "monthly_rent": 22000,
        "bedrooms": 2,
        "status": "Available",
    },
    {
        "id": "PS-GEO-002",
        "title": "Palasia Family Apartment",
        "city": "Indore",
        "locality": "New Palasia",
        "latitude": 22.7244,
        "longitude": 75.8839,
        "property_type": "Apartment",
        "monthly_rent": 28000,
        "bedrooms": 3,
        "status": "Available",
    },
    {
        "id": "PS-GEO-003",
        "title": "Rau Independent House",
        "city": "Indore",
        "locality": "Rau",
        "latitude": 22.6270,
        "longitude": 75.8060,
        "property_type": "Independent House",
        "monthly_rent": 16000,
        "bedrooms": 2,
        "status": "Available",
    },
    {
        "id": "PS-GEO-004",
        "title": "Bhopal Lake View Home",
        "city": "Bhopal",
        "locality": "Shamla Hills",
        "latitude": 23.2380,
        "longitude": 77.4010,
        "property_type": "Villa",
        "monthly_rent": 35000,
        "bedrooms": 4,
        "status": "Available",
    },
    {
        "id": "PS-GEO-005",
        "title": "Bhopal Central Studio",
        "city": "Bhopal",
        "locality": "MP Nagar",
        "latitude": 23.2330,
        "longitude": 77.4300,
        "property_type": "Studio",
        "monthly_rent": 10000,
        "bedrooms": 1,
        "status": "Rented",
    },
    {
        "id": "PS-GEO-006",
        "title": "Pune Baner Apartment",
        "city": "Pune",
        "locality": "Baner",
        "latitude": 18.5590,
        "longitude": 73.7868,
        "property_type": "Apartment",
        "monthly_rent": 32000,
        "bedrooms": 2,
        "status": "Available",
    },
]


class GeoSearchRequest(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_km: float = Field(default=10, gt=0, le=500)
    city: Optional[str] = None
    property_type: Optional[str] = None
    min_rent: Optional[float] = Field(default=None, ge=0)
    max_rent: Optional[float] = Field(default=None, ge=0)
    bedrooms: Optional[int] = Field(default=None, ge=0)
    available_only: bool = True
    limit: int = Field(default=50, ge=1, le=100)


class AreaAnalyticsRequest(BaseModel):
    city: Optional[str] = None
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    radius_km: Optional[float] = Field(default=None, gt=0, le=500)


def haversine_distance_km(lat1, lon1, lat2, lon2):
    """Approximate great-circle distance using the Haversine formula."""
    earth_radius_km = 6371.0088

    lat1_rad = radians(lat1)
    lat2_rad = radians(lat2)
    delta_lat = radians(lat2 - lat1)
    delta_lon = radians(lon2 - lon1)

    value = (
        sin(delta_lat / 2) ** 2
        + cos(lat1_rad) * cos(lat2_rad) * sin(delta_lon / 2) ** 2
    )

    return 2 * earth_radius_km * asin(sqrt(min(1, value)))


def search_properties(request: GeoSearchRequest):
    results = []

    for property_record in PROPERTY_DATA:
        if request.available_only and property_record["status"] != "Available":
            continue

        if request.city and property_record["city"].lower() != request.city.lower():
            continue

        if (
            request.property_type
            and property_record["property_type"].lower()
            != request.property_type.lower()
        ):
            continue

        rent = property_record["monthly_rent"]

        if request.min_rent is not None and rent < request.min_rent:
            continue

        if request.max_rent is not None and rent > request.max_rent:
            continue

        if (
            request.bedrooms is not None
            and property_record["bedrooms"] != request.bedrooms
        ):
            continue

        distance = haversine_distance_km(
            request.latitude,
            request.longitude,
            property_record["latitude"],
            property_record["longitude"],
        )

        if distance > request.radius_km:
            continue

        results.append({
            **property_record,
            "distance_km": round(distance, 3),
        })

    results.sort(key=lambda item: item["distance_km"])

    return results[:request.limit]


def area_analytics(request: AreaAnalyticsRequest):
    records = PROPERTY_DATA

    if request.city:
        records = [
            item for item in records
            if item["city"].lower() == request.city.lower()
        ]

    if request.latitude is not None and request.longitude is not None:
        if request.radius_km is None:
            raise ValueError("radius_km is required with coordinates")

        records = [
            item for item in records
            if haversine_distance_km(
                request.latitude,
                request.longitude,
                item["latitude"],
                item["longitude"],
            ) <= request.radius_km
        ]

    total = len(records)
    available = sum(item["status"] == "Available" for item in records)
    rents = [item["monthly_rent"] for item in records]

    return {
        "property_count": total,
        "available_count": available,
        "rented_count": total - available,
        "average_monthly_rent": round(sum(rents) / total, 2) if total else 0,
        "minimum_monthly_rent": min(rents) if rents else 0,
        "maximum_monthly_rent": max(rents) if rents else 0,
        "cities": sorted({item["city"] for item in records}),
        "method": "Synthetic dataset aggregation; not a live market estimate.",
    }