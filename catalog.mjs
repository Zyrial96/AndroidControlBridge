import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

const day=86400000
const repo='https://f-droid.org/repo'
const cache=path.resolve(process.env.BRIDGE_DATA||'/data','fdroid')
let memory
export function validate(data,meta){
 if(data.length!==meta.size||createHash('sha256').update(data).digest('hex')!==meta.sha256)
  throw Error('F-Droid size or SHA-256 mismatch')
 return data
}
async function download(name,limit){
 if(process.env.BRIDGE_OFFLINE==='1')throw Error('Network disabled for this lab')
 const res=await fetch(repo+name,{signal:AbortSignal.timeout(90000),redirect:'error'})
 if(!res.ok)throw Error('F-Droid HTTP '+res.status)
 const chunks=[]
 let size=0
 for await(const chunk of res.body){
  size+=chunk.length
  if(size>limit)throw Error('F-Droid download exceeds bound')
  chunks.push(chunk)
 }
 return Buffer.concat(chunks)
}
export function candidate(id,app){
 const signer=app.metadata.preferredSigner
 const choices=Object.values(app.versions).filter(v=>{
  const {manifest:m,file:f}=v
  return !v.releaseChannels?.length && !Object.keys(v.antiFeatures||{}).length &&
   signer && m.signer?.sha256?.includes(signer) &&
   (m.usesSdk?.targetSdkVersion||0)>=24 && (m.usesSdk?.minSdkVersion||1)<=37 &&
   (!m.nativecode?.length||m.nativecode.includes('arm64-v8a')) &&
   f.size>0 && f.size<=100*1024*1024 && f.name==='/'+id+'_'+m.versionCode+'.apk' &&
   /^[a-f0-9]{64}$/.test(f.sha256)
 })
 return choices.sort((a,b)=>b.manifest.versionCode-a.manifest.versionCode)[0]
}
function localized(obj){
 return obj?.de||obj?.['de-DE']||obj?.['en-US']||Object.values(obj||{})[0]||''
}
export async function catalog(){
 if(memory && Date.now()<memory.expires)return memory.rows
 await fs.mkdir(cache,{recursive:true})
 const dir=await fs.mkdtemp('/tmp/verify-')
 let entry
 try{
  const file=path.join(dir,'entry.jar')
  await fs.writeFile(file,await download('/entry.jar',1024*1024))
  entry=JSON.parse(execFileSync('java',['-Xmx48m','-cp','.', 'Verify',file],{timeout:15000}))
 }finally{await fs.rm(dir,{recursive:true,force:true})}
 const meta=entry.index
 if(!Number.isSafeInteger(entry.timestamp)||entry.timestamp>Date.now()+3600000||
    entry.timestamp<Date.now()-14*day||meta.name!=='/index-v2.json'||meta.size>150000000)
  throw Error('Invalid or stale F-Droid metadata')
 const target=path.join(cache,'index.json')
 let bytes
 try{bytes=validate(await fs.readFile(target),meta)}catch{
  bytes=validate(await download(meta.name,meta.size),meta)
  await fs.writeFile(target+'.new',bytes)
  await fs.rename(target+'.new',target)
 }
 const rows=new Map()
 for(const [id,app] of Object.entries(JSON.parse(bytes).packages)){
  const v=candidate(id,app)
  if(!v)continue
  rows.set(id,{id,name:localized(app.metadata.name),summary:localized(app.metadata.summary),version:v.manifest.versionName,file:v.file})
 }
 memory={rows,expires:Math.min(Date.now()+day,entry.timestamp+14*day)}
 return rows
}
export async function search(query){
 const q=query.trim().toLowerCase()
 if(q.length<2||q.length>96)throw Error('Use 2–96 characters')
 const rows=await catalog()
 return [...rows.values()].filter(r=>[r.id,r.name,r.summary].some(x=>x.toLowerCase().includes(q)))
 .sort((a,b)=>Number(b.name.toLowerCase().includes(q))-Number(a.name.toLowerCase().includes(q)))
 .slice(0,12).map(({id,name,summary})=>({id,name,summary:summary.slice(0,110)}))
}
export async function apk(row){
 const data=await download(row.file.name,row.file.size)
 return {name:row.id+'.apk',mimeType:'application/vnd.android.package-archive',buffer:validate(data,row.file)}
}

// The F-Droid catalogue above contains packages, not tools. This is the one
// command catalogue shared by the wire validator, MCP and device dispatcher.
import {z} from 'zod'
const coordinate = max => z.number().int().min(0).lt(max)
const pair = [coordinate(1080), coordinate(1920)]
const pkg = /^[a-zA-Z]\w*(\.\w+)+$/
export const apkName = z.string().max(128).regex(/^[\w-]+\.apk$/)
export const taskName = z.string().regex(/^[a-zA-Z0-9_-]{6,80}$/)
export const requestName = z.string().regex(/^[a-zA-Z0-9_-]{8,96}$/)
export const roleName = z.enum(['hermes','dot'])
export const operations = Object.freeze({
  status:{access:'control'}, acquire:{access:'control'}, renew:{access:'control'}, release:{access:'control'},
  apps:{access:'read'}, screen:{access:'view'}, ui:{access:'view'},
  files:{access:'view'}, notifications:{access:'view'},
  launch:{access:'input',value:z.string().max(255).refine(v=>v.startsWith('find:') ?
    v.slice(5).trim().length>=2 && v.slice(5).length<=96 && !/[\x00-\x1f]/.test(v) :
    pkg.test(v.replace(/^ensure:/,'')))},
  key:{access:'input',value:z.enum(['HOME','BACK','ENTER','DEL','APP_SWITCH','NOTIFICATION','KEYCODE_ALL_APPS'])},
  tap:{access:'input',points:z.tuple(pair)}, swipe:{access:'input',points:z.tuple([...pair,...pair])},
  type:{access:'input',value:z.string().regex(/^[ -~]{1,500}$/).refine(v=>!v.includes('%s'))},
  install:{access:'confirm',value:apkName}, save:{access:'confirm'}
})
export function accessFor(a) {
  if (a.op === 'launch') {
    if (a.value.startsWith('ensure:')) return 'confirm'
    if (a.value.startsWith('find:')) return 'read'
  }
  return operations[a.op].access
}
export const mcpFields = {
  op:z.enum(Object.keys(operations)), task:taskName, value:z.string().max(500).optional(),
  points:z.array(z.number().int()).min(2).max(4).optional(),
  requestId:requestName.optional().describe('Stable unique ID per input or confirmed operation. Never retry with a new ID after a timeout.')
}
const contracts = new Map(Object.entries(operations).map(([op,entry])=>{
  const fields={op:z.literal(op),role:roleName,task:taskName}
  if (op !== 'status' && op !== 'acquire') fields.lease=z.string().regex(/^[a-f0-9]{32}$/)
  if (entry.value) fields.value=entry.value
  if (entry.points) fields.points=entry.points
  if (entry.access==='input'||entry.access==='confirm') fields.requestId=requestName
  return [op,z.strictObject(fields)]
}))
export function parseRequest(value) {
  if (value?.op==='status' && Object.keys(value).length===1) return {op:'status'}
  const result=contracts.get(value?.op)?.safeParse(value)
  if (!result?.success) throw Error('Invalid command, identity, lease or parameters')
  return result.data
}
