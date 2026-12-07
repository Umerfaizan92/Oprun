import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { workforceCandidates } from '../src/agents/workforce-candidates.js';

const [waveRoot, output] = process.argv.slice(2);
if (!waveRoot || !output) throw new Error('Supply narration WAVs and an output directory');
const durations=[5,7,7,7,8];

function seconds(wav) {
  if (wav.toString('ascii',0,4)!=='RIFF' || wav.toString('ascii',8,12)!=='WAVE') throw new Error('Invalid narration WAV');
  let rate;
  for (let offset=12; offset+8<=wav.length;) {
    const type=wav.toString('ascii',offset,offset+4);
    const length=wav.readUInt32LE(offset+4);
    if (type==='fmt ') rate=wav.readUInt32LE(offset+16);
    if (type==='data' && rate && offset+8+length<=wav.length) return length/rate;
    offset+=8+length+(length%2);
  }
  throw new Error('Missing WAV format or data');
}

for (const {id} of workforceCandidates) {
  const waves=durations.map((_,i)=>path.join(waveRoot,id+'-'+i+'.wav'));
  const mix=await Promise.all(waves.map(async (file,index)=>{
    const actual=seconds(await readFile(file));
    const duration=durations[index];
    const tempo=Math.max(1, actual/(duration-0.18));
    if (tempo>1.9) throw new Error(id+' exceeds the narration speed limit at cue '+index);
    return `[${index+1}:a]atempo=${tempo.toFixed(4)},aresample=48000,apad,atrim=duration=${duration}[a${index}]`;
  }));
  mix.push('[a0][a1][a2][a3][a4]concat=n=5:v=0:a=1[audio]');
  const result=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-n','-i',path.join('src/agents/media/intros',id+'.webm'),
    ...waves.flatMap(wave=>['-i',wave]),'-filter_complex',mix.join(';'),'-map','0:v:0','-map','[audio]',
    '-c:v','copy','-c:a','libopus','-b:a','48k',path.join(output,id+'-narrated.webm')],{stdio:'inherit'});
  if (result.status!==0) throw new Error(id+' mux failed',{cause:result.error});
  console.log(id);
}
