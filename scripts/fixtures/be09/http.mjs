import express from 'express';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createPasskeyFixture} from '../be08/passkeys.mjs';

const digest = value => createHash('sha256').update(value).digest();
const opaque = () => randomBytes(32).toString('base64url');
const cookie = (req,name) => {
  const found=(req.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));
  return found.length===1 ? found[0].slice(name.length+1) : null;
};
const safeToken = value => typeof value==='string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export function createStagingHttp(db, {origin,clock,legacyToken}) {
  if(!/^https:\/\/localhost:\d+$/.test(origin) || !safeToken(legacyToken)) throw new Error('Expected TLS loopback fixture');
  const auth=createPasskeyFixture(db,{origin,clock});
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'32kb'}));
  const options={secure:true,httpOnly:true,sameSite:'strict',path:'/'};
  const legacy=digest(legacyToken);
  let legacyEnabled=true;
  app.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(req.method==='POST') {
      const csrf=req.get('x-fixture-csrf');
      if(req.get('origin')!==origin || !req.is('application/json') ||
        !safeToken(csrf) || cookie(req,'__Host-be09-csrf')!==csrf) return res.sendStatus(403);
    }
    next();
  });
  const session = req => cookie(req,'__Host-be09-session');
  app.get('/',(req,res)=>res.type('html').send('<!doctype html><title>BE-09 isolated fixture</title>'));
  app.get('/csrf',(req,res)=>{
    const csrf=opaque();
    res.cookie('__Host-be09-csrf',csrf,options).json({csrf});
  });
  app.post('/begin',async(req,res)=>{
    const {id,purpose,bootstrap,request,revision}=req.body;
    const result=await auth.begin({id,purpose,authority:bootstrap||session(req),request,revision});
    return result ? res.json(result) : res.sendStatus(403);
  });
  app.post('/finish',async(req,res)=>{
    const {id,handle,response,bootstrap}=req.body;
    const previous=session(req);
    const result=await auth.finish({id,handle,response,authority:bootstrap||previous});
    if(!result) return res.sendStatus(403);
    if(!result.session) return res.json(result);
    if(safeToken(previous)) db.prepare('DELETE FROM human_session WHERE hash=?').run(digest(previous).toString('hex'));
    return res.cookie('__Host-be09-session',result.session,{...options,maxAge:300_000}).json({authenticated:true});
  });
  app.get('/whoami',(req,res)=>{
    const active=auth.session(session(req));
    if(!active) return res.sendStatus(401);
    const identity=db.prepare('SELECT id,realm,tenant,role FROM person WHERE id=?').get(active.person);
    return res.json(identity);
  });
  app.post('/revoke',(req,res)=>auth.revoke(req.body.credential,session(req))?res.sendStatus(204):res.sendStatus(403));
  app.post('/legacy',(req,res)=>{
    if(!legacyEnabled || !safeToken(req.body.token) || !timingSafeEqual(legacy,digest(req.body.token))) return res.sendStatus(403);
    return res.json({legacy:true});
  });
  return {app,auth,setLegacyEnabled(value){legacyEnabled=value===true;}};
}
