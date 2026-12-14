from datetime import date
from typing import Optional

from pydantic import BaseModel, Field, model_validator


class OccupancyRequest(BaseModel):
    total_units: int = Field(gt=0, le=1000000)
    occupied_units: int = Field(ge=0, le=1000000)
    vacant_units: Optional[int] = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_units(self):
        if self.occupied_units > self.total_units:
            raise ValueError("Occupied units cannot exceed total units.")

        expected_vacant = self.total_units - self.occupied_units

        if self.vacant_units is not None and self.vacant_units != expected_vacant:
            raise ValueError("Vacant units must equal total minus occupied.")

        return self


class RentalYieldRequest(BaseModel):
    property_value: float = Field(gt=0)
    monthly_rent: float = Field(ge=0)
    annual_expenses: float = Field(default=0, ge=0)


class ArrearsItem(BaseModel):
    tenant_reference: str = Field(min_length=1, max_length=100)
    amount_due: float = Field(gt=0)
    amount_paid: float = Field(default=0, ge=0)
    due_date: date

    @model_validator(mode="after")
    def validate_payment(self):
        if self.amount_paid > self.amount_due:
            raise ValueError("Amount paid cannot exceed amount due.")
        return self


class ArrearsRequest(BaseModel):
    items: list[ArrearsItem]
    as_of_date: date = Field(default_factory=date.today)


class MaintenanceItem(BaseModel):
    category: str = Field(min_length=1, max_length=100)
    cost: float = Field(ge=0)
    status: str = Field(default="completed")


class MaintenanceRequest(BaseModel):
    items: list[MaintenanceItem]


class ValuationRequest(BaseModel):
    property_value: float = Field(gt=0)
    monthly_rent: float = Field(ge=0)
    annual_operating_expenses: float = Field(default=0, ge=0)
    annual_other_income: float = Field(default=0, ge=0)


def calculate_occupancy(data: OccupancyRequest) -> dict:
    vacant = data.total_units - data.occupied_units
    occupancy_rate = (data.occupied_units / data.total_units) * 100

    return {
        "total_units": data.total_units,
        "occupied_units": data.occupied_units,
        "vacant_units": vacant,
        "occupancy_rate_percent": round(occupancy_rate, 2),
        "vacancy_rate_percent": round(100 - occupancy_rate, 2),
    }


def calculate_rental_yield(data: RentalYieldRequest) -> dict:
    annual_rent = data.monthly_rent * 12
    net_operating_income = annual_rent - data.annual_expenses

    gross_yield = (annual_rent / data.property_value) * 100
    net_yield = (net_operating_income / data.property_value) * 100

    return {
        "property_value": round(data.property_value, 2),
        "annual_rent": round(annual_rent, 2),
        "annual_expenses": round(data.annual_expenses, 2),
        "net_operating_income": round(net_operating_income, 2),
        "gross_rental_yield_percent": round(gross_yield, 2),
        "net_rental_yield_percent": round(net_yield, 2),
        "assumption": "Rent and expenses remain constant for 12 months.",
    }


def calculate_arrears(data: ArrearsRequest) -> dict:
    total_due = 0.0
    total_paid = 0.0
    outstanding = 0.0
    overdue = 0.0
    aging = {
        "not_due": 0.0,
        "1_to_30_days": 0.0,
        "31_to_60_days": 0.0,
        "61_to_90_days": 0.0,
        "over_90_days": 0.0,
    }

    for item in data.items:
        balance = item.amount_due - item.amount_paid

        total_due += item.amount_due
        total_paid += item.amount_paid
        outstanding += balance

        if balance <= 0:
            continue

        days_overdue = (data.as_of_date - item.due_date).days

        if days_overdue <= 0:
            aging["not_due"] += balance
        else:
            overdue += balance

            if days_overdue <= 30:
                aging["1_to_30_days"] += balance
            elif days_overdue <= 60:
                aging["31_to_60_days"] += balance
            elif days_overdue <= 90:
                aging["61_to_90_days"] += balance
            else:
                aging["over_90_days"] += balance

    return {
        "total_due": round(total_due, 2),
        "total_paid": round(total_paid, 2),
        "outstanding_balance": round(outstanding, 2),
        "overdue_balance": round(overdue, 2),
        "collection_rate_percent": round(
            (total_paid / total_due) * 100 if total_due else 0,
            2,
        ),
        "aging": {
            key: round(value, 2)
            for key, value in aging.items()
        },
        "account_count": len(data.items),
        "assumption": "Balances are calculated as amount due minus amount paid.",
    }


def calculate_maintenance_cost(data: MaintenanceRequest) -> dict:
    total_cost = sum(item.cost for item in data.items)
    completed = [
        item for item in data.items
        if item.status.lower() == "completed"
    ]

    completed_cost = sum(item.cost for item in completed)

    category_totals = {}

    for item in data.items:
        category_totals[item.category] = (
            category_totals.get(item.category, 0) + item.cost
        )

    return {
        "request_count": len(data.items),
        "completed_count": len(completed),
        "total_cost": round(total_cost, 2),
        "completed_cost": round(completed_cost, 2),
        "average_cost": round(
            total_cost / len(data.items) if data.items else 0,
            2,
        ),
        "cost_by_category": {
            key: round(value, 2)
            for key, value in category_totals.items()
        },
        "assumption": "Costs are supplied synthetic figures, not verified invoices.",
    }


def calculate_valuation_indicators(data: ValuationRequest) -> dict:
    annual_rent = data.monthly_rent * 12

    gross_income = annual_rent + data.annual_other_income

    net_operating_income = (
        gross_income - data.annual_operating_expenses
    )

    gross_yield = (annual_rent / data.property_value) * 100

    cap_rate = (
        net_operating_income / data.property_value
    ) * 100

    return {
        "property_value": round(data.property_value, 2),
        "annual_rental_income": round(annual_rent, 2),
        "annual_other_income": round(data.annual_other_income, 2),
        "annual_operating_expenses": round(
            data.annual_operating_expenses, 2
        ),
        "net_operating_income": round(net_operating_income, 2),
        "gross_rental_yield_percent": round(gross_yield, 2),
        "capitalization_rate_percent": round(cap_rate, 2),
        "valuation_method": "Income indicator calculation",
        "limitations": [
            "This is not a certified property valuation.",
            "No market comparable or location adjustment is included.",
            "Financing costs, taxes and capital expenditure may be excluded.",
            "Inputs are assumed to be annualized and accurate.",
        ],
    }