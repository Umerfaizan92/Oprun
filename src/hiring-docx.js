import { crc32, inflateRawSync } from 'node:zlib';
import { SaxesParser } from 'saxes';

// Inspect the package in memory. Reject encrypted, multipart and ZIP64 archives.
// Bound expansion even when the directory lies about the uncompressed length.
export function isDocx(data) {
  try {
    const u16 = n => data.readUInt16LE(n), u32 = n => data.readUInt32LE(n);
    const end = data.length - 22;
    if (u32(end) !== 0x06054b50 || u32(end+4) || u16(end+20)) return false;
    const count = u16(end+10), directory = u32(end+16);
    if (count > 1024 || count !== u16(end+8) || directory + u32(end+12) !== end) return false;
    let offset = directory, budget = 32 * 1024 * 1024;
    const parts = new Map();
    for (let i = 0; i < count; i++) {
      if (u32(offset) !== 0x02014b50 || u16(offset+8) & 1 || u16(offset+34)) return false;
      const method = u16(offset+10), size = u32(offset+24), packed = u32(offset+20);
      const length = u16(offset+28), local = u32(offset+42);
      const name = data.toString('utf8', offset+46, offset+46+length);
      if (!name || parts.has(name) || /(^\/|\\|\0|(?:^|\/)\.\.(?:\/|$)|vbaProject|embeddings\/)/i.test(name)) return false;
      if ((budget -= size) < 0 || ![0,8].includes(method) || u32(local) !== 0x04034b50 ||
          u16(local+6) !== u16(offset+8) || u16(local+8) !== method || u16(local+26) !== length ||
          data.toString('utf8',local+30,local+30+length) !== name) return false;
      const start = local+30+length+u16(local+28);
      if (start+packed > directory) return false;
      const raw = data.subarray(start,start+packed);
      const bytes = method ? inflateRawSync(raw,{maxOutputLength:size+1}) : raw;
      if (bytes.length !== size || crc32(bytes) !== u32(offset+16)) return false;
      parts.set(name, bytes);
      offset += 46+length+u16(offset+30)+u16(offset+32);
    }
    if (offset !== end) return false;
    function inspect(name, root, namespace, matches) {
      const xml = parts.get(name);
      if (!xml || xml.length > 8*1024*1024) return false;
      const parser = new SaxesParser({xmlns:true});
      let found = false, depth = 0;
      parser.on('doctype', () => { throw Error('DTD'); });
      parser.on('opentag', node => {
        if (!depth && (node.local !== root || node.uri !== namespace)) throw Error('Unexpected root');
        if (depth === 1 && node.uri === namespace && matches(node)) found = true;
        if (++depth > 128) throw Error('XML nesting');
      });
      parser.on('closetag', () => depth--);
      parser.write(new TextDecoder('utf-8',{fatal:true}).decode(xml)).close();
      return found;
    }
    const schema = 'http://schemas.openxmlformats.org/';
    return inspect('[Content_Types].xml','Types',schema+'package/2006/content-types',
      n => n.local === 'Override' && n.attributes.PartName?.value === '/word/document.xml' &&
        n.attributes.ContentType?.value === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml') &&
      inspect('_rels/.rels','Relationships',schema+'package/2006/relationships',
        n => n.local === 'Relationship' && n.attributes.Type?.value === schema+'officeDocument/2006/relationships/officeDocument' &&
          !n.attributes.TargetMode && /^\/?word\/document\.xml$/.test(n.attributes.Target?.value)) &&
      inspect('word/document.xml','document',schema+'wordprocessingml/2006/main',n => n.local === 'body');
  } catch { return false; }
}
