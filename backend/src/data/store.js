const { randomUUID } = require("node:crypto");

const resourceNames = [
  "properties",
  "units",
  "listings",
  "inquiries",
  "visits",
  "applications",
  "leases",
  "rentSchedules",
  "payments",
  "maintenance"
];

const collections = Object.fromEntries(
  resourceNames.map(name => [name, []])
);

const timestamp = () => new Date().toISOString();

collections.properties.push(
  {
    id: "PS-1001",
    title: "Premium 3 BHK Apartment",
    propertyType: "Apartment",
    city: "Indore",
    locality: "Vijay Nagar",
    address: "Synthetic Address 101, Indore",
    monthlyRent: 25000,
    bedrooms: 3,
    bathrooms: 2,
    areaSqFt: 1450,
    status: "Available",
    createdAt: timestamp(),
    updatedAt: timestamp()
  },
  {
    id: "PS-1002",
    title: "Modern Family Villa",
    propertyType: "Villa",
    city: "Indore",
    locality: "Scheme 140",
    address: "Synthetic Address 102, Indore",
    monthlyRent: 42000,
    bedrooms: 4,
    bathrooms: 3,
    areaSqFt: 2200,
    status: "Available",
    createdAt: timestamp(),
    updatedAt: timestamp()
  },
  {
    id: "PS-1003",
    title: "Compact City Studio",
    propertyType: "Studio",
    city: "Bhopal",
    locality: "MP Nagar",
    address: "Synthetic Address 103, Bhopal",
    monthlyRent: 12000,
    bedrooms: 1,
    bathrooms: 1,
    areaSqFt: 550,
    status: "Available",
    createdAt: timestamp(),
    updatedAt: timestamp()
  }
);

function getCollection(resource) {
  return collections[resource] || null;
}

function list(resource, filters = {}) {
  const collection = getCollection(resource);
  if (!collection) return null;

  let result = [...collection];

  for (const [key, value] of Object.entries(filters)) {
    if (!value) continue;

    if (key === "q") {
      const query = String(value).toLowerCase();

      result = result.filter(record =>
        Object.values(record).some(field =>
          String(field).toLowerCase().includes(query)
        )
      );
    } else {
      result = result.filter(record =>
        String(record[key] ?? "").toLowerCase() === String(value).toLowerCase()
      );
    }
  }

  return result;
}

function findById(resource, id) {
  const collection = getCollection(resource);
  return collection?.find(record => record.id === id) || null;
}

function create(resource, input) {
  const collection = getCollection(resource);
  if (!collection) return null;

  const record = {
    ...input,
    id: `${resource.slice(0, 3).toUpperCase()}-${randomUUID()}`,
    createdAt: timestamp(),
    updatedAt: timestamp()
  };

  collection.push(record);
  return record;
}

function update(resource, id, input) {
  const collection = getCollection(resource);
  if (!collection) return null;

  const index = collection.findIndex(record => record.id === id);
  if (index === -1) return null;

  collection[index] = {
    ...collection[index],
    ...input,
    id,
    updatedAt: timestamp()
  };

  return collection[index];
}

function remove(resource, id) {
  const collection = getCollection(resource);
  if (!collection) return null;

  const index = collection.findIndex(record => record.id === id);
  if (index === -1) return null;

  return collection.splice(index, 1)[0];
}

function resetForTests() {
  for (const name of resourceNames) {
    collections[name].length = 0;
  }

  collections.properties.push({
    id: "PS-1001",
    title: "Test Property",
    propertyType: "Apartment",
    city: "Indore",
    locality: "Vijay Nagar",
    address: "Synthetic Test Address",
    monthlyRent: 20000,
    bedrooms: 2,
    bathrooms: 2,
    areaSqFt: 1000,
    status: "Available",
    createdAt: timestamp(),
    updatedAt: timestamp()
  });
}

module.exports = {
  resourceNames,
  list,
  findById,
  create,
  update,
  remove,
  resetForTests
};