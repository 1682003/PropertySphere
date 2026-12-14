const express = require('express');
const { schemas } = require('../schemas/schemas');
const repo = require('../db/property-repository');
const { authenticate, canAccessRecord, forbidden } = require('../middleware/authorization');
const pool = require('../db/pool');
const PUBLIC = new Set(['properties','listings']);

async function canAccessPostgres(req, resource, action, record) {
  if (!req.auth || !record) return false;
  const orgId=String(req.auth.organizationId);
  if (String(record.organizationId || '') !== orgId) return false;
  if (req.auth.role === 'administrator') return true;
  if (req.auth.role === 'property_owner') {
    const propertyId=resource==='properties'?record.id:record.propertyId;
    if (!propertyId) return false;
    const r=await pool.query('SELECT 1 FROM property_owners WHERE organization_id=$1 AND property_id=$2 AND owner_user_id=$3 LIMIT 1',[orgId,propertyId,req.auth.userId]);
    return r.rowCount>0;
  }
  if (req.auth.role === 'broker' || req.auth.role === 'facility_manager') {
    const propertyId=resource==='properties'?record.id:record.propertyId;
    if (!propertyId) return false;
    const r=await pool.query('SELECT 1 FROM property_assignments WHERE organization_id=$1 AND property_id=$2 AND user_id=$3 AND assignment_role=$4 LIMIT 1',[orgId,propertyId,req.auth.userId,req.auth.role]);
    return r.rowCount>0;
  }
  if (req.auth.role === 'prospective_tenant' && ['inquiries','visits'].includes(resource)) return String(record.createdByUserId||'')===String(req.auth.userId);
  if (req.auth.role === 'active_tenant' && resource==='maintenance') return String(record.reportedBy||'')===String(req.auth.userId);
  return canAccessRecord(req,resource,action,record);
}

async function canManageProperty(req, propertyId) {
  if (req.auth.role === 'administrator') return true;
  if (req.auth.role === 'property_owner') {
    const r=await pool.query('SELECT 1 FROM property_owners WHERE organization_id=$1 AND property_id=$2 AND owner_user_id=$3 LIMIT 1',[req.auth.organizationId,propertyId,req.auth.userId]); return r.rowCount>0;
  }
  if (req.auth.role === 'broker' || req.auth.role === 'facility_manager') {
    const r=await pool.query('SELECT 1 FROM property_assignments WHERE organization_id=$1 AND property_id=$2 AND user_id=$3 AND assignment_role=$4 LIMIT 1',[req.auth.organizationId,propertyId,req.auth.userId,req.auth.role]); return r.rowCount>0;
  }
  return false;
}

function createPostgresResourceRouter(resource) {
  const router=express.Router(); const schema=schemas[resource];
  const read=(req,res,next)=>PUBLIC.has(resource)&&req.method==='GET'?next():authenticate(req,res,next);
  const write=(req,res,next)=>authenticate(req,res,next);
  const error=(res,req,e)=>res.status(e.status||500).json({success:false,error:{code:e.code||'INTERNAL_ERROR',message:e.status?e.message:'The request could not be completed.'},requestId:req.requestId});
  router.get('/',read,async(req,res)=>{try{
    const page=Math.max(1,parseInt(req.query.page,10)||1),limit=Math.min(100,Math.max(1,parseInt(req.query.limit,10)||20));
    const filters={}; for(const k of ['city','status','propertyId','leaseId','q'])if(typeof req.query[k]==='string')filters[k]=req.query[k];
    let records=await repo.list(resource,req,filters);
    if(req.auth) { const allowed=[]; for(const record of records) if(await canAccessPostgres(req,resource,'read',record)) allowed.push(record); records=allowed; }
    if(filters.q){const q=filters.q.toLowerCase();records=records.filter(x=>Object.values(x).some(v=>String(v??'').toLowerCase().includes(q)));}
    const total=records.length;res.json({success:true,data:records.slice((page-1)*limit,page*limit),pagination:{page,limit,total,totalPages:Math.ceil(total/limit)},requestId:req.requestId});
  }catch(e){error(res,req,e);}});
  router.get('/:id',read,async(req,res)=>{try{const record=await repo.find(resource,req.params.id,req);if(!record)return res.status(404).json({success:false,error:{code:'RESOURCE_NOT_FOUND',message:`${resource} record not found.`},requestId:req.requestId});if(req.auth&&!await canAccessPostgres(req,resource,'read',record))return forbidden(res,req);res.json({success:true,data:record,requestId:req.requestId});}catch(e){error(res,req,e);}});
  router.post('/',write,async(req,res)=>{try{
    const parsed=schema.safeParse(req.body);if(!parsed.success)return res.status(400).json({success:false,error:{code:'VALIDATION_ERROR',message:'Request validation failed.',details:parsed.error.issues.map(i=>({field:i.path.join('.'),message:i.message}))},requestId:req.requestId});
    const role=req.auth.role;const allowed={prospective_tenant:['inquiries','visits','applications'],active_tenant:['maintenance'],property_owner:['properties','units','listings','maintenance'],broker:['listings','inquiries','visits','applications','maintenance'],facility_manager:['maintenance'],administrator:Object.keys(schemas)};
    if(!allowed[role]?.includes(resource))return forbidden(res,req);
    if(resource!=='properties' && parsed.data.propertyId && !await canManageProperty(req,parsed.data.propertyId) && !['prospective_tenant','active_tenant'].includes(role))return forbidden(res,req,'You are not assigned to this property.');
    const record=await repo.create(resource,parsed.data,req);res.status(201).json({success:true,data:record,requestId:req.requestId});
  }catch(e){error(res,req,e);}});
  router.patch('/:id',write,async(req,res)=>{try{
    const existing=await repo.find(resource,req.params.id,req);if(!existing)return res.status(404).json({success:false,error:{code:'RESOURCE_NOT_FOUND',message:`${resource} record not found.`},requestId:req.requestId});
    if(!await canAccessPostgres(req,resource,'update',existing))return forbidden(res,req,'You cannot update this resource.');
    const parsed=schema.safeParse({...existing,...req.body});if(!parsed.success)return res.status(400).json({success:false,error:{code:'VALIDATION_ERROR',message:'Updated record validation failed.',details:parsed.error.issues.map(i=>({field:i.path.join('.'),message:i.message}))},requestId:req.requestId});
    const record=await repo.update(resource,req.params.id,parsed.data,req);if(!record)return res.status(404).json({success:false,error:{code:'RESOURCE_NOT_FOUND',message:`${resource} record not found.`},requestId:req.requestId});res.json({success:true,data:record,requestId:req.requestId});
  }catch(e){error(res,req,e);}});
  router.delete('/:id',write,async(req,res)=>{try{const existing=await repo.find(resource,req.params.id,req);if(!existing)return res.status(404).json({success:false,error:{code:'RESOURCE_NOT_FOUND',message:`${resource} record not found.`},requestId:req.requestId});if(!await canAccessPostgres(req,resource,'delete',existing))return forbidden(res,req);const removed=await repo.remove(resource,req.params.id,req);if(!removed)return res.status(404).json({success:false,error:{code:'RESOURCE_NOT_FOUND',message:`${resource} record not found.`},requestId:req.requestId});res.json({success:true,data:{id:removed.id,deleted:true},requestId:req.requestId});}catch(e){error(res,req,e);}});
  return router;
}
module.exports={createPostgresResourceRouter};
