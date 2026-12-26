import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {preflight} from './runtime.mjs'

process.umask(0o077)
const create=process.argv.includes('--init-lab')
preflight(create)
const web=spawn(process.execPath,['wasmdroid/local/run.mjs'],{stdio:['ignore','pipe','inherit']})
let phone, stopping=false
async function stop(code=0) {
  if(stopping) return
  stopping=true
  for (const child of [phone,web]) {
    if (!child || child.exitCode!==null || child.signalCode) continue
    const closed=once(child,'exit')
    child.kill('SIGTERM')
    await closed
  }
  process.exitCode=code
  if (process.connected) process.disconnect()
}
process.on('SIGTERM',()=>stop())
process.on('SIGINT',()=>stop())
process.on('SIGHUP',()=>phone?.kill('SIGHUP'))
web.on('exit',()=>stop(1))
let launched=false
web.stdout.on('data',chunk=>{
  process.stdout.write(chunk)
  // Never connect a profile to a different process already on the fixed port.
  if (chunk.toString().includes('wasmdroid runs on http://127.0.0.1:8497')) launched=true
})
while (!launched && !stopping) await wait(100)
if(!stopping) {
  phone=spawn(process.execPath,['phone.mjs',...(create?['--init-lab']:[])],{stdio:process.send?['ignore','inherit','inherit','ipc']:'inherit'})
  if(process.send) {
    phone.on('message',result=>process.send(result))
    process.on('message',request=>phone.send(request))
    process.on('disconnect',()=>stop(1))
  }
  phone.on('exit',()=>stop(1))
}
