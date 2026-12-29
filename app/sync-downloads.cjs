const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {execFileSync}=require('node:child_process')
const [dir,v]=process.argv.slice(2)
if(!/^\d+\.\d+\.\d+$/.test(v))throw Error('Invalid version')
const key=crypto.createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',
  x:Buffer.from(fs.readFileSync('app/update.pub','utf8'),'base64').toString('base64url')}})
const zip='gobro-'+v+'-win64.zip',setup='Gobro-Setup-'+v+'.exe'
const hash=b=>crypto.createHash('sha256').update(b).digest('hex')
const sums=[]
function verify(name,prefix){
  const digest=hash(fs.readFileSync(path.join(dir,name)))
  const sig=fs.readFileSync(path.join(dir,name+'.sig'))
  if(!crypto.verify(null,Buffer.from(prefix+digest),key,sig))throw Error('Invalid signature: '+name)
  sums.push([digest,name],[hash(sig),name+'.sig'])
}
verify(setup,'Gobro Setup\n'+setup+'\n')
verify(zip,'Gobro\n'+v+'\nwindows-x86_64\n')
const exe=execFileSync(process.env.PYTHON||'python3',['-c',
  'import sys,zipfile; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("gobro.exe"))',path.join(dir,zip)],{maxBuffer:256*1024*1024})
if(exe.toString('ascii',0,2)!=='MZ')throw Error('Invalid gobro.exe')
sums.push([hash(exe),'gobro.exe'])
const readme=fs.readFileSync('README.md','utf8')
const old=readme.match(/releases\/download\/v(\d+\.\d+\.\d+)\/Gobro-Setup-/)?.[1]
if(!old)throw Error('Missing README download links')
const previous=old.split('.').map(Number)
if(v.split('.').map((x,i)=>Number(x)-previous[i]).find(n=>n!==0)<0)throw Error('Refusing downgrade')
fs.writeFileSync('gobro.exe',exe)
fs.writeFileSync('SHA256SUMS.txt',sums.map(([h,n])=>h.toUpperCase()+'  '+n+'\n').join(''))
fs.writeFileSync('README.md',readme.split('\n').map(line=>line.includes('/gobro/releases/download/')?line.replaceAll(old,v):line).join('\n'))
