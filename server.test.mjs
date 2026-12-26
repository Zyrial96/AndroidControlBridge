import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
import {listen} from './server.mjs'
import {createController} from './lease.mjs'
import {call} from './client.mjs'

const who={role:'dot',task:'wasm_qatest'}
function temp(t) {
  const d=fs.mkdtempSync(path.join(tmpdir(),'ac-'))
  t.after(()=>fs.rmSync(d,{recursive:true,force:true}))
  return path.join(d,'s')
}
test('real socket timeout drops its lease after final Android completion',async t=>{
  const socket=temp(t)
  let started,finish
  const onStart=new Promise(r=>{started=r})
  const control=createController({authorize:()=>({expires:Date.now()+5000}), ready:async()=>true,
    execute:()=>new Promise(r=>{finish=r;started()})})
  const server=await listen(control,socket)
  t.after(()=>{server.close()})
  const send=(a,timeout)=>call(a,{socket,timeout})
  const {lease}=await send({...who,op:'acquire'})
  const op={...who,op:'type',value:'only once',lease,requestId:'must_not_repeat'}
  const response=assert.rejects(send(op,150),/timeout/)
  await onStart
  await response
  await wait(40)
  const during=await send({op:'status'})
  finish('ok')
  await wait(50)
  const after=await send({op:'status'})
  assert.deepEqual([during.busy,after.busy,after.owner,after.stale],[true,false,null,true])
  const fresh=await send({...who,op:'acquire'})
  assert.match((await send({...op,lease:fresh.lease})).error,/Duplicate/)
})
test('unrelated paths, active listener and shared directories are left intact',async t=>{
  const socket=temp(t)
  fs.writeFileSync(socket,'unrelated')
  await assert.rejects(listen(()=>{},socket),/Unexpected/)
  assert.equal(fs.readFileSync(socket,'utf8'),'unrelated')
  fs.unlinkSync(socket)
  fs.chmodSync(path.dirname(socket),0o755)
  await assert.rejects(listen(()=>{},socket),/private/)
  fs.chmodSync(path.dirname(socket),0o700)
  const server=await listen(async()=>true,socket)
  try {
    await assert.rejects(listen(()=>{},socket),/already active/)
    assert.equal(await call({op:'status'},{socket}),true)
  } finally {server.close();await once(server,'close')}
})
