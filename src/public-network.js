import net from "node:net";
import dns from "node:dns/promises";
import { BlockList } from "node:net";

const blocked = new BlockList();
for (const [address, prefix] of [["0.0.0.0",8],["10.0.0.0",8],["100.64.0.0",10],["127.0.0.0",8],["169.254.0.0",16],["172.16.0.0",12],["192.0.0.0",24],["192.0.2.0",24],["192.88.99.0",24],["192.168.0.0",16],["198.18.0.0",15],["198.51.100.0",24],["203.0.113.0",24],["224.0.0.0",3]]) blocked.addSubnet(address,prefix,"ipv4");
const global6 = new BlockList();
global6.addSubnet("2000::",3,"ipv6");
for (const [address,prefix] of [["2001::",23],["2001:db8::",32],["2002::",16],["3fff::",20]]) blocked.addSubnet(address,prefix,"ipv6");

export function isPublicAddress(address) {
  if (typeof address !== "string" || address.includes("%")) return false;
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address,"ipv4");
  if (family === 6) return global6.check(address,"ipv6") && !blocked.check(address,"ipv6");
  return false;
}

export async function resolvePublicAddresses(host, lookup = dns.lookup) {
  const raw = String(host);
  const name = raw.startsWith("[") && raw.endsWith("]") ? raw.slice(1,-1) : raw;
  const family = net.isIP(name);
  const records = family ? [{address:name,family}] : await lookup(name,{all:true});
  if (!Array.isArray(records) || !records.length || !records.every(r => r.family === net.isIP(r.address) && isPublicAddress(r.address))) throw new Error("Blocked non-public network destination");
  return records;
}

export async function publicHost(host) {
  try { await resolvePublicAddresses(host); return true; } catch { return false; }
}

export async function boundedPublicHost(host, resolver = publicHost, timeoutMs = 8000) {
  const limit = Number.isFinite(timeoutMs) ? Math.max(1, Math.min(8000, timeoutMs)) : 8000;
  let timer;
  try {
    return await Promise.race([
      Promise.resolve().then(() => resolver(host)).then(Boolean, () => false),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), limit); })
    ]);
  } finally { clearTimeout(timer); }
}
