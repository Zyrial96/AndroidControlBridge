import test from 'node:test'
import assert from 'node:assert/strict'
import { createController } from './lease.mjs'
import { operations } from './catalog.mjs'
import { routeAction } from './actions.mjs'

const who = {role:'dot', task:'wasm_probe'}
const next = {role:'hermes', task:'wasm_other'}
const samples = {launch:{value:'local.shared.probe'},key:{value:'HOME'},type:{value:'Probe text'},
  tap:{points:[0,1919]},swipe:{points:[0,0,1079,1919]},install:{value:'probe.apk'}}
function fixture(overrides={}) {
  const calls = []
  let now = 100
  const send = createController({
    execute: async a => { calls.push(a.op); return 'ok' }, now: () => now, ttl: 500,
    authorize: () => ({expires: 5000}), ready: async () => true, ...overrides
  })
  return {send,calls,tick: ms => { now += ms }, async claim(actor = who) {
    const {lease} = await send({...actor, op:'acquire'})
    return {...actor,lease}
  }}
}

test('every advertised operation is validated and routed', async () => {
  const {send,claim,calls} = fixture()
  assert.equal((await send({op:'status'})).ready,true)
  const id = await claim()
  await send({...id,op:'renew'})
  for (const [op,entry] of Object.entries(operations)) {
    if (entry.access === 'control') continue
    const a = {...id,op,...samples[op]}
    if (entry.access !== 'read' && entry.access !== 'view') a.requestId = 'idempotent_' + op
    await send(a)
    assert.equal(calls.at(-1),op)
  }
  assert.equal(typeof routeAction, 'function')
  await send({...id,op:'release'})
  assert.equal((await send({op:'status'})).owner,null)
})

test('invalid input, hidden fields and unknown operations reach no device handler',async()=>{
  const {send,claim,calls}=fixture()
  const id=await claim()
  for (const input of [
    {op:'unlisted'}, {op:'ui',points:[]}, {op:'apps',value:''}, {op:'tap',points:[0.5,50]},
    {op:'tap',points:[0,1920]}, {op:'swipe',points:[0,1,1]}, {op:'type',value:'bad%s'},
    {op:'key',value:'UNLOCK'}, {op:'type',value:'b'.repeat(501)}, {op:'install',value:'../a.apk'},
    {op:'launch',value:'find:x'}, {op:'launch',value:'ensure:..'}, {op:'launch',value:'name'},
    {op:'save',admin:true}, {op:'save',requestId:undefined}, {op:'tap',points:[1,2],role:'root'}
  ]) await assert.rejects(send({...id,requestId:'test_invalid',...input}), /Invalid/)
  assert.equal(calls.length,0)
})
test('lease owner, expiry and renewal are independent of a reused task name',async()=>{
  const {send,claim,tick,calls}=fixture()
  await assert.rejects(send({...who,op:'ui'}))
  const id=await claim()
  await assert.rejects(claim(next),/Busy/)
  await assert.rejects(send({...id,...next,op:'ui'}),/Lease/)
  await assert.rejects(send({...id,lease:'a'.repeat(32),op:'ui'}))
  tick(400)
  await send({...id,op:'renew'})
  tick(400)
  await send({...id,op:'ui'})
  tick(501)
  const report=await send({op:'status'})
  assert.equal(report.stale,true)
  assert.equal(report.owner,null)
  const fresh=await claim()
  assert.notEqual(fresh.lease,id.lease)
  await assert.rejects(send({...id,op:'ui'}),/Lease/)
  assert.deepEqual(calls,['ui'])
})
test('timeout cannot replay input or transfer an unfinished command', async()=>{
  const close=new AbortController()
  let done, n=0
  const {send,claim}=fixture({execute: () => { n++; return new Promise(r=>{done=r}) }})
  const id=await claim()
  const input={...id,op:'type',value:'confidential',requestId:'wasm_late'}
  const pending=send(input,close.signal)
  await new Promise(resolve=>setImmediate(resolve))
  close.abort()
  await assert.rejects(claim(next),/Busy/)
  done('ok')
  await assert.rejects(pending,/Disconnected/)
  const fresh=await claim(next)
  await assert.rejects(send(input),/Lease/)
  await assert.rejects(send({...input,...fresh}),/Duplicate/)
  assert.equal(n,1)
  assert.doesNotMatch(JSON.stringify(await send({op:'status'})),/confidential|wasm_late/)
})
test('expired access is checked again for the exact operation, failures are sanitized',async()=>{
  let permit=true
  const {claim,send,calls}=fixture({authorize:a=>{
    if (!permit && a.op==='save') throw Error('Approval expired')
    return {expires:2000}
  }})
  const id=await claim()
  permit=false
  await assert.rejects(send({...id,op:'save',requestId:'wasm_save'}),/expired/)
  assert.equal(calls.length,0)
  const second=fixture({execute:async()=>{throw Error('page: password123')}})
  await assert.rejects(second.send({...await second.claim(),op:'ui'}),/^Error: Device action failed/)
  assert.doesNotMatch(JSON.stringify(await second.send({op:'status'})),/password123/)
})
