export type PropertyStatus = "Available" | "Under Review" | "Rented";

export type PropertyType =
  | "Apartment"
  | "Villa"
  | "Independent House"
  | "Studio";

export interface Property {
  id: string;
  title: string;
  city: string;
  locality: string;
  address: string;
  type: PropertyType;
  monthlyRent: number;
  bedrooms: number;
  bathrooms: number;
  area: number;
  status: PropertyStatus;
  furnishing: string;
  description: string;
  image: string;
  owner: string;
}

export interface PropertyFilters {
  city?: string;
  type?: string;
  status?: string;
  maxRent?: number;
  search?: string;
}

export const properties: Property[] = [
  {
    id: "PS-1001",
    title: "Modern 2 BHK Apartment",
    city: "Indore",
    locality: "Vijay Nagar",
    address: "Vijay Nagar, Indore",
    type: "Apartment",
    monthlyRent: 22000,
    bedrooms: 2,
    bathrooms: 2,
    area: 1150,
    status: "Available",
    furnishing: "Semi-Furnished",
    description: "Modern apartment with convenient access to commercial areas.",
    image: "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9",
    owner: "Amit Sharma"
  },
  {
    id: "PS-1002",
    title: "Premium 3 BHK Family Home",
    city: "Indore",
    locality: "Scheme 140",
    address: "Scheme 140, Indore",
    type: "Independent House",
    monthlyRent: 28000,
    bedrooms: 3,
    bathrooms: 2,
    area: 1600,
    status: "Available",
    furnishing: "Semi-Furnished",
    description: "Spacious family home with practical living areas.",
    image: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c",
    owner: "Neha Verma"
  },
  {
    id: "PS-1003",
    title: "Luxury Residential Villa",
    city: "Indore",
    locality: "Super Corridor",
    address: "Super Corridor, Indore",
    type: "Villa",
    monthlyRent: 45000,
    bedrooms: 4,
    bathrooms: 3,
    area: 2400,
    status: "Under Review",
    furnishing: "Fully Furnished",
    description: "Large residential villa with premium interiors.",
    image: "https://images.unsplash.com/photo-1600607687920-4e2a09cf159d",
    owner: "Rahul Mehta"
  },
  {
    id: "PS-1004",
    title: "Compact City Studio",
    city: "Bhopal",
    locality: "MP Nagar",
    address: "MP Nagar, Bhopal",
    type: "Studio",
    monthlyRent: 12000,
    bedrooms: 1,
    bathrooms: 1,
    area: 550,
    status: "Available",
    furnishing: "Furnished",
    description: "Compact studio suitable for individual residents.",
    image: "https://images.unsplash.com/photo-1600566753086-00f18fb6b3ea",
    owner: "Priya Singh"
  },
  {
    id: "PS-1005",
    title: "Family Apartment",
    city: "Pune",
    locality: "Hinjewadi",
    address: "Hinjewadi, Pune",
    type: "Apartment",
    monthlyRent: 18000,
    bedrooms: 2,
    bathrooms: 2,
    area: 1050,
    status: "Rented",
    furnishing: "Unfurnished",
    description: "Practical apartment close to employment areas.",
    image: "https://images.unsplash.com/photo-1600607687644-c7171b42498f",
    owner: "Karan Patel"
  },
  {
    id: "PS-1006",
    title: "Affordable 1 BHK Apartment",
    city: "Indore",
    locality: "Rau",
    address: "Rau, Indore",
    type: "Apartment",
    monthlyRent: 10000,
    bedrooms: 1,
    bathrooms: 1,
    area: 650,
    status: "Available",
    furnishing: "Unfurnished",
    description: "Affordable apartment for small households.",
    image: "https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3",
    owner: "Sanjay Jain"
  }
];

export function filterProperties(
  items: Property[],
  filters: PropertyFilters = {}
): Property[] {
  const search = filters.search?.trim().toLowerCase();

  return items.filter((property) => {
    if (filters.city && property.city !== filters.city) return false;
    if (filters.type && property.type !== filters.type) return false;
    if (filters.status && property.status !== filters.status) return false;

    if (
      filters.maxRent !== undefined &&
      property.monthlyRent > filters.maxRent
    ) {
      return false;
    }

    if (
      search &&
      !`${property.title} ${property.city} ${property.locality} ${property.address}`
        .toLowerCase()
        .includes(search)
    ) {
      return false;
    }

    return true;
  });
}

export function getPropertyById(id: string): Property | undefined {
  return properties.find((property) => property.id === id);
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(amount);
}

export function getPropertyMetrics(items: Property[]) {
  return {
    total: items.length,
    available: items.filter((p) => p.status === "Available").length,
    underReview: items.filter((p) => p.status === "Under Review").length,
    rented: items.filter((p) => p.status === "Rented").length
  };
}
