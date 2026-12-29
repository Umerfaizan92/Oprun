import fs from "node:fs";
import os from "node:os";
import { publicFetch } from "../public-http.js";

export function createIsolatedTestTransport(origin) {
  if (process.env.NODE_ENV !== "test" || process.env.OPRUN_ISOLATION_MODE !== undefined || process.platform !== "linux" || process.getuid?.() === 0) return undefined;
  try {
    const names = Object.keys(os.networkInterfaces());
    const devices = fs.readFileSync("/proc/net/dev","utf8").split("\n").slice(2).filter(x=>x.trim());
    const caps = fs.readFileSync("/proc/self/status","utf8");
    const mount = fs.readFileSync("/proc/self/mountinfo","utf8").split("\n").some(x=>x.split(" ")[4]==="/tmp");
    if (names.length !== 1 || names[0] !== "lo" || devices.length !== 1 || !/^\s*lo:/.test(devices[0]) || !/^CapEff:\s+0+$/m.test(caps) || !mount || ![0xef53,0x58465342,0x9123683e].includes(fs.statfsSync("/tmp").type)) return undefined;
    const base = new URL(origin);
    if (base.protocol !== "http:" || base.hostname !== "127.0.0.1" || !base.port || base.username || base.password || base.href !== base.origin + "/") return undefined;
    return async (value, options = {}) => {
      const url = new URL(value);
      if (url.origin !== base.origin || url.username || url.password) return publicFetch(value,options);
      const method = options.method || "GET";
      if (!["GET","HEAD"].includes(method)) throw new Error("Invalid fixture method");
      const limit = options.maxBytes ?? 2000000;
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2000000) throw new Error("Invalid fixture response limit");
      const deadline = AbortSignal.timeout(8000);
      const signal = options.signal ? AbortSignal.any([options.signal,deadline]) : deadline;
      const response = await globalThis.fetch(url,{method,signal,redirect:"manual",headers:{"user-agent":"OprunSEOFixture/1.0",accept:options.headers?.accept || "*/*","accept-encoding":"identity"}});
      const chunks=[]; let bytes=0;
      if (response.body) {
        const reader=response.body.getReader();
        try { while(true) { const {done,value}=await reader.read(); if(done) break; bytes+=value.byteLength; if(bytes>limit) throw new Error("Fixture response exceeds limit"); chunks.push(Buffer.from(value)); } }
        finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
      }
      return {status:response.status,headers:response.headers,text:async()=>Buffer.concat(chunks).toString("utf8")};
    };
  } catch { return undefined; }
}
