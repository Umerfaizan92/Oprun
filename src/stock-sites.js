// Location metadata over the existing C02 stock ledger.
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {verifyC02Schema} from './c02-schema.js';
import {C02BusinessConflict,executeC02Command} from './c02-commands.js';
import {readC02Stock} from './c02-stock.js';
import {atomsToLegacyQuantity,parseQuantityAtoms,sumQuantityAtoms} from './c02-quantity.js';

const uuid=z.uuid();
const input=z.discriminatedUnion('action',[
  z.object({action:z.literal('approve_site'),label:z.string().trim().min(1).max(80),
    type:z.enum(['warehouse','retail','workshop','distribution','vehicle','other'])}).strict(),
  z.object({action:z.literal('bind_empty_pool'),item:uuid,site:uuid}).strict(),
  z.object({action:z.literal('transfer'),from:uuid,to:uuid,quantity:z.string().max(15),reason:z.string().trim().min(1).max(160)}).strict()
]);
const refuse=code=>{throw new C02BusinessConflict(code);};

export const hasStockSites = db => Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='ind03_sites'").get());

export function stockSiteFor(db, org, item) {
  return hasStockSites(db) ? db.prepare(`SELECT s.id,s.label,s.type FROM ind03_pools p JOIN ind03_sites s
    ON s.org=p.org AND s.id=p.site WHERE p.org=? AND p.item=?`).get(org,item) ?? null : null;
}

export function installStockSites(db) {
  db.transaction(()=>{
    if (hasStockSites(db)) return;
    if (verifyC02Schema(db)!==7) throw new Error('An exact C02 v7 schema is required');
    db.exec(`
      CREATE TABLE ind03_sites(org TEXT NOT NULL,id TEXT NOT NULL,label TEXT NOT NULL,type TEXT NOT NULL,
        actor TEXT NOT NULL,approved_at TEXT NOT NULL,PRIMARY KEY(org,id),FOREIGN KEY(org) REFERENCES organisations(id));
      CREATE TABLE ind03_pools(org TEXT NOT NULL,item TEXT NOT NULL,site TEXT NOT NULL,sku TEXT NOT NULL,
        actor TEXT NOT NULL,bound_at TEXT NOT NULL,PRIMARY KEY(org,item),UNIQUE(org,site,sku),
        FOREIGN KEY(org,site) REFERENCES ind03_sites(org,id),
        FOREIGN KEY(org,item) REFERENCES c02_stock_profiles(organisation_id,item_id));
      CREATE TABLE ind03_transfers(org TEXT NOT NULL,id TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,
        source_move TEXT NOT NULL,destination_move TEXT NOT NULL,atoms INTEGER NOT NULL,reason TEXT NOT NULL,
        actor TEXT NOT NULL,recorded_at TEXT NOT NULL,PRIMARY KEY(org,id),UNIQUE(org,source_move),UNIQUE(org,destination_move),
        FOREIGN KEY(org,source) REFERENCES ind03_pools(org,item),
        FOREIGN KEY(org,destination) REFERENCES ind03_pools(org,item),
        FOREIGN KEY(org,source_move) REFERENCES stock_moves(organisation_id,id),
        FOREIGN KEY(org,destination_move) REFERENCES stock_moves(organisation_id,id));
    `);
    for(const [table,match] of [
      ['ind03_sites','id=NEW.id'],['ind03_pools','(item=NEW.item OR (site=NEW.site AND sku=NEW.sku))'],['ind03_transfers','id=NEW.id']
    ]) {
      for(const operation of ['UPDATE','DELETE','INSERT']) {
        const condition=operation==='INSERT'? `WHEN EXISTS(SELECT 1 FROM ${table} WHERE org=NEW.org AND ${match})`:'';
        db.exec(`CREATE TRIGGER ${table}_${operation} BEFORE ${operation} ON ${table} ${condition}
          BEGIN SELECT RAISE(ABORT,'Stock location history is immutable'); END`);
      }
    }
    for(const operation of ['UPDATE','DELETE','INSERT']) {
      const row=operation==='INSERT'?'NEW':'OLD';
      db.exec(`CREATE TRIGGER ind03_movement_${operation} BEFORE ${operation} ON stock_moves
        WHEN EXISTS(SELECT 1 FROM ind03_transfers WHERE org=${row}.organisation_id
          AND (source_move=${row}.id OR destination_move=${row}.id))
        BEGIN SELECT RAISE(ABORT,'Transfer movement history is immutable'); END`);
    }
  }).immediate();
}

export function stockSites(db) {
  const owner=db.prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id AND u.status='active'
    WHERE m.organisation_id=? AND m.user_id=? AND m.status='active' AND m.role='owner'`);
  const item=db.prepare(`SELECT s.id,s.sku,s.cost_cents,s.unit,p.quantum_atoms,p.unit enrolled_unit
    FROM stock_items s JOIN c02_stock_profiles p ON p.organisation_id=s.organisation_id AND p.item_id=s.id
    WHERE s.organisation_id=? AND s.id=? AND s.active=1`);
  const site=db.prepare('SELECT id FROM ind03_sites WHERE org=? AND id=?');
  const pool=db.prepare('SELECT site,sku FROM ind03_pools WHERE org=? AND item=?');
  const move=db.prepare(`INSERT INTO stock_moves
    (id,organisation_id,item_id,kind,qty,unit_cost_cents,work_order_id,note,created_by_user_id,created_at)
    VALUES (?,?,?,'adjust',?,?,NULL,?,?,?)`);
  const view=db.transaction((org,actor,id)=>{
    if(!owner.get(org,actor)||!site.get(org,id)) return null;
    return db.prepare('SELECT item,sku FROM ind03_pools WHERE org=? AND site=? ORDER BY sku,item').all(org,id)
      .map(row=>({sku:row.sku,...readC02Stock(db,org,row.item)}));
  });
  const aggregate=db.transaction((org,actor,sku)=>{
    if(!owner.get(org,actor)) return null;
    const pools=db.prepare('SELECT item FROM ind03_pools WHERE org=? AND sku=? ORDER BY site').all(org,sku);
    if(!pools.length) return null;
    const items=pools.map(row=>item.get(org,row.item));
    if(items.some(row=>!row || row.sku!==sku || row.unit!==items[0].unit)) return null;
    const snapshots=items.map(row=>readC02Stock(db,org,row.id));
    const total=key=>String(sumQuantityAtoms(snapshots.map(row=>BigInt(row[key]))));
    return {sku,pool_count:pools.length,ledger_atoms:total('ledger_atoms'),held_atoms:total('held_atoms'),
      available_atoms:snapshots.some(row=>row.available_atoms===null)?null:total('available_atoms')};
  });
  return {
    list(org) {
      const sites=db.prepare('SELECT id,label,type FROM ind03_sites WHERE org=? ORDER BY label,id').all(org);
      const pools=db.prepare(`SELECT p.site,p.item,p.sku,s.name,s.unit FROM ind03_pools p JOIN stock_items s
        ON s.organisation_id=p.org AND s.id=p.item WHERE p.org=? AND s.active=1 ORDER BY s.name,p.item`).all(org);
      return {sites,pools};
    },
    aggregate:(...args)=>aggregate(...args),
    view:(...args)=>view(...args),
    command({organisationId,actorId,key},untrusted,authorize=()=>true) {
      const parsed=input.safeParse(untrusted);
      if(!parsed.success) return {status:400,body:{code:'IND03_INVALID_COMMAND'}};
      const payload=parsed.data;
      return executeC02Command(db,{organisationId,actorId,kind:'stock_move',key,payload:{
        namespace:'ind03-location',...payload
      }},{
        authorize:context=>Boolean(owner.get(organisationId,actorId)) && authorize(context),
        apply({organisationId:org,actorId:actor}) {
          const now=new Date().toISOString(),id=randomUUID();
          const effect=(entityId,body)=>({status:201,body,audit:{entityType:'stock_location',entityId,
            details:{operation:payload.action,...body}}});
          if(payload.action==='approve_site') {
            db.prepare('INSERT INTO ind03_sites VALUES (?,?,?,?,?,?)').run(org,id,payload.label,payload.type,actor,now);
            return effect(id,{site_id:id});
          }
          if(payload.action==='bind_empty_pool') {
            const stock=item.get(org,payload.item);
            if(!site.get(org,payload.site)||!stock?.sku||stock.unit!==stock.enrolled_unit) refuse('C02_IND03_TARGET_UNAVAILABLE');
            if(pool.get(org,stock.id)||db.prepare('SELECT 1 FROM ind03_pools WHERE org=? AND site=? AND sku=?').get(org,payload.site,stock.sku))
              refuse('C02_IND03_POOL_ALREADY_BOUND');
            if(db.prepare('SELECT 1 FROM stock_moves WHERE organisation_id=? AND item_id=?').get(org,stock.id)||
               db.prepare('SELECT 1 FROM c02_lines WHERE organisation_id=? AND stock_item_id=?').get(org,stock.id)||
               db.prepare('SELECT 1 FROM c02_reservations WHERE organisation_id=? AND item_id=?').get(org,stock.id)||
               db.prepare('SELECT 1 FROM c02_stock_counts WHERE organisation_id=? AND item_id=?').get(org,stock.id))
              refuse('C02_IND03_LEGACY_POOL_REQUIRES_RECONCILIATION');
            db.prepare('INSERT INTO ind03_pools VALUES (?,?,?,?,?,?)').run(org,stock.id,payload.site,stock.sku,actor,now);
            return effect(payload.site,{site_id:payload.site,item_id:stock.id});
          }
          const from=item.get(org,payload.from),to=item.get(org,payload.to);
          const source=pool.get(org,payload.from),destination=pool.get(org,payload.to);
          if(!from||!to||!source||!destination||source.site===destination.site||
              source.sku!==destination.sku||from.sku!==source.sku||to.sku!==destination.sku||
              from.unit!==to.unit||from.quantum_atoms!==to.quantum_atoms) refuse('C02_IND03_TARGET_UNAVAILABLE');
          if(from.cost_cents!==to.cost_cents) refuse('C02_IND03_COST_REVIEW_REQUIRED');
          const left=readC02Stock(db,org,from.id),right=readC02Stock(db,org,to.id);
          if(left.available_atoms===null||right.available_atoms===null) refuse('C02_STOCK_RECONCILIATION_REQUIRED');
          let atoms;
          try {
            atoms=parseQuantityAtoms(payload.quantity,{quantum:BigInt(from.quantum_atoms)});
            sumQuantityAtoms([BigInt(left.ledger_atoms),-atoms]);
            sumQuantityAtoms([BigInt(right.ledger_atoms),atoms]);
          } catch(error) {
            if(!(error instanceof RangeError)) throw error;
            return refuse('C02_INVALID_QUANTITY');
          }
          if(atoms>BigInt(left.available_atoms)) refuse('C02_STOCK_UNAVAILABLE');
          const debit=randomUUID(),credit=randomUUID();
          move.run(debit,org,from.id,atomsToLegacyQuantity(-atoms),from.cost_cents,'Transfer '+id,actor,now);
          move.run(credit,org,to.id,atomsToLegacyQuantity(atoms),to.cost_cents,'Transfer '+id,actor,now);
          db.prepare('INSERT INTO ind03_transfers VALUES (?,?,?,?,?,?,?,?,?,?)')
            .run(org,id,from.id,to.id,debit,credit,atoms,payload.reason,actor,now);
          return effect(id,{transfer_id:id,source_site:source.site,destination_site:destination.site,quantity_atoms:String(atoms)});
        }
      });
    }
  };
}
