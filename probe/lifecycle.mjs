import {fork,execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {call} from '../client.mjs'
import {issue,revoke} from '../approval.mjs'
import {selectedLab} from '../runtime.mjs'

const lab=process.argv[2]
assert.ok(selectedLab(lab),'Choose the exact offline lab, while stopped')
const id={role:'dot',task:'wasm_restart_'+randomUUID()}
const child=fork('start.mjs',[],{stdio:['ignore','inherit','inherit','ipc']})
const closed=once(child,'exit')
const run=mode=>promisify(execFile)(process.execPath,['probe/run.mjs',mode,lab],{timeout:180000})
async function expectMessage(op,selection) {
  const reply=once(child,'message',{signal:AbortSignal.timeout(240000)})
  if(op) child.send({op,lab:selection})
  const result=await Promise.race([reply,closed])
  return result[0]
}
const reserve=async()=>{
  const {lease}=await call({...id,op:'acquire'})
  assert.ok(lease)
  return lease
}
async function seeDirty(lease,requestId=randomUUID()) {
  const invoke=(op,fields={})=>call({...id,lease,op,...fields})
  await invoke('launch',{requestId,value:'local.shared.probe'})
  const result=await invoke('ui')
  assert.ok(typeof result==='string' && /^TextView .* Dirty$/m.test(result),'Expected the unsaved value')
}
try {
  assert.equal(await expectMessage(),'ready')
  await run('dirty')
  issue(id.role,id.task,600,['input','view'])
  const first=await reserve()
  const sent=randomUUID()
  await seeDirty(first,sent)
  assert.equal(await expectMessage('service',lab),'service')
  assert.match((await call({...id,lease:first,op:'ui'})).error,/Lease/)
  const second=await reserve()
  const replay=await call({...id,lease:second,op:'launch',value:'local.shared.probe',requestId:sent})
  assert.match(replay.error,/Duplicate/)
  await seeDirty(second)
  console.log('PASS service restarted, stale lease rejected, Android unchanged')
  assert.equal(await expectMessage('restore',randomUUID()),'refused')
  await seeDirty(second)
  console.log('PASS unrelated device rejected, value unchanged')
  assert.equal(await expectMessage('restore',lab),'restore')
  assert.match((await call({...id,lease:second,op:'ui'})).error,/Lease/)
  await run('verify')
  console.log('PASS Android restored from saved state, control socket alive, value Start')
} finally {
  revoke(id.role,id.task)
  if (child.exitCode===null && !child.signalCode) child.kill()
  const [code,signal]=await closed
  assert.deepEqual([code,signal],[0,null])
  console.log('PASS supervisor and browser shut down cleanly')
}
