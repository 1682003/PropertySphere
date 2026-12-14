from fastapi import FastAPI, HTTPException
from app.geospatial import (
    GeoSearchRequest,
    AreaAnalyticsRequest,
    PROPERTY_DATA,
    haversine_distance_km,
    search_properties,
    area_analytics,
)

app = FastAPI(
    title="PropertySphere Geospatial Search API",
    description=(
        "Location-aware property discovery, distance filtering, "
        "rental filters and area analytics. Uses a documented "
        "Haversine approximation and synthetic demonstration data."
    ),
    version="1.0.0",
)


@app.get("/")
def root():
    return {
        "service": "PropertySphere Geospatial Search",
        "version": "1.0.0",
        "status": "operational",
    }


@app.get("/health")
def health():
    return {"status": "healthy"}


@app.get("/ready")
def ready():
    return {
        "status": "ready",
        "dataset_records": len(PROPERTY_DATA),
    }


@app.get("/api/v1/search/method")
def search_method():
    return {
        "distance_algorithm": "Haversine",
        "earth_radius_km": 6371.0088,
        "storage": "Synthetic in-memory demonstration dataset",
        "production_note": (
            "PostGIS spatial indexing and persistent database integration "
            "are not implemented in this assessment."
        ),
    }


@app.post("/api/v1/search/properties")
def property_search(request: GeoSearchRequest):
    if (
        request.min_rent is not None
        and request.max_rent is not None
        and request.min_rent > request.max_rent
    ):
        raise HTTPException(
            status_code=422,
            detail="min_rent cannot exceed max_rent",
        )

    results = search_properties(request)

    return {
        "success": True,
        "count": len(results),
        "search_origin": {
            "latitude": request.latitude,
            "longitude": request.longitude,
        },
        "radius_km": request.radius_km,
        "results": results,
    }


@app.post("/api/v1/search/area-analytics")
def search_area_analytics(request: AreaAnalyticsRequest):
    if (request.latitude is None) != (request.longitude is None):
        raise HTTPException(
            status_code=422,
            detail="latitude and longitude must be provided together",
        )

    if (
        request.latitude is not None
        and request.radius_km is None
    ):
        raise HTTPException(
            status_code=422,
            detail="radius_km is required when coordinates are supplied",
        )

    return {
        "success": True,
        "data": area_analytics(request),
    }


@app.get("/api/v1/search/properties/{property_id}")
def get_property(property_id: str):
    for item in PROPERTY_DATA:
        if item["id"] == property_id:
            return {"success": True, "data": item}

    raise HTTPException(status_code=404, detail="Property not found")