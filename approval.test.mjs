import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
const temp=fs.mkdtempSync(path.join(tmpdir(),'ac-'))
process.env.BRIDGE_DATA=temp
process.env.BRIDGE_OFFLINE='1'
process.env.CHROME_BIN=process.execPath
const {issue,revoke,authorize}=await import('./approval.mjs')
const {preflight}=await import('./runtime.mjs')
const who={role:'dot',task:'wasm_scope'}
test.after(()=>fs.rmSync(temp,{recursive:true,force:true}))
test('read, screen access, input and each one-time confirmation are disjoint',()=>{
  const read=()=>authorize({...who,op:'apps'})
  const install=()=>authorize({...who,op:'install',value:'probe.apk'})
  assert.throws(read,/Approval/)
  issue(who.role,who.task,60,['read'])
  const old=read()
  for (const op of ['screen','ui','key','type','install','save'])
    assert.throws(()=>authorize({...who,op,value:'probe.apk'}),/approval|confirmation/)
  assert.throws(()=>authorize({...who,role:'hermes',op:'apps'}),/Approval/)
  const apk=path.join(temp,'inbox','probe.apk')
  fs.mkdirSync(path.dirname(apk))
  fs.writeFileSync(apk,'synthetic')
  issue(who.role,who.task,60,['view','input','install:probe.apk','save','ensure:local.shared.probe'])
  assert.throws(old.assertCurrent,/changed/)
  assert.throws(read,/read approval/)
  assert.ok(authorize({...who,op:'screen'}))
  assert.ok(authorize({...who,op:'key'}))
  assert.throws(()=>authorize({...who,op:'launch',value:'ensure:another.app'}),/confirmation/)
  assert.ok(authorize({...who,op:'launch',value:'ensure:local.shared.probe'}))
  fs.writeFileSync(apk,'different')
  assert.throws(install,/changed/)
  fs.writeFileSync(apk,'synthetic')
  const approved=install()
  fs.writeFileSync(apk,'tampered')
  assert.equal(approved.buffer.toString(),'synthetic')
  assert.throws(()=>authorize({...who,op:'install',value:'other.apk'}),/confirmation/)
  fs.writeFileSync(apk,'synthetic')
  assert.throws(install,/used/)
  const save=()=>authorize({...who,op:'save'})
  assert.ok(save())
  assert.throws(save,/used/)
  revoke(who.role,who.task)
  assert.throws(approved.assertCurrent,/Approval/)
})
test('real expiry including the boundary blocks exactly the selected action',()=>{
  issue(who.role,who.task,1,['save'],101)
  assert.throws(()=>authorize({...who,op:'save'},()=>1101),/expired/)
  let clock=1100
  const allowed=authorize({...who,op:'save'},()=>clock)
  clock++
  assert.throws(allowed.assertCurrent,/expired/)
})
test('diagnoses missing executable, write permissions and unintentional profile reset',()=>{
  assert.throws(()=>preflight(),/Saved Chrome profile missing/)
  preflight(true)
  fs.mkdirSync(path.join(temp,'profile'))
  assert.throws(()=>preflight(true),/already exists/)
  for (const [params,reason] of [[{CHROME_BIN:path.join(temp,'none')},/CHROME_BIN/],
      [{BRIDGE_DATA:path.join(temp,'missing')},/writable directory/],
      [{BRIDGE_SOCKET:path.join(temp,'x'.repeat(111))},/short absolute/]]) {
    assert.throws(()=>execFileSync(process.execPath,['--input-type=module','-e',"import {preflight} from './runtime.mjs';preflight()"],
      {env:{...process.env,...params},stdio:'pipe'}),reason)
  }
})
test('a replaced grant invalidates the session and no input or raw ID survives in the replay journal',async()=>{
  const {createController,receiptJournal}=await import('./lease.mjs')
  const file=path.join(temp,'receipts.json')
  const start=()=>createController({authorize,ready:async()=>true,execute:async()=>1,journal:receiptJournal(file)})
  issue(who.role,who.task,60,['input'])
  const first=start()
  const {lease}=await first({...who,op:'acquire'})
  const op={...who,op:'type',value:'private value',requestId:'private_command'}
  await first({...op,lease})
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/private|wasm_scope/)
  assert.equal(fs.statSync(file).mode&0o077,0)
  issue(who.role,who.task,60,['input'])
  assert.equal((await first({op:'status'})).stale,true)
  const next=start()
  const again=await next({...who,op:'acquire'})
  await assert.rejects(next({...op,lease:again.lease}),/Duplicate/)
  fs.writeFileSync(file,'broken')
  assert.throws(start,/history/)
})
