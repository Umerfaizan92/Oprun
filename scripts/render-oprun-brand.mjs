import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import ffmpeg from 'ffmpeg-static';

const [output, intro, body, closing] = process.argv.slice(2);
if (!output || !intro || !body || !closing) throw new Error('Supply output directory and three narration WAVs');
const font='/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf';
const earth='saas/media/signature/earth-1440.webp';
const text=(words,size,y)=>`drawtext=fontfile=${font}:text='${words}':fontsize=${size}:fontcolor=0xffdf9f:x=(w-tw)/2:y=${y}:shadowcolor=black:shadowx=2:shadowy=2`;
const plate=(duration,zoom)=>`scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,zoompan=z='${zoom}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=${duration*24}:s=960x540:fps=24,setsar=1,format=yuv420p`;
const filters=[
  `[0:v]${plate(6,'1+on*0.0005')},${text('OPRUN',84,62)},${text('Run your world.',33,157)}[v0]`,
  '[1:v]trim=start=2:duration=13,setpts=PTS-STARTPTS,fps=24,scale=960:540:force_original_aspect_ratio=decrease,pad=960:540:(ow-iw)/2:(oh-ih)/2:color=0x090e17,setsar=1,format=yuv420p[v1]',
  `[2:v]${plate(5,'1.08-on*0.00045')},${text('OPRUN',84,78)},${text('RUN THE WORLD.',36,179)}[v2]`,
  '[v0][v1][v2]concat=n=3:v=1:a=0[outv]',
  '[3:a]aresample=48000,apad,atrim=duration=6[a0]',
  '[4:a]atempo=1.08,aresample=48000,apad,atrim=duration=13[a1]',
  '[5:a]aresample=48000,apad,atrim=duration=5[a2]',
  '[a0][a1][a2]concat=n=3:v=0:a=1[outa]',
];
const result=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-n','-i',earth,'-i','saas/media/demos/command-centre.webm','-i',earth,
  '-i',intro,'-i',body,'-i',closing,'-filter_complex',filters.join(';'),'-map','[outv]','-map','[outa]',
  '-c:v','libvpx-vp9','-b:v','0','-crf','34','-deadline','good','-cpu-used','5','-threads','2',
  '-c:a','libopus','-b:a','48k',path.join(output,'oprun-brand.webm')],{stdio:'inherit'});
if(result.status!==0) throw new Error('Brand renderer failed', {cause:result.error});
await writeFile(path.join(output,'oprun-brand.vtt'),`WEBVTT

00:00:00.000 --> 00:00:05.500
Oprun. Run your world.

00:00:06.000 --> 00:00:12.500
Manage customers, jobs and finances in one workspace.

00:00:12.500 --> 00:00:18.500
Use artificial intelligence to prepare drafts,
with the final decisions kept with people.

00:00:19.000 --> 00:00:23.500
Oprun. Run the world.
`,{flag:'wx'});
