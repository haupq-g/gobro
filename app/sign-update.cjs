// Run on the release machine. Keep the encrypted PKCS#8 key outside the checkout.
const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const [action,key,zip]=process.argv.slice(2)
const pin=path.join(__dirname,'update.pub')
const passphrase=process.env.GOBRO_SIGN_PASSWORD
if(!passphrase||passphrase.length<16)throw Error('Set GOBRO_SIGN_PASSWORD (16+ characters)')
const raw=pub=>Buffer.from(pub.export({format:'jwk'}).x,'base64url').toString('base64')
if(action==='init'){
  if(fs.readFileSync(pin,'utf8').trim())throw Error('Already pinned')
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519')
  fs.writeFileSync(key,privateKey.export({format:'pem',type:'pkcs8',cipher:'aes-256-cbc',passphrase}),{flag:'wx',mode:0o600})
  fs.writeFileSync(pin,raw(publicKey)+'\n')
}else if(action==='sign'||action==='installer'){
  const version=fs.readFileSync(path.join(__dirname,'Cargo.toml'),'utf8').match(/^version = "(\d+\.\d+\.\d+)"$/m)[1]
  const name=path.basename(zip)
  if(action==='sign'&&name!=='gobro-'+version+'-win64.zip')throw Error('Wrong ZIP name')
  if(action==='installer'&&!/^Gobro-(Chromium-)?Setup-\d+\.\d+\.\d+\.exe$/.test(name))throw Error('Wrong installer name')
  const privateKey=crypto.createPrivateKey({key:fs.readFileSync(key),passphrase})
  const pub=crypto.createPublicKey(privateKey)
  if(privateKey.asymmetricKeyType!=='ed25519'||raw(pub)!==fs.readFileSync(pin,'utf8').trim())throw Error('Wrong signing key')
  const hash=crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
  const message=Buffer.from(action==='installer'?'Gobro Setup\n'+name+'\n'+hash:'Gobro\n'+version+'\nwindows-x86_64\n'+hash)
  const sig=crypto.sign(null,message,privateKey)
  if(!crypto.verify(null,message,pub,sig))throw Error('Signature failed')
  fs.writeFileSync(zip+'.sig',sig)
}else throw Error('init <private.pem> | sign <private.pem> <zip> | installer <private.pem> <exe>')
