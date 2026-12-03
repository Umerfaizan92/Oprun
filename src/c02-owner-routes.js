import { resolveC02ServiceLink } from './c02-service-link.js';
import { hasStockSites, installStockSites, stockSiteFor, stockSites } from './stock-sites.js';
import { C02_SCHEMA_VERSION } from './c02-schema.js';
import { z } from 'zod';
import { executeC02Command, C02BusinessConflict } from './c02-commands.js';
import { countC02Stock, enrollC02Stock, isC02StockEnrolled, mutateC02ProductLine, readC02Stock } from './c02-stock.js';
import { bindC02ServiceBooking, cancelC02Remainder, confirmC02Order, createC02Draft, linkC02Correction, recordC02ServiceFulfilment } from './c02-commercial.js';
import { createC02ProductAnchor } from './c02-billing-anchor.js';
import { executeC02Remedy, REMEDY_MIGRATION_ACTOR } from './c02-remedy.js';

const id = z.string().min(1).max(128);
const quantity = z.string().min(1).max(16);
const stockInput = z.discriminatedUnion('action', [
  z.object({action:z.literal('enroll'),unit:z.string().min(1).max(80),quantumAtoms:z.number().int().min(1).max(1000000)}).strict(),
  z.object({action:z.enum(['observe','recount']),quantity}).strict(),
  z.object({action:z.literal('release'),lineId:id,expectedRevision:z.number().int().positive(),quantity}).strict(),
]);

const revision = z.number().int().positive();
const attribution = z.object({revision,activityId:id,packId:id,locationOrdinal:z.number().int().min(0).optional()}).strict();
const commercialInput = z.discriminatedUnion('action', [
  z.object({action:z.literal('link_correction'),orderId:id, replacementId:id, expectedRevision:revision,
    replacementRevision:revision, reason:z.string().trim().min(1).max(500),
    mappings:z.array(z.object({originalLineId:id,replacementLineId:id,atoms:z.number().int().min(1).max(10000000000000)}).strict()).min(1).max(100)}).strict(),
  z.object({action:z.literal('draft'),quoteId:id,quoteRevision:revision}).strict(),
  z.object({action:z.literal('confirm'),orderId:id,expectedRevision:revision,quoteRevision:revision,
    bindings:z.array(z.object({lineId:id,itemId:id.optional(),kind:z.enum(['product','service']),attribution}).strict()).min(1).max(100)}).strict(),
  z.object({action:z.literal('anchor'),orderId:id,expectedRevision:revision}).strict(),
  z.object({action:z.literal('bind_service'),orderId:id,expectedRevision:revision,bookingId:id}).strict(),
  z.object({action:z.literal('cancel_remainder'),orderId:id,lineId:id.optional(),expectedRevision:revision}).strict(),
  z.object({action:z.literal('fulfil_service'),lineId:id,expectedRevision:revision}).strict(),
  z.object({action:z.enum(['hold','release','fulfil_product','cancel']),lineId:id,expectedRevision:revision,quantity}).strict(),
]);

export function installC02OwnerRoutes(app, { db, requireSaasUser, requireSaasRole, authorizeC02Owner }) {
  const scope = req => ({organisationId:req.saas.organisation_id,actorId:req.saas.user_id,key:req.get('Idempotency-Key')});
  const phase = req => req.saas.role === 'owner' && db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_schema'").get() &&
    db.prepare('SELECT version FROM c02_schema WHERE component=?').pluck().get('c02') === C02_SCHEMA_VERSION;
  const owner = [requireSaasUser,requireSaasRole('owner')];
  const quoteGuidance = {
    accepted_without_issue:'This quotation was accepted without formal issuance. To continue, create and issue a new quotation and obtain fresh acceptance.',
    already_booked:'This quotation is already booked. Review the existing booking and its billing in Finance.',
    expired:'This quotation has expired. Review its validity and obtain acceptance of a newly issued quotation.',
    superseded:'Open the latest quotation revision and review its issue and acceptance history.',
    withdrawn:'This quotation is no longer available. Review its history before issuing a replacement.',
  };
  const send = (res,{status,body}) => res.status(status).json({
    ok:status<300,...body,
    ...({
      C02_IND03_LEGACY_POOL_REQUIRES_RECONCILIATION:{error:'This item has stock or order history and needs reconciliation before it can be assigned a location.'},
      C02_IND03_TARGET_UNAVAILABLE:{error:'Choose two different locations with the same SKU, unit and quantity increment.'},
      C02_IND03_COST_REVIEW_REQUIRED:{error:'The recorded unit costs differ. Resolve the cost difference before transferring.'},
      C02_IND03_POOL_ALREADY_BOUND:{error:'This item or location SKU is already assigned.'},
      C02_STOCK_UNAVAILABLE:{error:'There is insufficient unreserved stock in the chosen pool.'},
      C02_STOCK_RECONCILIATION_REQUIRED:{error:'Resolve the stock discrepancy before moving stock.'},
    }[body.code] || {}),
    ...(body.code === 'C02_QUOTE_REVIEW_REQUIRED' && {
      error:quoteGuidance[body.reason] ?? 'Review the quotation’s issue and acceptance evidence in Finance.',
    }),
    ...(body.code === 'C02_CORRECTION_UNISSUED_INVOICE' && {
      error:'An affected order has an unissued consolidated invoice. Issue it first or abandon the draft. If it is already approved and cannot be issued, withdraw approval before abandoning it.',
    }),
    ...(body.code === 'C02_BILLING_ANCHOR_REVIEW' && {
      error:'Review this order’s billing work order before recording delivery. Previously delivered orders without a billing work order require Finance review.',
    }),
  });
  const missing = res=>send(res,{status:404,body:{code:'C02_TARGET_UNAVAILABLE'}});
  const itemExists = (org,itemId)=> Boolean(db.prepare('SELECT 1 FROM stock_items WHERE organisation_id=? AND id=? AND active=1').get(org,itemId));

  const sitesPath='/api/saas/stock/locations';
  app.get(sitesPath,...owner,(req,res)=>{
    const identity=scope(req);
    const result=db.transaction(()=>{
      if (!phase(req) || !authorizeC02Owner(req,{...identity,role:'owner'},'stock','read')) return null;
      return hasStockSites(db) ? stockSites(db).list(identity.organisationId) : {sites:[],pools:[]};
    })();
    return result ? send(res,{status:200,body:result}) : missing(res);
  });
  app.post(sitesPath,...owner,(req,res)=>{
    if (!phase(req)) return missing(res);
    const identity=scope(req);
    if (!authorizeC02Owner(req,{...identity,role:'owner'},'stock','edit')) return missing(res);
    if (!hasStockSites(db)) installStockSites(db);
    return send(res,stockSites(db).command(identity,req.body,context=>authorizeC02Owner(req,context,'stock','edit')));
  });

  app.post('/api/saas/stock/items/:id/operations', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    const parsed=stockInput.safeParse(req.body);
    if (!parsed.success) return send(res,{status:400,body:{code:'C02_INVALID_COMMAND'}});
    const identity=scope(req), org=identity.organisationId, itemId=req.params.id;
    const payload={...parsed.data,itemId};
    const kinds={enroll:'stock_move',observe:'stock_count',recount:'reconcile_stock',release:'release'};
    const kind=kinds[payload.action];
    const result=executeC02Command(db,{...identity,kind,payload},{
      authorize(context) {
        if (!authorizeC02Owner(req,context,'stock','edit') || !itemExists(org,itemId)) return false;
        if (payload.action==='enroll') return true;
        if (!isC02StockEnrolled(db,org,itemId)) return false;
        return payload.action!=='release' ||
          Boolean(db.prepare('SELECT 1 FROM c02_lines WHERE organisation_id=? AND id=? AND stock_item_id=?').get(org,payload.lineId,itemId));
      },
      apply(context) {
        if (payload.action==='enroll') return enrollC02Stock(db,context,payload);
        if (payload.action==='release') return mutateC02ProductLine(db,context,kind,payload);
        return countC02Stock(db,context,kind,payload);
      },
    });
    return send(res,result);
  });
  app.get('/api/saas/stock/items/:id/operations', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    const identity=scope(req), org=identity.organisationId, itemId=req.params.id;
    const view=db.transaction(()=>{
      if (!authorizeC02Owner(req,{...identity,role:'owner'},'stock','read') ||
          !itemExists(org,itemId) || !isC02StockEnrolled(db,org,itemId)) return null;
      const stock=readC02Stock(db,org,itemId);
      const commitments=db.prepare(`SELECT l.id AS line_id,o.id AS order_id,o.revision,r.held_atoms
        FROM c02_reservations r JOIN c02_lines l ON l.organisation_id=r.organisation_id AND l.id=r.line_id
        JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
        WHERE r.organisation_id=? AND r.item_id=? AND r.held_atoms>0 ORDER BY o.id,l.id`).all(org,itemId);
      return { stock,commitments,location:stockSiteFor(db,org,itemId) };
    });
    try {
      const result=view();
      return result ? send(res,{status:200,body:result}) : missing(res);
    } catch (error) {
      if (!(error instanceof C02BusinessConflict)) throw error;
      return send(res,{status:409,body:{code:error.code}});
    }
  });
  app.post('/api/saas/pipeline/commercial-operations', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    const parsed=commercialInput.safeParse(req.body);
    if (!parsed.success) return send(res,{status:400,body:{code:'C02_INVALID_COMMAND'}});
    const identity=scope(req), org=identity.organisationId, payload=parsed.data;
    const authority=context=>authorizeC02Owner(req,context,'jobs','edit') &&
      authorizeC02Owner(req,context,'finance','read');
    if (payload.action==='anchor') return send(res,createC02ProductAnchor(db,identity,payload,authority));
    const kind=['draft','confirm','bind_service'].includes(payload.action) ? 'confirm' : payload.action === 'cancel_remainder' ? 'cancel' : payload.action;
    return send(res,executeC02Command(db,{...identity,kind,payload},{
      authorize(context) {
        if (!authority(context)) return false;
        const editsStock = payload.bindings?.some(binding => binding.kind === 'product') ||
          ['hold','release','fulfil_product','cancel'].includes(payload.action) ||
          (payload.action === 'cancel_remainder' && !payload.lineId && db.prepare(
            "SELECT 1 FROM c02_lines WHERE organisation_id=? AND order_id=? AND kind='product'").get(org,payload.orderId));
        if (editsStock && !authorizeC02Owner(req,context,'stock','edit')) return false;
        if (payload.quoteId && payload.action==='draft') return Boolean(db.prepare('SELECT 1 FROM tenant_documents WHERE organisation_id=? AND id=?').get(org,payload.quoteId));
        if (payload.action==='link_correction') return Boolean(db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND id=?').get(org,payload.replacementId) &&
          db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND id=?').get(org,payload.orderId));
        if (payload.orderId) return Boolean(db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND id=?').get(org,payload.orderId));
        return Boolean(db.prepare('SELECT 1 FROM c02_lines WHERE organisation_id=? AND id=?').get(org,payload.lineId));
      },
      apply(context) {
        if (payload.action==='link_correction') return linkC02Correction(db,context,payload);
        if (payload.action==='draft') return createC02Draft(db,context,payload);
        if (payload.action==='confirm') return confirmC02Order(db,context,payload);
        if (payload.action==='bind_service') return bindC02ServiceBooking(db,context,payload);
        if (payload.action==='cancel_remainder') return cancelC02Remainder(db,context,payload);
        if (payload.action==='fulfil_service') return recordC02ServiceFulfilment(db,context,payload);
        return mutateC02ProductLine(db,context,kind,payload);
      },
    }));
  });
  app.get('/api/saas/pipeline/commercial-orders/:id', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    const identity=scope(req),org=identity.organisationId;
    const result=db.transaction(()=>{
      if (!authorizeC02Owner(req,{...identity,role:'owner'},'jobs','read')) return null;
      const order=db.prepare(`SELECT id,quote_id,booking_id,billing_job_id,billing_anchor_kind,state,revision
        FROM c02_orders WHERE organisation_id=? AND id=?`).get(org,req.params.id);
      if (!order) return null;
      const canReadStock=authorizeC02Owner(req,{...identity,role:'owner'},'stock','read');
      const lines=db.prepare(`SELECT l.stock_item_id,l.id,l.position,l.kind,l.description,l.qty_atoms,l.cancelled_atoms,l.unit,l.approved_revision,l.unit_cents,l.discount_cents,l.currency,
        COALESCE(r.held_atoms,0) held_atoms,COALESCE((SELECT SUM(f.qty_atoms) FROM c02_fulfilments f
          WHERE f.organisation_id=l.organisation_id AND f.line_id=l.id),0) fulfilled_atoms
        FROM c02_lines l LEFT JOIN c02_reservations r ON r.organisation_id=l.organisation_id AND r.line_id=l.id
        WHERE l.organisation_id=? AND l.order_id=? ORDER BY l.position`).all(org,order.id).map(({stock_item_id,...line})=>({
          ...line,...(canReadStock && stock_item_id && {stock_location:stockSiteFor(db,org,stock_item_id)}),
        }));
      const hasUnanchoredDelivery = !order.billing_job_id && lines.some(line => line.kind === 'product' && line.fulfilled_atoms > 0);
      const cases = db.prepare(`SELECT id,state,revision FROM c02_remedy_cases
        WHERE organisation_id=? AND order_id=? ORDER BY created_at,id`).all(org,order.id);
      const bookings=db.prepare(`SELECT b.id,b.title,j.start_at FROM c02_orders o
        JOIN tenant_documents b ON b.organisation_id=o.organisation_id AND b.kind='booking'
          AND b.source_id=o.quote_id AND b.customer_id=o.customer_id AND b.status<>'cancelled'
        JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=b.work_order_id AND j.customer_id=o.customer_id
        WHERE o.organisation_id=? AND o.id=? AND o.billing_job_id IS NULL
          AND j.product_order_id IS NULL AND j.start_at IS NOT NULL AND j.status<>'cancelled'
          AND NOT EXISTS(SELECT 1 FROM c02_orders bound WHERE bound.organisation_id=o.organisation_id AND bound.billing_job_id=j.id)
        ORDER BY j.start_at,b.id`).all(org,order.id).filter(b=>resolveC02ServiceLink(db,org,order.id,b.id));
      const correction=db.prepare(`SELECT original_order_id,replacement_order_id,recorded_at FROM c02_order_corrections
        WHERE organisation_id=? AND (original_order_id=? OR replacement_order_id=?)`).all(org,order.id,order.id);
      const replacementOptions = ['cancelled','partially_fulfilled_remainder_cancelled'].includes(order.state) &&
          !correction.some(link=>link.original_order_id===order.id)
        ? db.prepare(`SELECT r.id,r.revision,q.title FROM c02_orders o JOIN c02_orders r
            ON r.organisation_id=o.organisation_id AND r.customer_id=o.customer_id AND r.confirmed_at>o.confirmed_at
            JOIN tenant_documents q ON q.organisation_id=r.organisation_id AND q.id=r.quote_id
            WHERE o.organisation_id=? AND o.id=? AND r.quote_id<>o.quote_id AND r.state IN ('confirmed','reserved')
              AND NOT EXISTS(SELECT 1 FROM c02_order_corrections c WHERE c.organisation_id=r.organisation_id AND c.replacement_order_id=r.id)
              AND NOT EXISTS(SELECT 1 FROM c02_invoice_links i WHERE i.organisation_id=r.organisation_id AND i.order_id=r.id)
            ORDER BY r.confirmed_at DESC LIMIT 100`).all(org,order.id) : [];
      const serviceJob=order.billing_anchor_kind==='service' ? resolveC02ServiceLink(db,org,order.id) : null;
      return { order,lines,cases,bookings,service_job:serviceJob,correction,replacement_options:replacementOptions,...(hasUnanchoredDelivery && { billing_status:'billing_anchor_review' }) };
    })();
    return result ? send(res,{status:200,body:result}) : missing(res);
  });
  app.post('/api/saas/stock/remedy-cases', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    return send(res,executeC02Remedy(db,scope(req),req.body,context=>authorizeC02Owner(req,context,'stock','edit')));
  });
  app.get('/api/saas/stock/remedy-cases/:id', ...owner, (req,res)=>{
    if (!phase(req)) return missing(res);
    const identity=scope(req);
    const result=db.transaction(()=>{
      if (!authorizeC02Owner(req,{...identity,role:'owner'},'stock','read')) return null;
      const key=[identity.organisationId,req.params.id];
      const record=db.prepare(`SELECT id,order_id,line_id,reported_defect,requested_outcome,private_notes,state,safety_concern,revision
        FROM c02_remedy_cases WHERE organisation_id=? AND id=?`).get(...key);
      if (!record) return null;
      const history=db.prepare(`SELECT h.revision,h.recorded_by,h.recorded_at,h.reported_defect,h.requested_outcome,h.private_notes,u.full_name AS actor_name
        FROM c02_remedy_revisions h LEFT JOIN memberships m
          ON m.organisation_id=h.organisation_id AND m.user_id=h.recorded_by AND m.status='active'
        LEFT JOIN users u ON u.id=m.user_id
        WHERE h.organisation_id=? AND h.case_id=? ORDER BY h.revision`).all(...key)
        .map(row=>({...row, source:row.recorded_by===REMEDY_MIGRATION_ACTOR?'migration':'authored'}));
      return {case:record,history,earlier_history_unavailable:history[0]?.source==='migration' && history[0].revision>1};
    })();
    if (!result) return missing(res);
    res.set('Cache-Control','no-store');
    return send(res,{status:200,body:result});
  });
}
