"use client";

import { useEffect, useMemo, useState } from "react";
import {
  properties as seedProperties,
  filterProperties,
  formatCurrency,
  getPropertyMetrics,
  type Property,
} from "@/lib/property-data";

type View =
  | "Discover"
  | "Owner Portal"
  | "Broker CRM"
  | "Tenant Portal"
  | "Lease Dashboard"
  | "Maintenance";

const navigation: { label: View; icon: string }[] = [
  { label: "Discover", icon: "âŒ•" },
  { label: "Owner Portal", icon: "âŒ‚" },
  { label: "Broker CRM", icon: "â—ˆ" },
  { label: "Tenant Portal", icon: "â™™" },
  { label: "Lease Dashboard", icon: "â–¤" },
  { label: "Maintenance", icon: "âš’" },
];

const maintenanceItems = [
  { id: "MT-201", property: "Modern 2 BHK Apartment", issue: "Plumbing inspection", priority: "High", status: "Open" },
  { id: "MT-202", property: "Family Apartment", issue: "Electrical maintenance", priority: "Medium", status: "In Progress" },
  { id: "MT-203", property: "Compact City Studio", issue: "Air conditioning service", priority: "Low", status: "Resolved" },
];

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    Available: "bg-emerald-50 text-emerald-700",
    "Under Review": "bg-amber-50 text-amber-700",
    Rented: "bg-slate-100 text-slate-600",
    Open: "bg-rose-50 text-rose-700",
    "In Progress": "bg-amber-50 text-amber-700",
    Resolved: "bg-emerald-50 text-emerald-700",
  };

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${styles[status] ?? "bg-slate-100 text-slate-600"}`}>
      {status}
    </span>
  );
}

function PropertyCard({
  property,
  onSelect,
}: {
  property: Property;
  onSelect: (property: Property) => void;
}) {
  return (
    <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-1 hover:shadow-xl">
      <button
        onClick={() => onSelect(property)}
        className="block w-full text-left"
        aria-label={`View ${property.title}`}
      >
        <div
          className="relative h-52 bg-cover bg-center"
          style={{
            backgroundImage: `linear-gradient(180deg, transparent 45%, rgba(15,23,42,.55)), url("${property.image}")`,
          }}
        >
          <div className="absolute left-4 top-4">
            <StatusBadge status={property.status} />
          </div>
          <div className="absolute bottom-4 left-4 text-white">
            <p className="text-xs font-medium text-white/80">{property.locality}, {property.city}</p>
            <p className="text-xl font-bold">{formatCurrency(property.monthlyRent)}<span className="text-xs font-normal"> / month</span></p>
          </div>
        </div>
        <div className="p-5">
          <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-700">{property.title}</h3>
          <p className="mt-1 text-sm text-slate-500">{property.type} Â· {property.furnishing}</p>
          <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-sm text-slate-600">
            <span>{property.bedrooms} Beds</span>
            <span>{property.bathrooms} Baths</span>
            <span>{property.area.toLocaleString("en-IN")} sq.ft.</span>
          </div>
        </div>
      </button>
    </article>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-xl text-indigo-700">{icon}</span>
      </div>
      <p className="mt-4 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
      <p className="mt-1 text-xs text-slate-500">{detail}</p>
    </div>
  );
}

function ListingDetails({
  property,
  onClose,
}: {
  property: Property;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="property-dialog-title"
        className="my-auto w-full max-w-2xl overflow-hidden rounded-3xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="relative h-64 bg-cover bg-center"
          style={{ backgroundImage: `url("${property.image}")` }}
        >
          <button onClick={onClose} className="absolute right-4 top-4 rounded-full bg-white px-3 py-2 text-sm font-bold shadow" aria-label="Close details">âœ•</button>
        </div>
        <div className="p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <StatusBadge status={property.status} />
            <span className="text-sm text-slate-500">{property.id}</span>
          </div>
          <h2 id="property-dialog-title" className="mt-4 text-2xl font-bold text-slate-900">{property.title}</h2>
          <p className="mt-2 text-sm text-slate-500">{property.address}</p>
          <p className="mt-5 text-3xl font-bold text-indigo-700">{formatCurrency(property.monthlyRent)} <span className="text-sm font-normal text-slate-500">/ month</span></p>
          <div className="mt-6 grid grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 p-3 text-center"><strong className="block text-lg">{property.bedrooms}</strong><span className="text-xs text-slate-500">Bedrooms</span></div>
            <div className="rounded-xl bg-slate-50 p-3 text-center"><strong className="block text-lg">{property.bathrooms}</strong><span className="text-xs text-slate-500">Bathrooms</span></div>
            <div className="rounded-xl bg-slate-50 p-3 text-center"><strong className="block text-lg">{property.area}</strong><span className="text-xs text-slate-500">Sq. ft.</span></div>
          </div>
          <h3 className="mt-6 font-bold text-slate-900">About this property</h3>
          <p className="mt-2 text-sm leading-7 text-slate-600">{property.description}</p>
          <div className="mt-5 rounded-xl bg-indigo-50 p-4 text-sm text-indigo-900">
            <strong>Property owner:</strong> {property.owner}
            <p className="mt-1 text-xs text-indigo-700">Synthetic demonstration listing. No real booking or payment is processed.</p>
          </div>
          <button onClick={onClose} className="mt-6 w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white hover:bg-indigo-700">Close listing details</button>
        </div>
      </section>
    </div>
  );
}

export default function Home() {
  const [properties, setProperties] = useState<Property[]>(seedProperties);



  useEffect(() => {
    let active = true;

    async function loadProperties() {
      try {
        const response = await fetch("/api/properties", { cache: "no-store" });
        if (!response.ok) throw new Error("Property API request failed");

        const payload = await response.json();
        if (!payload.success || !Array.isArray(payload.data)) {
          throw new Error("Invalid property API response");
        }

        const mapped: Property[] = payload.data.map((row: Record<string, unknown>) => {
          const value = (...keys: string[]) => {
            for (const key of keys) {
              if (row[key] !== undefined && row[key] !== null) return row[key];
            }
            return undefined;
          };

          const rawStatus = String(value("status", "listingStatus") ?? "available").toLowerCase();
          const status: Property["status"] =
            rawStatus.includes("rent") || rawStatus === "occupied" ? "Rented" :
            rawStatus.includes("review") || rawStatus.includes("pending") ? "Under Review" :
            "Available";

          const rawType = String(value("type", "propertyType", "property_type") ?? "Apartment");
          const type: Property["type"] =
            /villa/i.test(rawType) ? "Villa" :
            /house/i.test(rawType) ? "Independent House" :
            /studio/i.test(rawType) ? "Studio" : "Apartment";

          const address = String(value("address", "addressLine", "address_line") ?? "");
          const city = String(value("city") ?? "Indore");

          return {
            id: String(value("id") ?? ""),
            title: String(value("title", "name") ?? "Property listing"),
            city,
            locality: String(value("locality", "area", "neighborhood") ?? address),
            address,
            type,
            monthlyRent: Number(value("monthlyRent", "monthly_rent", "askingPrice", "asking_price") ?? 0),
            bedrooms: Number(value("bedrooms") ?? 0),
            bathrooms: Number(value("bathrooms") ?? 0),
            area: Number(value("area", "areaSqft", "area_sqft") ?? 0),
            status,
            furnishing: String(value("furnishing", "furnishingStatus") ?? "Not specified"),
            description: String(value("description") ?? ""),
            image: String(value("image", "imageUrl", "image_url") ?? "https://images.unsplash.com/photo-1600596542815-ffad4c1539a9"),
            owner: String(value("owner", "ownerName", "owner_name") ?? "Property owner")
          };
        }).filter((property: Property) => property.id);

        if (active) {


          if (mapped.length > 0) setProperties(mapped);
        }
      } catch {
          // Retain demonstration data when the API is unavailable.
      }
    }

    loadProperties();
    return () => { active = false; };
  }, []);

  const [view, setView] = useState<View>("Discover");
  const [search, setSearch] = useState("");
  const [city, setCity] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [maxRent, setMaxRent] = useState("100000");
  const [selected, setSelected] = useState<Property | null>(null);
  const [notice, setNotice] = useState("");

  const filtered = useMemo(
    () =>
      filterProperties(properties, {
        search,
        city,
        type,
        status,
        maxRent: Number(maxRent) || 100000,
      }),
    [properties, search, city, type, status, maxRent],
  );

  const metrics = getPropertyMetrics(properties);
  const availableProperties = properties.filter((p) => p.status === "Available");
  const totalRent = properties.reduce((sum, p) => sum + p.monthlyRent, 0);

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3000);
  }

  function resetFilters() {
    setSearch("");
    setCity("");
    setType("");
    setStatus("");
    setMaxRent("100000");
  }

  return (
    <main className="min-h-screen bg-[#f6f7fb] text-slate-800">
      <div className="flex min-h-screen">
        <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-5 py-7 lg:flex">
          <div className="flex items-center gap-3 px-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-xl font-bold text-white">P</div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">PropertySphere</h1>
              <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-slate-400">Property ecosystem</p>
            </div>
          </div>

          <p className="mb-3 mt-12 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">Workspace</p>
          <nav className="space-y-1">
            {navigation.map((item) => (
              <button
                key={item.label}
                onClick={() => setView(item.label)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition ${
                  view === item.label
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-200"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="w-6 text-center text-lg">{item.icon}</span>
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-auto rounded-2xl bg-slate-900 p-5 text-white">
            <p className="text-xs font-semibold text-indigo-300">DEMO ENVIRONMENT</p>
            <p className="mt-2 text-sm font-bold">PropertySphere Preview</p>
            <p className="mt-2 text-xs leading-5 text-slate-400">Synthetic data and demonstration workflows. No real transactions.</p>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-5 py-4 backdrop-blur md:px-8">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white lg:hidden">P</div>
              <div>
                <p className="text-xs text-slate-400">PropertySphere / Workspace</p>
                <h2 className="text-lg font-bold text-slate-900">{view}</h2>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden rounded-full bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 sm:inline-flex">â— Demo system online</span>
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">AD</div>
            </div>
            <nav className="flex w-full gap-2 overflow-x-auto pb-1 lg:hidden">
              {navigation.map((item) => (
                <button key={item.label} onClick={() => setView(item.label)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold ${view === item.label ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                  {item.label}
                </button>
              ))}
            </nav>
          </header>

          <div className="mx-auto max-w-7xl px-5 py-8 md:px-8">
            {notice && <div role="status" className="mb-5 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800">{notice}</div>}

            {view === "Discover" && (
              <>
                <section className="relative overflow-hidden rounded-3xl bg-slate-900 px-7 py-9 text-white md:px-10 md:py-12">
                  <div className="relative z-10 max-w-2xl">
                    <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-indigo-200">PROPERTY DISCOVERY PLATFORM</span>
                    <h2 className="mt-5 text-3xl font-bold leading-tight tracking-tight md:text-4xl">Find a place that feels like <span className="text-indigo-300">home.</span></h2>
                    <p className="mt-3 max-w-lg text-sm leading-6 text-slate-300">Explore residential listings, compare rental options and discover properties across selected Indian cities.</p>
                    <button onClick={() => document.getElementById("property-search")?.scrollIntoView({ behavior: "smooth" })} className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-900 hover:bg-indigo-100">Explore properties â†’</button>
                  </div>
                  <div className="pointer-events-none absolute -right-16 -top-32 h-96 w-96 rounded-full border-[50px] border-indigo-500/20" />
                  <div className="pointer-events-none absolute -bottom-48 right-36 h-80 w-80 rounded-full bg-indigo-600/20 blur-3xl" />
                </section>

                <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <MetricCard label="Total listings" value={String(metrics.total)} detail="Synthetic property records" icon="âŒ‚" />
                  <MetricCard label="Available" value={String(metrics.available)} detail="Currently listed as available" icon="âœ“" />
                  <MetricCard label="Under review" value={String(metrics.underReview)} detail="Pending review status" icon="â—·" />
                  <MetricCard label="Rented" value={String(metrics.rented)} detail="Marked as rented" icon="â–¤" />
                </section>

                <section id="property-search" className="mt-10 scroll-mt-28">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[.18em] text-indigo-600">Explore inventory</p>
                      <h2 className="mt-2 text-2xl font-bold text-slate-900">Find your next property</h2>
                      <p className="mt-1 text-sm text-slate-500">Search and filter the available demonstration listings.</p>
                    </div>
                    <button onClick={resetFilters} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Reset filters</button>
                  </div>

                  <div className="mt-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-5">
                    <input aria-label="Search property" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search locality or property..." className="min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 xl:col-span-1" />
                    <select aria-label="Filter by city" value={city} onChange={(e) => setCity(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500">
                      <option value="">All cities</option>
                      <option>Indore</option><option>Bhopal</option><option>Pune</option>
                    </select>
                    <select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500">
                      <option value="">All property types</option>
                      <option>Apartment</option><option>Villa</option><option>Independent House</option><option>Studio</option>
                    </select>
                    <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500">
                      <option value="">All statuses</option>
                      <option>Available</option><option>Under Review</option><option>Rented</option>
                    </select>
                    <select aria-label="Maximum monthly rent" value={maxRent} onChange={(e) => setMaxRent(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-indigo-500">
                      <option value="100000">Any rent</option>
                      <option value="15000">Up to â‚¹15,000</option>
                      <option value="25000">Up to â‚¹25,000</option>
                      <option value="35000">Up to â‚¹35,000</option>
                      <option value="50000">Up to â‚¹50,000</option>
                    </select>
                  </div>

                  <div className="mt-5 flex items-center justify-between">
                    <p className="text-sm text-slate-500"><strong className="text-slate-900">{filtered.length}</strong> properties found</p>
                    <span className="text-xs text-slate-400">Demo inventory Â· INR</span>
                  </div>

                  {filtered.length > 0 ? (
                    <div className="mt-4 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                      {filtered.map((property) => <PropertyCard key={property.id} property={property} onSelect={setSelected} />)}
                    </div>
                  ) : (
                    <div className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                      <p className="text-lg font-bold text-slate-800">No properties found</p>
                      <p className="mt-2 text-sm text-slate-500">Try changing your search or filters.</p>
                      <button onClick={resetFilters} className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Clear filters</button>
                    </div>
                  )}
                </section>
              </>
            )}

            {view === "Owner Portal" && (
              <>
                <section className="rounded-3xl bg-indigo-700 p-8 text-white">
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-200">Property owner workspace</p>
                  <h2 className="mt-3 text-3xl font-bold">Manage your properties.</h2>
                  <p className="mt-2 text-sm text-indigo-100">A consolidated view of ownership inventory and listing status.</p>
                </section>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <MetricCard label="Portfolio properties" value={String(metrics.total)} detail="All demonstration records" icon="âŒ‚" />
                  <MetricCard label="Available inventory" value={String(metrics.available)} detail="Listings available for rent" icon="âœ“" />
                  <MetricCard label="Illustrative monthly rent" value={formatCurrency(totalRent)} detail="Sum of listed monthly rents" icon="â‚¹" />
                </div>
                <h3 className="mb-4 mt-9 text-xl font-bold">Property portfolio</h3>
                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Property</th><th className="p-4">Owner</th><th className="p-4">Monthly rent</th><th className="p-4">Status</th><th className="p-4">Details</th></tr></thead>
                    <tbody>{properties.map((p) => <tr key={p.id} className="border-t border-slate-100"><td className="p-4 font-semibold">{p.title}</td><td className="p-4">{p.owner}</td><td className="p-4">{formatCurrency(p.monthlyRent)}</td><td className="p-4"><StatusBadge status={p.status} /></td><td className="p-4"><button onClick={() => setSelected(p)} className="font-semibold text-indigo-600">View</button></td></tr>)}</tbody>
                  </table>
                </div>
              </>
            )}

            {view === "Broker CRM" && (
              <>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Broker relationship workspace</p>
                <h2 className="mt-2 text-3xl font-bold text-slate-900">Broker CRM</h2>
                <p className="mt-2 text-sm text-slate-500">Review listing inventory and sample prospect pipeline.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <MetricCard label="Available listings" value={String(availableProperties.length)} detail="Potential inventory" icon="âŒ‚" />
                  <MetricCard label="Properties under review" value={String(metrics.underReview)} detail="Pending listing review" icon="â—·" />
                  <MetricCard label="Sample pipeline" value="3" detail="Illustrative inquiry records" icon="â™™" />
                </div>
                <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="font-bold text-slate-900">Available listing inventory</h3>
                  <div className="mt-4 space-y-3">{availableProperties.map((p) => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4"><div><p className="font-semibold">{p.title}</p><p className="text-xs text-slate-500">{p.locality}, {p.city}</p></div><strong className="text-indigo-700">{formatCurrency(p.monthlyRent)}/mo</strong></div>)}</div>
                </div>
                <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">CRM pipeline count is illustrative only. Inquiry creation and broker assignment require backend integration.</div>
              </>
            )}

            {view === "Tenant Portal" && (
              <>
                <section className="rounded-3xl bg-slate-900 p-8 text-white">
                  <p className="text-xs font-bold uppercase tracking-widest text-indigo-300">Resident workspace</p>
                  <h2 className="mt-3 text-3xl font-bold">Your rental journey.</h2>
                  <p className="mt-2 text-sm text-slate-300">Explore available homes and review example tenant information.</p>
                </section>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <MetricCard label="Available homes" value={String(metrics.available)} detail="Browse available properties" icon="âŒ‚" />
                  <MetricCard label="Rented records" value={String(metrics.rented)} detail="Synthetic rented status" icon="â–¤" />
                  <MetricCard label="Maintenance examples" value={String(maintenanceItems.length)} detail="Demonstration service requests" icon="âš’" />
                </div>
                <h3 className="mb-4 mt-8 text-xl font-bold">Homes available to explore</h3>
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{availableProperties.map((p) => <PropertyCard key={p.id} property={p} onSelect={setSelected} />)}</div>
              </>
            )}

            {view === "Lease Dashboard" && (
              <>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Rental lifecycle overview</p>
                <h2 className="mt-2 text-3xl font-bold text-slate-900">Lease Dashboard</h2>
                <p className="mt-2 text-sm text-slate-500">Illustrative lease and occupancy overview from sample property records.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <MetricCard label="Rented properties" value={String(metrics.rented)} detail="Records marked as rented" icon="â–¤" />
                  <MetricCard label="Available properties" value={String(metrics.available)} detail="Not currently marked rented" icon="âœ“" />
                  <MetricCard label="Under review" value={String(metrics.underReview)} detail="Not yet confirmed" icon="â—·" />
                </div>
                <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
                  <h3 className="font-bold">Lease lifecycle checkpoints</h3>
                  <div className="mt-5 grid gap-4 md:grid-cols-4">
                    {["Inquiry", "Application", "Approval", "Lease activation"].map((step, i) => <div key={step} className="rounded-xl bg-slate-50 p-4"><span className="text-xs font-bold text-indigo-600">STEP 0{i + 1}</span><p className="mt-2 font-bold">{step}</p><p className="mt-1 text-xs leading-5 text-slate-500">Requires verified backend workflow.</p></div>)}
                  </div>
                </div>
                <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">No real lease agreements, payment schedules or legal tenancy records are created by this demonstration interface.</p>
              </>
            )}

            {view === "Maintenance" && (
              <>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600">Facility operations</p>
                <h2 className="mt-2 text-3xl font-bold text-slate-900">Maintenance management</h2>
                <p className="mt-2 text-sm text-slate-500">Review example maintenance requests and their current statuses.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  <MetricCard label="Total requests" value={String(maintenanceItems.length)} detail="Synthetic service requests" icon="âš’" />
                  <MetricCard label="Open requests" value={String(maintenanceItems.filter((m) => m.status === "Open").length)} detail="Awaiting action" icon="â—·" />
                  <MetricCard label="Resolved" value={String(maintenanceItems.filter((m) => m.status === "Resolved").length)} detail="Marked resolved" icon="âœ“" />
                </div>
                <div className="mt-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Request ID</th><th className="p-4">Property</th><th className="p-4">Issue</th><th className="p-4">Priority</th><th className="p-4">Status</th></tr></thead>
                    <tbody>{maintenanceItems.map((m) => <tr key={m.id} className="border-t border-slate-100"><td className="p-4 font-semibold">{m.id}</td><td className="p-4">{m.property}</td><td className="p-4">{m.issue}</td><td className="p-4">{m.priority}</td><td className="p-4"><StatusBadge status={m.status} /></td></tr>)}</tbody>
                  </table>
                </div>
                <button onClick={() => showNotice("Maintenance request form requires backend integration. No request was submitted.")} className="mt-5 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white hover:bg-indigo-700">ï¼‹ Create maintenance request</button>
              </>
            )}

            <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-6 text-xs text-slate-400">
              <p>Â© 2026 PropertySphere Â· Educational demonstration platform</p>
              <p>Synthetic data Â· No real transactions</p>
            </footer>
          </div>
        </div>
      </div>

      {selected && <ListingDetails property={selected} onClose={() => setSelected(null)} />}
    </main>
  );
}
