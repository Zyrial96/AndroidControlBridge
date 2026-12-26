import { randomUUID, createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { accessFor, apkName, taskName, roleName, operations } from './catalog.mjs'
import { data, inbox } from './runtime.mjs'

const approvals=path.join(data,'approvals')
const fileFor=(role,task)=>path.join(approvals,role+'.'+task+'.json')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

export function readApk(name) {
  apkName.parse(name)
  const file=path.join(inbox,name)
  if (!fs.lstatSync(inbox).isDirectory() || !fs.lstatSync(file).isFile()) throw Error('Invalid inbox file')
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
  try {
    const st=fs.fstatSync(fd)
    if (!st.isFile() || !st.size || st.size>100*1024*1024) throw Error('Invalid APK size')
    return fs.readFileSync(fd)
  } finally { fs.closeSync(fd) }
}

// Called only by the local operator. There is deliberately no grant operation on MCP.
export function issue(role,task,seconds,scopes,now=Date.now()) {
  if (!roleName.safeParse(role).success || !taskName.safeParse(task).success ||
      !Number.isInteger(seconds) || seconds<1 || seconds>3600 || !scopes.length) throw Error('Invalid approval')
  const confirmed={}
  for (const scope of scopes) {
    if (scope.startsWith('install:')) confirmed[scope]=digest(readApk(scope.slice(8)))
    else if (scope.startsWith('ensure:') && operations.launch.value.safeParse(scope).success) confirmed[scope]=true
    else if (scope==='save') confirmed.save=true
    else if (!['read','view','input'].includes(scope)) throw Error('Unknown scope')
  }
  fs.mkdirSync(approvals,{recursive:true,mode:0o700})
  if (!fs.lstatSync(approvals).isDirectory() || (fs.statSync(approvals).mode & 0o077)) throw Error('Approvals require a private directory')
  const record={id:randomUUID(),role,task,created:now,expires:now+seconds*1000,scopes,confirmed}
  const temporary=path.join(approvals,record.id+'.new')
  fs.writeFileSync(temporary,JSON.stringify(record),{flag:'wx',mode:0o600})
  fs.renameSync(temporary,fileFor(role,task))
  return {expires:record.expires}
}

export function revoke(role,task) {
  fs.rmSync(fileFor(roleName.parse(role),taskName.parse(task)),{force:true})
}

export function authorize(a,now=Date.now) {
  let id
  function assertCurrent() {
    try {
      const file=fileFor(a.role,a.task)
      const st=fs.lstatSync(file)
      if (!st.isFile() || st.mode&0o077 || st.uid!==process.getuid() || st.size>8192) throw Error()
      const current=JSON.parse(fs.readFileSync(file,'utf8'))
      if (current.role!==a.role || current.task!==a.task || (id && id!==current.id) ||
          !Number.isSafeInteger(current.expires) || !Number.isSafeInteger(current.created) ||
          current.created>now() || current.expires<=now() || current.expires-current.created>3600000) throw Error()
      id=current.id
      return current
    } catch { throw Error('Approval missing, changed or expired') }
  }
  const grant=assertCurrent()
  const access=accessFor(a)
  let buffer
  if (access==='confirm') {
    const key=a.op==='save'?'save':a.op==='install'?'install:'+a.value:a.value
    if (!Object.hasOwn(grant.confirmed,key)) throw Error('Action requires explicit confirmation')
    if (a.op==='install') {
      buffer=readApk(a.value)
      if (digest(buffer)!==grant.confirmed[key]) throw Error('APK changed after confirmation')
    }
    assertCurrent()
    const marker=digest(grant.id+':'+key)
    try { fs.writeFileSync(path.join(approvals,marker+'.used'),'',{flag:'wx',mode:0o600}) }
    catch { throw Error('Confirmation already used or unavailable') }
  } else if (access!=='control' && !grant.scopes.includes(access)) throw Error('Missing '+access+' approval')
  return {expires:grant.expires,assertCurrent,buffer}
}
