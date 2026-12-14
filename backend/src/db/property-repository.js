const pool = require('./pool');
const { randomUUID } = require('node:crypto');

const TABLES = {
  units: 'units', listings: 'listings', inquiries: 'inquiries', visits: 'visits',
  applications: 'applications', leases: 'leases', rentSchedules: 'rent_schedules',
  payments: 'payments', maintenance: 'maintenance_requests'
};
const STATUS_TO_DB = {
  properties: { 'Available': 'available', 'Under Review': 'under_review', 'Rented': 'rented', 'Draft': 'draft' },
  units: { 'Available': 'available', 'Occupied': 'occupied', 'Maintenance': 'maintenance' },
  listings: { 'Draft': 'draft', 'Published': 'published', 'Paused': 'paused', 'Closed': 'closed' },
  inquiries: { 'New': 'new', 'Contacted': 'contacted', 'Qualified': 'qualified', 'Closed': 'closed' },
  visits: { 'Requested': 'requested', 'Confirmed': 'confirmed', 'Completed': 'completed', 'Cancelled': 'cancelled' },
  applications: { 'Submitted': 'submitted', 'UnderReview': 'under_review', 'Approved': 'approved', 'Rejected': 'rejected', 'Withdrawn': 'withdrawn' },
  leases: { 'Draft': 'draft', 'Pending': 'pending', 'Active': 'active', 'Expired': 'expired', 'Terminated': 'terminated' },
  rentSchedules: { 'Upcoming': 'upcoming', 'Due': 'due', 'Paid': 'paid', 'Overdue': 'overdue' },
  payments: { 'Pending': 'pending', 'Succeeded': 'succeeded', 'Failed': 'failed', 'Refunded': 'refunded' },
  maintenance: { 'Open': 'open', 'Assigned': 'assigned', 'InProgress': 'in_progress', 'Resolved': 'resolved', 'Closed': 'closed' }
};
const STATUS_FROM_DB = Object.fromEntries(Object.entries(STATUS_TO_DB).map(([k,v]) => [k, Object.fromEntries(Object.entries(v).map(([a,b]) => [b,a]))]));
const n = value => value == null ? null : Number(value);
function status(resource, value) { return STATUS_FROM_DB[resource]?.[String(value).toLowerCase()] || value; }
function fail(message, code='RESOURCE_CONFLICT', statusCode=409) { const e = new Error(message); e.code=code; e.status=statusCode; throw e; }
function org(req) { return req.auth.organizationId; }

async function propertySelect(client, where, params, publicOnly=false) {
  const clauses = [where];
  if (publicOnly) clauses.push("p.status = 'available'");
  const sql = `SELECT p.*, po.owner_user_id,
    COALESCE((SELECT l.asking_price FROM listings l WHERE l.organization_id=p.organization_id AND l.property_id=p.id ORDER BY l.created_at DESC LIMIT 1), p.monthly_rent, 0) AS monthly_rent,
    COALESCE((SELECT u.bedrooms FROM units u WHERE u.organization_id=p.organization_id AND u.property_id=p.id ORDER BY u.created_at LIMIT 1), p.bedrooms, 0) AS bedrooms,
    COALESCE((SELECT u.bathrooms FROM units u WHERE u.organization_id=p.organization_id AND u.property_id=p.id ORDER BY u.created_at LIMIT 1), p.bathrooms, 0) AS bathrooms,
    COALESCE((SELECT u.area_sqft FROM units u WHERE u.organization_id=p.organization_id AND u.property_id=p.id ORDER BY u.created_at LIMIT 1), p.area_sqft) AS area_sqft
    FROM properties p LEFT JOIN property_owners po ON po.organization_id=p.organization_id AND po.property_id=p.id AND po.ownership_percentage >= 50
    WHERE ${clauses.join(' AND ')} ORDER BY p.created_at DESC`;
  const r = await client.query(sql, params);
  return r.rows.map(row => ({ id: row.id, organizationId: row.organization_id, ownerUserId: row.owner_user_id,
    title: row.title, description: row.description || '', propertyType: row.property_type, city: row.city,
    locality: row.locality || '', address: row.address_line, monthlyRent: n(row.monthly_rent), bedrooms: n(row.bedrooms),
    bathrooms: n(row.bathrooms), areaSqFt: n(row.area_sqft), status: status('properties', row.status),
    createdAt: row.created_at, updatedAt: row.updated_at }));
}

async function list(resource, req, filters={}) {
  const client = pool;
  if (resource === 'properties') {
    const params=req.auth?[org(req)]:[]; let where=req.auth?'p.organization_id=$1':'TRUE';
    if (filters.city) { params.push(filters.city); where += ` AND lower(p.city)=lower($${params.length})`; }
    const rows=await propertySelect(client,where,params,!req.auth);
    return rows.filter(x => !filters.status || x.status.toLowerCase()===filters.status.toLowerCase());
  }
  if (resource === 'listings') {
    const params=req.auth?[org(req)]:[]; let where=req.auth?'l.organization_id=$1':'TRUE';
    if (!req.auth) where += " AND l.status='published'";
    if (filters.status) { params.push(STATUS_TO_DB.listings[filters.status] || filters.status.toLowerCase()); where += ` AND l.status=$${params.length}`; }
    if (filters.propertyId) { params.push(filters.propertyId); where += ` AND l.property_id=$${params.length}`; }
    const r=await client.query(`SELECT l.*,p.title AS property_title,p.city,p.address_line,u.unit_number FROM listings l JOIN properties p ON p.id=l.property_id AND p.organization_id=l.organization_id LEFT JOIN units u ON u.id=l.unit_id WHERE ${where} ORDER BY l.created_at DESC`,params);
    return r.rows.map(x=>({id:x.id,organizationId:x.organization_id,propertyId:x.property_id,unitId:x.unit_id,title:x.title||x.property_title,description:x.description||'',monthlyRent:n(x.asking_price),status:status('listings',x.status),propertyTitle:x.property_title,city:x.city,createdAt:x.created_at}));
  }
  const table=TABLES[resource]; if(!table) return [];
  const r=await client.query(`SELECT * FROM ${table} WHERE organization_id=$1 ORDER BY created_at DESC`,[org(req)]);
  const records=r.rows.map(row=>fromRow(resource,row));
  for (const record of records) { if (record.propertyId) { const owner=await client.query('SELECT owner_user_id FROM property_owners WHERE organization_id=$1 AND property_id=$2 ORDER BY ownership_percentage DESC LIMIT 1',[org(req),record.propertyId]); record.ownerUserId=owner.rows[0]?.owner_user_id; } }
  return records;
}
function fromRow(resource,r) {
 const base={id:r.id,organizationId:r.organization_id,createdAt:r.created_at};
 if(resource==='units') return {...base,propertyId:r.property_id,unitNumber:r.unit_number,bedrooms:n(r.bedrooms),bathrooms:n(r.bathrooms),monthlyRent:n(r.monthly_rent),status:status(resource,r.status)};
 if(resource==='inquiries') return {...base,propertyId:r.property_id||null,createdByUserId:r.created_by_user_id,listingId:r.listing_id,name:r.prospect_name,email:r.prospect_email,phone:r.phone||'',message:r.message||'',status:status(resource,r.status)};
 if(resource==='visits') return {...base,propertyId:r.property_id||null,createdByUserId:r.created_by_user_id,listingId:r.listing_id,visitorName:r.prospect_name,scheduledAt:r.scheduled_at,status:status(resource,r.status)};
 if(resource==='applications') return {...base,propertyId:r.property_id||null,listingId:r.listing_id,applicantUserId:r.applicant_user_id,applicantName:r.applicant_name,email:r.email||'',monthlyIncome:n(r.monthly_income),status:status(resource,r.status)};
 if(resource==='leases') return {...base,unitId:r.unit_id,propertyId:r.property_id,tenantName:r.tenant_name,startDate:r.start_date,endDate:r.end_date,monthlyRent:n(r.monthly_rent),status:status(resource,r.status)};
 if(resource==='rentSchedules') return {...base,leaseId:r.lease_id,dueDate:r.due_date,amount:n(r.amount_due),amountPaid:n(r.amount_paid),status:status(resource,r.status)};
 if(resource==='payments') return {...base,leaseId:r.lease_id,amount:n(r.amount),method:r.payment_method,reference:r.external_reference,status:status(resource,r.status),paidAt:r.paid_at};
 return {...base,propertyId:r.property_id,unitId:r.unit_id,title:r.title,description:r.description||'',priority:r.priority,status:status(resource,r.status),assignedTo:r.assigned_to,reportedBy:r.reported_by};
}
async function find(resource,id,req) {
 if(resource==='properties') { const rows=req.auth?await propertySelect(pool,'p.organization_id=$1 AND p.id=$2',[org(req),id]):await propertySelect(pool,'p.id=$1',[id],true); return rows[0]||null; }
 if(resource==='listings') { const a=await list(resource,req); return a.find(x=>String(x.id)===String(id))||null; }
 const table=TABLES[resource]; if(!table)return null;
 const r=await pool.query(`SELECT * FROM ${table} WHERE organization_id=$1 AND id=$2`,[org(req),id]);
 if(!r.rows[0])return null; const record=fromRow(resource,r.rows[0]); if(record.propertyId){const owner=await pool.query('SELECT owner_user_id FROM property_owners WHERE organization_id=$1 AND property_id=$2 ORDER BY ownership_percentage DESC LIMIT 1',[org(req),record.propertyId]);record.ownerUserId=owner.rows[0]?.owner_user_id;} return record;
}
async function create(resource,data,req) {
 const client=await pool.connect();
 try { await client.query('BEGIN'); const organizationId=org(req); let row;
 if(resource==='properties') {
  row=(await client.query(`INSERT INTO properties(organization_id,title,description,property_type,address_line,locality,city,monthly_rent,bedrooms,bathrooms,area_sqft,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,[organizationId,data.title,data.description||null,data.propertyType,data.address,data.locality||'',data.city,data.monthlyRent,data.bedrooms,data.bathrooms,data.areaSqFt,STATUS_TO_DB.properties[data.status]||'available'])).rows[0];
  await client.query('INSERT INTO property_owners(organization_id,property_id,owner_user_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[organizationId,row.id,req.auth.userId]);
  const out=await propertySelect(client,'p.organization_id=$1 AND p.id=$2',[organizationId,row.id]); await client.query('COMMIT'); return out[0];
 }
 if(resource==='units') {
  const r=await client.query(`INSERT INTO units(organization_id,property_id,unit_number,bedrooms,bathrooms,monthly_rent,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[organizationId,data.propertyId,data.unitNumber,data.bedrooms,data.bathrooms,data.monthlyRent,STATUS_TO_DB.units[data.status]||'available']); row=fromRow(resource,r.rows[0]);
 } else if(resource==='listings') {
  const r=await client.query(`INSERT INTO listings(organization_id,property_id,title,description,listing_type,asking_price,status,published_at) VALUES($1,$2,$3,$4,'rental',$5,$6,CASE WHEN $6='published' THEN NOW() ELSE NULL END) RETURNING *`,[organizationId,data.propertyId,data.title,data.description,data.monthlyRent,STATUS_TO_DB.listings[data.status]||'draft']); row=fromRow(resource,r.rows[0]);
 } else if(['inquiries','visits','applications'].includes(resource)) {
  const l=await client.query(`SELECT id FROM listings WHERE organization_id=$1 AND property_id=$2 ORDER BY (status='published') DESC,created_at DESC LIMIT 1`,[organizationId,data.propertyId]); if(!l.rowCount) fail('Create a listing for this property before this workflow step.','LISTING_REQUIRED',422);
  let r;
  if(resource==='inquiries') r=await client.query(`INSERT INTO inquiries(organization_id,listing_id,property_id,created_by_user_id,prospect_name,prospect_email,phone,message,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[organizationId,l.rows[0].id,data.propertyId,req.auth.userId,data.name,data.email,data.phone,data.message,STATUS_TO_DB.inquiries[data.status]||'new']);
  if(resource==='visits') r=await client.query(`INSERT INTO visits(organization_id,listing_id,property_id,created_by_user_id,prospect_name,scheduled_at,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[organizationId,l.rows[0].id,data.propertyId,req.auth.userId,data.visitorName,data.scheduledAt,STATUS_TO_DB.visits[data.status]||'requested']);
  if(resource==='applications') r=await client.query(`INSERT INTO applications(organization_id,listing_id,property_id,applicant_user_id,applicant_name,email,monthly_income,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,[organizationId,l.rows[0].id,data.propertyId,req.auth.userId,data.applicantName,data.email,data.monthlyIncome,STATUS_TO_DB.applications[data.status]||'submitted']);
  row=fromRow(resource,r.rows[0]); row.propertyId=data.propertyId;
 } else if(resource==='leases') {
  const r=await client.query(`INSERT INTO leases(organization_id,unit_id,property_id,tenant_name,start_date,end_date,monthly_rent,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,[organizationId,data.unitId,data.propertyId,data.tenantName,data.startDate,data.endDate,data.monthlyRent,STATUS_TO_DB.leases[data.status]||'draft']);
  await client.query('INSERT INTO lease_occupants(organization_id,lease_id,occupant_name,is_primary) VALUES($1,$2,$3,true)',[organizationId,r.rows[0].id,data.tenantName]); row=fromRow(resource,r.rows[0]); row.tenantName=data.tenantName;
 } else if(resource==='rentSchedules') {
  const r=await client.query(`INSERT INTO rent_schedules(organization_id,lease_id,due_date,amount_due,status) VALUES($1,$2,$3,$4,$5) RETURNING *`,[organizationId,data.leaseId,data.dueDate,data.amount,STATUS_TO_DB.rentSchedules[data.status]||'upcoming']); row=fromRow(resource,r.rows[0]);
 } else if(resource==='payments') {
  const s=await client.query(`SELECT * FROM rent_schedules WHERE organization_id=$1 AND lease_id=$2 AND status<>'paid' ORDER BY due_date LIMIT 1 FOR UPDATE`,[organizationId,data.leaseId]); if(!s.rowCount) fail('No unpaid rent schedule exists for this lease.','RENT_SCHEDULE_NOT_FOUND',422);
  const schedule=s.rows[0]; if(Number(data.amount)>Number(schedule.amount_due)-Number(schedule.amount_paid)) fail('Payment exceeds the outstanding rent amount.','PAYMENT_EXCEEDS_BALANCE',422);
  const succeeded=(STATUS_TO_DB.payments[data.status]||'pending')==='succeeded';
  const r=await client.query(`INSERT INTO payments(organization_id,lease_id,rent_schedule_id,amount,payment_method,external_reference,status,paid_at) VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7='succeeded' THEN NOW() ELSE NULL END) RETURNING *`,[organizationId,data.leaseId,schedule.id,data.amount,data.method||null,data.reference||null,succeeded?'succeeded':'pending']);
  if(succeeded){const paid=Number(schedule.amount_paid)+Number(data.amount);await client.query(`UPDATE rent_schedules SET amount_paid=$1,status=$2 WHERE organization_id=$3 AND id=$4`,[paid,paid>=Number(schedule.amount_due)?'paid':'due',organizationId,schedule.id]);}
  row=fromRow(resource,r.rows[0]);
 } else if(resource==='maintenance') {
  const r=await client.query(`INSERT INTO maintenance_requests(organization_id,property_id,reported_by,title,description,priority,status) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[organizationId,data.propertyId,req.auth.userId,data.title,data.description,data.priority.toLowerCase(),STATUS_TO_DB.maintenance[data.status]||'open']); row=fromRow(resource,r.rows[0]);
 } else fail('Unsupported resource.');
 await client.query('COMMIT'); return row;
 } catch(e) { await client.query('ROLLBACK'); if(e.code==='23P01') fail('The unit already has an overlapping active lease.','LEASE_OVERLAP',409); if(e.code==='23503') fail('A related record does not exist in this organization.','INVALID_RELATIONSHIP',422); throw e; } finally {client.release();}
}
async function update(resource,id,data,req) {
 const existing=await find(resource,id,req); if(!existing)return null;
 const client=await pool.connect(); try {await client.query('BEGIN'); const o=org(req); let r;
 if(resource==='properties') { if(data.status==='Available'){const conflict=await client.query(`SELECT 1 FROM leases le JOIN units u ON u.id=le.unit_id AND u.organization_id=le.organization_id WHERE le.organization_id=$1 AND u.property_id=$2 AND le.status='active' LIMIT 1`,[o,id]);if(conflict.rowCount)fail('A property with an active lease cannot be marked Available.','ACTIVE_LEASE_AVAILABILITY_CONFLICT',409);} r=await client.query(`UPDATE properties SET title=$1,description=$2,property_type=$3,address_line=$4,locality=$5,city=$6,monthly_rent=$7,bedrooms=$8,bathrooms=$9,area_sqft=$10,status=$11 WHERE organization_id=$12 AND id=$13 RETURNING id`,[data.title,data.description||null,data.propertyType,data.address,data.locality||'',data.city,data.monthlyRent,data.bedrooms,data.bathrooms,data.areaSqFt,STATUS_TO_DB.properties[data.status]||'available',o,id]);}
 else if(resource==='units') { if(data.status==='Available'){const conflict=await client.query(`SELECT 1 FROM leases WHERE organization_id=$1 AND unit_id=$2 AND status='active' LIMIT 1`,[o,id]);if(conflict.rowCount)fail('A unit with an active lease cannot be marked Available.','ACTIVE_LEASE_AVAILABILITY_CONFLICT',409);} r=await client.query(`UPDATE units SET property_id=$1,unit_number=$2,bedrooms=$3,bathrooms=$4,monthly_rent=$5,status=$6 WHERE organization_id=$7 AND id=$8 RETURNING *`,[data.propertyId,data.unitNumber,data.bedrooms,data.bathrooms,data.monthlyRent,STATUS_TO_DB.units[data.status]||'available',o,id]); }
 else if(resource==='listings') r=await client.query(`UPDATE listings SET property_id=$1,title=$2,description=$3,asking_price=$4,status=$5,published_at=CASE WHEN $5='published' THEN COALESCE(published_at,NOW()) ELSE published_at END WHERE organization_id=$6 AND id=$7 RETURNING *`,[data.propertyId,data.title,data.description,data.monthlyRent,STATUS_TO_DB.listings[data.status]||'draft',o,id]);
 else if(resource==='maintenance') r=await client.query(`UPDATE maintenance_requests SET property_id=$1,title=$2,description=$3,priority=$4,status=$5,updated_at=NOW() WHERE organization_id=$6 AND id=$7 RETURNING *`,[data.propertyId,data.title,data.description,data.priority.toLowerCase(),STATUS_TO_DB.maintenance[data.status]||'open',o,id]);
 else fail('Updates for this workflow resource must use its lifecycle operation.','WORKFLOW_UPDATE_REQUIRED',405);
 await client.query('COMMIT'); if(!r.rowCount)return null; if(resource==='properties'){const x=await find(resource,id,req);return x;} return fromRow(resource,r.rows[0]);
 } catch(e){await client.query('ROLLBACK');if(e.code==='23P01')fail('The unit already has an overlapping active lease.','LEASE_OVERLAP',409);if(e.code==='23503')fail('A related record does not exist in this organization.','INVALID_RELATIONSHIP',422);throw e;}finally{client.release();}
}
async function remove(resource,id,req) {
 const table=resource==='properties'?'properties':TABLES[resource]; if(!table)return null;
 const col=resource==='properties'?'id':'id'; const r=await pool.query(`DELETE FROM ${table} WHERE organization_id=$1 AND ${col}=$2 RETURNING id`,[org(req),id]);
 return r.rows[0]?{id:r.rows[0].id}:null;
}
module.exports={list,find,create,update,remove};
