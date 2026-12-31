// Runs explicit engineering selections and emits a commit-bound receipt.
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, closeSync, constants, ftruncateSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, statfsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { createRequire } from 'node:module';
import { checkSelection, createEvidence, runQualification } from './qualification/runner.mjs';

const profiles = {
  harness:['--test','scripts/engineering-harness.test.mjs','qa/programme/current-route-inventory.test.mjs'],
  contracts:['--test','--test-concurrency=1','scripts/workspace-activity-context.test.mjs',
    'scripts/c02-foundation.test.mjs','docs/programme/evidence/c108/registry-current-successor.test.mjs'],
  security:['--test','--test-concurrency=1','scripts/eng02-integration-boundaries.test.mjs',
    'scripts/eng05-corrections.test.mjs','docs/programme/evidence/sec01/sec01-current-successor.test.mjs'],
  'production-ai':['--test','--test-concurrency=1','--test-name-pattern=^PRG-05A AI ranking|^AI-01/AI-02',
    'qa/programme/prg05a-current-ai-successor.test.mjs','qa/programme/prg05a-current-ranking-successor.test.mjs'],
  live:['scripts/verify-all.mjs','--only=live'],
  'c02-v3':['--test','qa/programme/c02-v4-acceptance-v7-successor.test.mjs'],
  browser:['scripts/test-ui.mjs'],
  successors:['--test','--test-concurrency=1','qa/programme/platform-payment-qualification-successor.test.mjs',
    'scripts/platform-subscriber-settlement.test.mjs','qa/programme/c02-service-anchor-successor.test.mjs',
    'qa/programme/appearance-successor.test.mjs','qa/programme/mobile-navigation-successor.test.mjs',
    'qa/programme/workspace-context-successor.test.mjs','qa/programme/fe05-localization-successor.test.mjs'],
  full:['scripts/verify-all.mjs'],
  manifest:['scripts/verify-all.mjs','--manifest'],
};
const mode=process.argv[2];
const args=Object.hasOwn(profiles,mode)?profiles[mode]:null;
if(!args || process.argv.length!==3)throw new Error('Use harness, contracts, security, production-ai, live, c02-v3, browser, successors, full or manifest.');

const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
process.chdir(git('rev-parse','--show-toplevel'));
const receiptPath=process.env.OPRUN_RECEIPT;
if(receiptPath&&!isAbsolute(receiptPath))throw new Error('OPRUN_RECEIPT must be absolute.');
const receipt={
  commit:git('rev-parse','HEAD'), tree:git('rev-parse','HEAD^{tree}'),
  workspaceChanges:git('status','--porcelain')!=='',
  lockSha256:createHash('sha256').update(readFileSync('package-lock.json')).digest('hex'),
  node:process.version, platform:process.platform, arch:process.arch,
  profile:mode, args, started:new Date().toISOString(),
};
const receiptFd=receiptPath?openSync(receiptPath,'wx',0o600):null;
let scratch;
let phase='missing-prerequisite';
try {
  if(receiptPath&&receipt.workspaceChanges)throw new Error('Commit-bound evidence requires a clean worktree.');
  if(!['v22.22.0','v22.23.5'].includes(process.version))throw new Error('Use Node 22.22.0 or 22.23.5.');
  const selected=args[0]==='--test'?args.filter(arg=>arg.endsWith('.test.mjs')):[];
  const evidence=createEvidence(process.env.OPRUN_QUALIFICATION_DIR||realpathSync(tmpdir()));
  receipt.evidence=evidence;
  receipt.selection=mode==='successors'?'successor-only':'existing-profile';
  checkSelection(selected,selected,process.cwd());
  const require=createRequire(import.meta.url);
  require('better-sqlite3')(':memory:').close();
  const full=mode==='full'||mode==='manifest';
  const root=realpathSync(full?'/tmp':(process.env.OPRUN_TEST_SCRATCH||tmpdir()));
  const disk=statfsSync(root,{bigint:true});
  const free=disk.bavail*disk.bsize;
  const minimum=BigInt(full?512:64)*1024n*1024n;
  receipt.scratch={root,freeBytes:String(free),requiredBytes:String(minimum),filesystem:'0x'+disk.type.toString(16)};
  if(full&&(root!=='/tmp'||disk.type===0x01021994n||disk.type===0x858458f6n)){
    throw new Error('Full verification needs durable /tmp for the existing preview storage assertions.');
  }
  if(free<minimum)throw new Error(`Insufficient scratch at ${root}: ${free} bytes available, ${minimum} required.`);
  scratch=mkdtempSync(join(root,'oprun-eng-'));
  const env={
    PATH:process.env.PATH, HOME:scratch, TMPDIR:scratch,
    SUPERPRO_SKIP_DOTENV:'1', OPRUN_QUALIFICATION_DIR:evidence, ...(process.env.LITESTREAM_BIN?{LITESTREAM_BIN:process.env.LITESTREAM_BIN}:{}),
  };
  if(mode==='c02-v3'){
    const variable='OPRUN_C02_V3_TREE';
    const fixture=process.env[variable];
    const pinned='be97ef7f7571632f95c662f25c3398bdeb6dfb87';
    if(!fixture||!isAbsolute(fixture))throw new Error(`${variable} must name the absolute CP064 checkout at ${pinned}.`);
    const cwd=realpathSync(fixture);
    const fixtureGit=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
    if(fixtureGit('rev-parse','HEAD')!==pinned||fixtureGit('status','--porcelain')!==''){
      throw new Error(`${variable} must be a clean checkout of ${pinned}.`);
    }
    env[variable]=cwd;
    receipt.fixtureRevisions={[variable]:pinned};
  }
  if(mode==='browser'||mode==='successors'){
    const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
    const version=require('playwright/package.json').version;
    if(version!==lock.packages['node_modules/playwright'].version)throw new Error('Playwright differs from the lockfile. Run npm ci.');
    const core=require('playwright-core/package.json');
    if(core.version!==lock.packages['node_modules/playwright-core'].version)throw new Error('Playwright Core differs from the lockfile. Run npm ci.');
    // Resolve the actual default headless launch binary in the same environment as the test.
    if(process.env.PLAYWRIGHT_BROWSERS_PATH)env.PLAYWRIGHT_BROWSERS_PATH=process.env.PLAYWRIGHT_BROWSERS_PATH;
    const probe=spawnSync(process.execPath,['--input-type=module','-e',
      "import {chromium} from 'playwright'; const b=await chromium.launch(); try { console.log(b.version()); } finally { await b.close(); }"
    ],{env,encoding:'utf8',timeout:15000});
    if(probe.status!==0)throw new Error('Cannot launch the lockfile-pinned Chromium. Run npm exec -- playwright install chromium with the same PLAYWRIGHT_BROWSERS_PATH.',{cause:probe.error});
    receipt.browser={playwright:version,chromium:probe.stdout.trim()};
  }
  if(env.LITESTREAM_BIN){
    if(!isAbsolute(env.LITESTREAM_BIN))throw new Error('LITESTREAM_BIN must be an absolute path to the pinned binary.');
    accessSync(env.LITESTREAM_BIN,constants.X_OK);
    receipt.litestreamSha256=createHash('sha256').update(readFileSync(env.LITESTREAM_BIN)).digest('hex');
  }
  for(const key of ['PLAYWRIGHT_BROWSERS_PATH']) {
    if(process.env[key])env[key]=process.env[key];
  }
  phase='execution-error';
  const run=await runQualification({args,cwd:process.cwd(),env,evidence,selected,
    timeoutMs:full?14400000:mode==='live'?1800000:900000,
    metadata:{commit:receipt.commit,tree:receipt.tree,profile:mode}});
  receipt.outcome=run.outcome;
  receipt.exit=run.outcome==='passed'?0:run.outcome==='timeout'?124:(run.status||1);
  if(run.signal)receipt.signal=run.signal;
  receipt.result=join(evidence,'result.json');
  if(!selected.length && (full||mode==='live')) {
    process.stdout.write(readFileSync(run.stdout));
    process.stderr.write(readFileSync(run.stderr));
  }
  if(receipt.exit)console.error(`Qualification ${run.outcome}; see ${receipt.result}`);
} catch(error) {
  receipt.outcome=phase;
  receipt.error=error.message;
  receipt.exit=2;
  console.error(error.message);
} finally {
  if(scratch)rmSync(scratch,{recursive:true,force:true});
  receipt.finished=new Date().toISOString();
  receipt.endCommit=git('rev-parse','HEAD');
  receipt.endWorkspaceChanges=git('status','--porcelain')!=='';
  if(receipt.endCommit!==receipt.commit){receipt.outcome='commit-changed';receipt.exit=2;}
  if(receiptFd!==null){
    ftruncateSync(receiptFd,0);
    writeFileSync(receiptFd,JSON.stringify(receipt,null,2)+'\n');
    closeSync(receiptFd);
  }
  else console.log(JSON.stringify(receipt,null,2));
  process.exitCode=receipt.exit;
}
