import fs from "node:fs";
import path from "node:path";
import {sniff} from './file-safety.js';
export function checkedMediaDirectory(root,category,org,{create=false}={}){
  if(!["studio","studio-variants"].includes(category)||typeof org!=="string"||!/^[A-Za-z0-9-]{1,128}$/.test(org))throw new Error("Invalid media directory");
  let directory=fs.realpathSync(root);
  for(const segment of [category,org]){
    directory=path.join(directory,segment);
    if(create){try{fs.mkdirSync(directory,{mode:0o700})}catch(error){if(error.code!=="EEXIST")throw error}}
    const stat=fs.lstatSync(directory);
    if(!stat.isDirectory()||stat.isSymbolicLink()||fs.realpathSync(directory)!==directory)throw new Error("Unsafe media directory");
  }
  return directory;
}
export function checkedMediaPath(root,org,name,{category="studio",size,allowEmpty=false}={}){
  if(typeof name!=="string"||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,254}$/.test(name)||name.includes("..")||path.basename(name)!==name)throw new Error("Invalid media filename");
  const directory=checkedMediaDirectory(root,category,org),file=path.join(directory,name);
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||(!allowEmpty&&stat.size<=0)||fs.realpathSync(file)!==file)throw new Error("Unsafe media file");
  if(size!==undefined&&(!Number.isSafeInteger(size)||size!==stat.size))throw new Error("Media size mismatch");
  return file;
}
export function verifyStudioMedia(file,mime){const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);const header=Buffer.alloc(4096);let n;try{const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.nlink!==1||stat.size<=0)throw Object.assign(new Error("Unsafe media source."),{status:400});n=fs.readSync(fd,header,0,header.length,0)}finally{fs.closeSync(fd)}validateStudioMediaHeader(header.subarray(0,n),mime);}
function validateStudioMediaHeader(b,mime){const family=sniff(b),expected={'image/jpeg':'jpeg','image/png':'png','image/webp':'webp','image/heic':'isobmff','image/heif':'isobmff','video/mp4':'isobmff','video/quicktime':'isobmff','video/webm':'webm','audio/webm':'webm','audio/mp4':'isobmff'}[mime];if(expected&&family===expected)return;if(mime==='video/quicktime'&&['moov','mdat','wide','free','skip'].includes(b.toString('ascii',4,8))&&b.length>=8&&b.readUInt32BE(0)>=8)return;if(mime==='audio/wav'&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WAVE')return;if(mime==='audio/mpeg'&&(b.toString('ascii',0,3)==='ID3'||(b[0]===255&&(b[1]&224)===224)))return;throw Object.assign(new Error('Source does not match its media type.'),{status:400});}

// Read and validate the same bounded file descriptor.
export function readVerifiedStudioMedia(file,mime,maxBytes){
  const unsafe=()=>Object.assign(
    new Error("Unsafe media source or unsupported size."),
    {status:400}
  );

  if(!Number.isSafeInteger(maxBytes)||maxBytes<=0||
     maxBytes>32*1048576)throw unsafe();

  const fd=fs.openSync(file,
    fs.constants.O_RDONLY|
    fs.constants.O_NOFOLLOW|
    fs.constants.O_NONBLOCK
  );

  try{
    const before=fs.fstatSync(fd,{bigint:true});

    if(!before.isFile()||before.nlink!==1n||
       before.size<=0n||before.size>BigInt(maxBytes)){
      throw unsafe();
    }

    const data=Buffer.alloc(Number(before.size));

    let offset=0;
    while(offset<data.length){
      const n=fs.readSync(fd,data,offset,
        data.length-offset,offset);
      if(!n)throw unsafe();
      offset+=n;
    }

    const after=fs.fstatSync(fd,{bigint:true});

    if(!after.isFile()||after.nlink!==1n||
       after.dev!==before.dev||after.ino!==before.ino||
       after.size!==before.size||
       after.mtimeNs!==before.mtimeNs||
       after.ctimeNs!==before.ctimeNs){
      throw unsafe();
    }

    validateStudioMediaHeader(data.subarray(0,4096),mime);
    return data;
  }finally{
    fs.closeSync(fd);
  }
}
