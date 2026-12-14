from fastapi import FastAPI, HTTPException
from pydantic import ValidationError

from app.analytics import (
    OccupancyRequest,
    RentalYieldRequest,
    ArrearsRequest,
    MaintenanceRequest,
    ValuationRequest,
    calculate_occupancy,
    calculate_rental_yield,
    calculate_arrears,
    calculate_maintenance_cost,
    calculate_valuation_indicators,
)

app = FastAPI(
    title="PropertySphere Analytics API",
    description="Property occupancy, rental performance, arrears and maintenance analytics.",
    version="1.0.0",
)


@app.get("/")
def root():
    return {
        "success": True,
        "service": "PropertySphere Analytics",
        "version": "1.0.0",
    }


@app.get("/health")
def health():
    return {
        "success": True,
        "status": "healthy",
        "service": "propertysphere-analytics",
    }


@app.get("/ready")
def readiness():
    return {
        "success": True,
        "status": "ready",
        "mode": "calculation-service",
        "persistence": "request-scoped",
    }


@app.post("/api/v1/analytics/occupancy")
def occupancy(request: OccupancyRequest):
    return {
        "success": True,
        "data": calculate_occupancy(request),
    }


@app.post("/api/v1/analytics/rental-yield")
def rental_yield(request: RentalYieldRequest):
    return {
        "success": True,
        "data": calculate_rental_yield(request),
    }


@app.post("/api/v1/analytics/arrears")
def arrears(request: ArrearsRequest):
    return {
        "success": True,
        "data": calculate_arrears(request),
    }


@app.post("/api/v1/analytics/maintenance-cost")
def maintenance_cost(request: MaintenanceRequest):
    return {
        "success": True,
        "data": calculate_maintenance_cost(request),
    }


@app.post("/api/v1/analytics/valuation-indicators")
def valuation(request: ValuationRequest):
    return {
        "success": True,
        "data": calculate_valuation_indicators(request),
    }