import { randomBytes, createHash, randomUUID } from 'node:crypto'
import { parseRequest, accessFor } from './catalog.mjs'

import fs from 'node:fs'

export function receiptJournal(file) {
  return {
    load() {
      try {
        const entries=JSON.parse(fs.readFileSync(file,'utf8'))
        if (!Array.isArray(entries) || entries.length>10000 ||
            entries.some(([k,v])=>!/^[0-9a-f]{64}$/.test(k) || !Number.isSafeInteger(v))) throw Error('Invalid request history')
        return entries
      } catch(e) {if(e.code==='ENOENT') return []; throw Error('Cannot read request history')}
    },
    save(entries) {
      const temp=file+'.'+randomUUID()
      fs.writeFileSync(temp,JSON.stringify([...entries]),{flag:'wx',mode:0o600,flush:true})
      fs.renameSync(temp,file)
    }
  }
}

const replayWindow = 3600000
const reject = message => { throw Error(message) }

// A disconnected operation retains the exclusive slot until Android actually
// finishes. A dropped response is never evidence that an input did not run.
export function createController({execute, authorize, ready, journal, ttl=300000, now=Date.now}) {
  let owner, busy=false, stale=false, last
  const seen=new Map(journal?.load())
  function expire() {
    try {
      if (owner && owner.until<=now()) throw Error()
      owner?.assertCurrent?.()
    } catch { owner=undefined; stale=true }
    for (const [key,until] of seen) {
      if (until>now()) break
      seen.delete(key)
    }
  }
  return async function handle(request,signal) {
    const a=parseRequest(request)
    expire()
    if (a.op==='status') {
      const live=await ready().catch(()=>false)
      expire()
      return {ready:live && !stale,stale,owner:owner?.role||null,busy,last}
    }
    if (signal?.aborted) reject('Disconnected')
    if (busy) reject('Busy')
    if (a.op==='acquire') {
      if (owner) reject('Busy')
      const grant=authorize(a)
      owner={assertCurrent:grant.assertCurrent,role:a.role,task:a.task,lease:randomBytes(16).toString('hex'),until:Math.min(now()+ttl,grant.expires)}
      stale=false
      return {locked:true,lease:owner.lease,until:owner.until}
    }
    if (!owner || a.role!==owner.role || a.task!==owner.task || a.lease!==owner.lease) reject('Lease missing or expired')
    if (a.op==='release') { owner=undefined; return 'released' }
    const receipt=a.requestId && createHash('sha256').update(a.requestId).digest('hex')
    if (receipt && seen.has(receipt)) reject('Duplicate input ID. Inspect the result before continuing.')
    if (a.requestId && seen.size>=10000) reject('Request history full. Wait for older entries to expire.')
    const grant=authorize(a)
    if (a.op==='renew') {
      owner.until=Math.min(now()+ttl,grant.expires)
      return {renewed:true,until:owner.until}
    }
    if (receipt) {
      seen.set(receipt,now()+replayWindow)
      journal?.save(seen)
    }
    busy=true
    const disconnect=()=>{ owner=undefined; stale=true }
    signal?.addEventListener('abort',disconnect,{once:true})
    try {
      const value=await execute(a,grant)
      if (signal?.aborted) reject('Disconnected')
      last=a.op+' ok'
      return value || 'ok'
    } catch {
      last=a.op+' failed'
      if (signal?.aborted) reject('Disconnected')
      if (['input','confirm'].includes(accessFor(a))) disconnect()
      reject('Device action failed. Check visible state before any new input.')
    } finally {
      signal?.removeEventListener('abort',disconnect)
      busy=false
      expire()
    }
  }
}
