import { describe, expect, it } from "vitest";

import {
  properties,
  filterProperties,
  formatCurrency,
  getPropertyById,
  getPropertyMetrics
} from "../src/lib/property-data";

describe("PropertySphere property data", () => {
  it("contains six synthetic properties", () => {
    expect(properties).toHaveLength(6);
  });

  it("filters properties by city", () => {
    const result = filterProperties(properties, { city: "Indore" });
    expect(result).toHaveLength(4);
  });

  it("filters properties by type", () => {
    const result = filterProperties(properties, { type: "Villa" });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("PS-1003");
  });

  it("filters properties by maximum rent", () => {
    const result = filterProperties(properties, { maxRent: 15000 });
    expect(result).toHaveLength(2);
  });

  it("searches property locality", () => {
    const result = filterProperties(properties, { search: "Vijay Nagar" });
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("PS-1001");
  });

  it("filters available properties", () => {
    const result = filterProperties(properties, { status: "Available" });
    expect(result).toHaveLength(4);
  });

  it("finds property by identifier", () => {
    expect(getPropertyById("PS-1001")?.city).toBe("Indore");
    expect(getPropertyById("UNKNOWN")).toBeUndefined();
  });

  it("formats Indian currency", () => {
    expect(formatCurrency(22000)).toContain("22,000");
  });

  it("calculates property metrics", () => {
    const metrics = getPropertyMetrics(properties);

    expect(metrics.total).toBe(6);
    expect(metrics.available).toBe(4);
    expect(metrics.underReview).toBe(1);
    expect(metrics.rented).toBe(1);
  });

  it("returns empty results for unmatched searches", () => {
    const result = filterProperties(properties, {
      search: "UnknownPlace"
    });

    expect(result).toHaveLength(0);
  });

  it("supports combined filters", () => {
    const result = filterProperties(properties, {
      city: "Indore",
      status: "Available",
      maxRent: 25000
    });

    expect(result).toHaveLength(2);
  });

  it("does not mutate the original property collection", () => {
    const originalLength = properties.length;

    filterProperties(properties, { city: "Bhopal" });

    expect(properties).toHaveLength(originalLength);
  });
});

