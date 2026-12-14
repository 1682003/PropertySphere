const { z } = require("zod");

const text = z.string().trim().min(1).max(200);
const positive = z.number().positive();
const nonnegative = z.number().min(0);

const schemas = {
  properties: z.object({
    title: text,
    propertyType: z.enum(["Apartment", "Villa", "Independent House", "Studio", "Commercial"]),
    city: text,
    locality: text,
    address: text,
    monthlyRent: positive,
    bedrooms: nonnegative,
    bathrooms: nonnegative,
    areaSqFt: positive,
    status: z.enum(["Available", "Under Review", "Rented", "Draft"]).default("Available")
  }),

  units: z.object({
    propertyId: text,
    unitNumber: text,
    bedrooms: nonnegative,
    bathrooms: nonnegative,
    monthlyRent: positive,
    status: z.enum(["Available", "Occupied", "Maintenance"]).default("Available")
  }),

  listings: z.object({
    propertyId: text,
    title: text,
    description: z.string().min(1).max(5000),
    monthlyRent: positive,
    status: z.enum(["Draft", "Published", "Paused", "Closed"]).default("Draft")
  }),

  inquiries: z.object({
    propertyId: text,
    name: text,
    email: z.string().email(),
    phone: text,
    message: z.string().min(1).max(3000),
    status: z.enum(["New", "Contacted", "Qualified", "Closed"]).default("New")
  }),

  visits: z.object({
    propertyId: text,
    visitorName: text,
    scheduledAt: z.string().min(10),
    status: z.enum(["Requested", "Confirmed", "Completed", "Cancelled"]).default("Requested")
  }),

  applications: z.object({
    propertyId: text,
    applicantName: text,
    email: z.string().email(),
    monthlyIncome: positive,
    status: z.enum(["Submitted", "UnderReview", "Approved", "Rejected", "Withdrawn"]).default("Submitted")
  }),

  leases: z.object({
    propertyId: text,
    unitId: text,
    tenantName: text,
    startDate: z.string().min(10),
    endDate: z.string().min(10),
    monthlyRent: positive,
    status: z.enum(["Draft", "Pending", "Active", "Expired", "Terminated"]).default("Draft")
  }),

  rentSchedules: z.object({
    leaseId: text,
    dueDate: z.string().min(10),
    amount: positive,
    status: z.enum(["Upcoming", "Due", "Paid", "Overdue"]).default("Upcoming")
  }),

  payments: z.object({
    leaseId: text,
    amount: positive,
    method: z.enum(["UPI", "BankTransfer", "Card", "Cash"]).optional(),
    reference: z.string().max(200).optional(),
    status: z.enum(["Pending", "Succeeded", "Failed", "Refunded"]).default("Pending")
  }),

  maintenance: z.object({
    propertyId: text,
    title: text,
    description: z.string().min(1).max(3000),
    priority: z.enum(["Low", "Medium", "High", "Urgent"]).default("Medium"),
    status: z.enum(["Open", "Assigned", "InProgress", "Resolved", "Closed"]).default("Open")
  })
};

module.exports = { schemas };