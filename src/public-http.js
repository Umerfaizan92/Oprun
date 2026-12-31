import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";
import { resolvePublicAddresses } from "./public-network.js";

export async function publicFetch(value, { method = "GET", headers = {}, signal, maxBytes = 2000000 } = {}) {
  const url = new URL(value);
  if (!["http:","https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid public HTTP destination");
  if (!["GET","HEAD"].includes(method)) throw new Error("Unsupported audit method");
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 2000000) throw new Error("Invalid response limit");
  const deadline = AbortSignal.timeout(8000);
  signal = signal ? AbortSignal.any([signal,deadline]) : deadline;
  signal.throwIfAborted();
  const records = await new Promise((resolve,reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener("abort",abort,{once:true});
    resolvePublicAddresses(url.hostname).then(resolve,reject).finally(() => signal.removeEventListener("abort",abort));
  });
  signal.throwIfAborted();
  const pinned = records[0];
  return new Promise((resolve,reject) => {
    const transport = url.protocol === "https:" ? https : http;
    // Connect directly to the validated numeric address. Preserve the
    // original HTTP authority and HTTPS certificate identity.
    const originalHost=url.hostname.startsWith("[") && url.hostname.endsWith("]") ? url.hostname.slice(1,-1) : url.hostname;
    const options={
      hostname:pinned.address,
      port:url.port ? Number(url.port) : undefined,
      path:url.pathname+url.search,
      method,signal,agent:false,family:pinned.family,
      autoSelectFamily:false,
      headers:{
        host:url.host,
        "user-agent":headers["user-agent"] || "OprunAudit/1.0",
        accept:headers.accept || "*/*",
        "accept-encoding":"identity"
      }
    };

    if(url.protocol==="https:"){
      options.servername=net.isIP(originalHost) ? "" : originalHost;
      options.rejectUnauthorized=true;
      options.checkServerIdentity=(_name,certificate)=>
        tls.checkServerIdentity(originalHost,certificate);
    }

    const req = transport.request(options,res => {
      const chunks=[]; let bytes=0;
      const responseHeaders=new Headers();
      res.on("error",reject);
      res.on("aborted",()=>reject(new Error("Audit response interrupted")));
      res.on("close",()=>{ if(!res.complete) reject(new Error("Incomplete audit response")); });
      try {
        for(const [key,value] of Object.entries(res.headers)) if(value !== undefined) responseHeaders.set(key,Array.isArray(value)?value.join(", "):String(value));
      } catch(error) { reject(error); res.destroy(); return; }
      const finish=() => resolve({status:res.statusCode,headers:responseHeaders,text:async()=>Buffer.concat(chunks).toString("utf8")});
      if(method==="HEAD" || (res.statusCode>=300 && res.statusCode<400 && responseHeaders.has("location"))) { finish(); res.destroy(); return; }
      if(!["","identity"].includes((responseHeaders.get("content-encoding")||"").toLowerCase())) { const error=new Error("Unsupported response encoding"); reject(error); res.destroy(); return; }
      res.on("data",chunk=>{ bytes+=chunk.length; if(bytes>maxBytes){ const error=new Error("Audit response exceeds size limit"); reject(error); res.destroy(); return; } chunks.push(chunk); });
      res.on("end",finish);
    });
    req.on("error",reject);
    req.end();
  });
}
