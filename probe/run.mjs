// Exercises only the empty, offline Android 17 lab. No XML or image is written to disk.
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {data,selectedLab} from '../runtime.mjs'
import {call} from '../client.mjs'
import {issue,revoke} from '../approval.mjs'

const lab=JSON.parse(fs.readFileSync(path.join(data,'instance.json'),'utf8')).lab
const [mode,expected]=process.argv.slice(2)
assert.ok(lab===expected && selectedLab(expected),'Wrong lab. Provide the exact instance ID from instance.json.')
assert.ok(['prepare','repeat','timeout','verify','dirty'].includes(mode))
const actor={role:'dot',task:'wasm_probe_'+randomUUID()}
const other={role:'hermes',task:'wasm_test_'+randomUUID()}
const pkg='local.shared.probe'
let lease
function check(value) {
  if (value?.error) throw Error(value.error)
  return value
}
async function acquire() {
  const claimed=check(await call({...actor,op:'acquire'}))
  lease=claimed.lease
  assert.ok(lease)
}
const action=async(op,options={})=>{
  const id=['launch','tap','key','type','install','save','swipe'].includes(op)?{requestId:randomUUID()}:{}
  return check(await call({...actor,lease,op,...options,...id}))
}
function bounds(ui,kind,label) {
  const match=ui.split('\n').map(s=>s.match(/^([A-Za-z]+) \[(\d+),(\d+)\]\[(\d+),(\d+)\] (.*)$/))
    .find(m=>m && m[1]===kind && m[6]===label)
  assert.ok(match,'Expected '+kind+' absent, no input attempted')
  return [Math.floor((+match[2]+ +match[4])/2),Math.floor((+match[3]+ +match[5])/2)]
}
async function open() {
  await action('launch',{value:pkg})
  await wait(400)
  const ui=await action('ui')
  bounds(ui,'TextView','Start')
  return bounds(ui,'EditText','Agent tap')
}
async function close() {
  // Exit the activity before re-launching, so an input cannot append to the last run.
  await action('key',{value:'BACK'})
  await action('key',{value:'BACK'})
  await action('key',{value:'HOME'})
}
async function enter(label,xy) {
  await action('tap',{points:xy})
  await action('type',{value:label})
  const ui=await action('ui')
  bounds(ui,'EditText',label+' tap')
  await action('tap',{points:bounds(ui,'Button','Save tap')})
  const out=await action('ui')
  bounds(out,'TextView',label)
}
async function cycle(label,restore=true) {
  await enter(label,await open())
  await close()
  if (restore) {
    await action('launch',{value:pkg})
    const ui=await action('ui')
    bounds(ui,'TextView',label)
    await enter('Start',bounds(ui,'EditText','Agent tap'))
    await close()
  }
}
try {
  assert.equal((await call({op:'status'})).ready,true)
  const scopes=['read','view','input']
  if (mode==='prepare') scopes.push('install:probe.apk','save')
  issue(actor.role,actor.task,2400,scopes)
  issue(other.role,other.task,2400,['read'])
  await acquire()
  assert.match((await call({...other,op:'acquire'})).error,/Busy/)
  if(mode==='prepare') {
    assert.ok(!(await action('apps')).split('\n').includes('package:'+pkg),'Probe already installed')
    await action('install',{value:'probe.apk'})
    assert.ok((await action('apps')).split('\n').includes('package:'+pkg))
    await open()
    await close()
    await action('save')
    console.log('PREPARED Android 17, probe installed and clean snapshot confirmed')
  } else if (mode==='repeat') {
    for(let i=1;i<=10;i++) {
      await action('renew')
      await cycle('Probe'+String(i).padStart(2,'0'))
      console.log('PASS',i,'visible and persisted, restored Start')
    }
    await open()
    await close()
    console.log('PASS baseline confirmed')
  } else if (mode==='verify') {
    await open()
    await close()
    console.log('PASS restored activity and clean value')
  } else if (mode==='dirty') {
    await cycle('Dirty',false)
    console.log('PASS changed only the ephemeral activity')
  } else {
    await action('tap',{points:await open()})
    const input={...actor,lease,op:'type',value:'ProbeOnce',requestId:randomUUID()}
    await assert.rejects(call(input,{timeout:10}),/timeout/)
    for(let i=0;i<30 && (await call({op:'status'})).busy;i++) await wait(500)
    const status=await call({op:'status'})
    assert.equal(status.stale,true)
    assert.equal(status.owner,null)
    await acquire()
    assert.match((await call({...input,lease})).error,/Duplicate/)
    const ui=await action('ui')
    bounds(ui,'EditText','ProbeOnce tap')
    await close()
    await open()
    await close()
    console.log('PASS lost reply, stale health, one input, replay refused, clean value')
  }
} finally {
  if (lease) await call({...actor,op:'release',lease}).catch(()=>{})
  for (const id of [actor,other]) revoke(id.role,id.task)
}
