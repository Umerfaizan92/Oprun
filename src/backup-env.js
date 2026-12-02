// One place that decides which S3 bucket (if any) the backups use.
// BACKUP_S3_BUCKET is the primary configured bucket; AWS_S3_BUCKET is the Render fallback.
// BACKUP_DISABLED=1 remains the explicit override to disable all backup replication.
const clean = (v) => String(v ?? '').replace(/^[\s"']+|[\s"']+$/g, '');
export function backupBucket(env = process.env) {
  if (/^(1|true|yes|on)$/i.test(String(env.BACKUP_DISABLED || '').trim())) return '';
  return clean(env.BACKUP_S3_BUCKET) || (env.RENDER ? clean(env.AWS_S3_BUCKET) : '') || '';
}

// Finds the AWS keys even when they were saved under a slightly different name, and trims stray spaces or line breaks
// that often come along when a key is pasted. Only names are ever reported, never values.
const PAIRS = [
  [['AWS_ACCESS_KEY_ID'],['AWS_SECRET_ACCESS_KEY']],
  [['AWS_S3_ACCESS_KEY_ID','AWS_S3_ACCESS_KEY'],['AWS_S3_SECRET_ACCESS_KEY','AWS_S3_SECRET_KEY','AWS_S3_SECRET']],
  [['AWS_ACCESS_KEY'],['AWS_SECRET_KEY','AWS_SECRET']],
  [['S3_ACCESS_KEY_ID','S3_ACCESS_KEY'],['S3_SECRET_ACCESS_KEY','S3_SECRET_KEY','S3_SECRET']],
  [['BACKUP_S3_ACCESS_KEY_ID'],['BACKUP_S3_SECRET_ACCESS_KEY']],
];
const ID_NAMES=PAIRS.flatMap(([ids])=>ids);
const SECRET_NAMES=PAIRS.flatMap(([,secrets])=>secrets);
function activePair(env) {
  const values = names=>names.filter(name=>clean(env[name])).map(name=>({name,value:clean(env[name])}));
  let selected=null;
  for(const [idNames,secretNames] of PAIRS){
    const ids=values(idNames), secrets=values(secretNames);
    if(!ids.length&&!secrets.length)continue;
    if(!ids.length||!secrets.length||new Set(ids.map(x=>x.value)).size!==1||new Set(secrets.map(x=>x.value)).size!==1)return null;
    const next={id:ids[0],secret:secrets[0]};
    if(selected&&(selected.id.value!==next.id.value||selected.secret.value!==next.secret.value))return null;
    selected??=next;
  }
  return selected;
}
export function backupCredentials(env = process.env) {
  const pick = (names, fuzzy) => {
    for (const n of names) if (clean(env[n])) return { name: n, value: clean(env[n]) };
    const hits = Object.keys(env).filter((k) => /(AWS|S3)/i.test(k) && !/KMS|BUCKET|REGION|ENDPOINT/i.test(k) && fuzzy.test(k) && clean(env[k]));
    return hits.length === 1 ? { name: hits[0], value: clean(env[hits[0]]) } : null;
  };
  const bucket=backupBucket(env);
  const pair=bucket?activePair(env):null;
  // Preserve discovery for diagnostics without a destination. Only an active pair can be used or normalized.
  const id=bucket?pair?.id??null:pick(ID_NAMES,/ACCESS/i);
  const secret=bucket?pair?.secret??null:pick(SECRET_NAMES,/SECRET/i);
  return {id,secret,region:clean(env.AWS_REGION||env.AWS_DEFAULT_REGION||env.BACKUP_S3_REGION),bucket};
}
export function awsVariableNames(env = process.env) {
  return Object.keys(env).filter((k) => /(AWS|S3|BACKUP)/i.test(k)).sort();
}
// Writes the cleaned values back so the S3 client and Litestream both see standard names.
export function applyBackupEnv(env = process.env) {
  const c = backupCredentials(env);
  if (c.bucket && c.id && c.secret) {
    env.AWS_ACCESS_KEY_ID = c.id.value;
    env.AWS_SECRET_ACCESS_KEY = c.secret.value;
  }
  if (c.region) env.AWS_REGION = c.region;
  if (c.bucket) env.BACKUP_S3_BUCKET = c.bucket;
  return c;
}
