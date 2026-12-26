import {boot,selectedLab,data} from './runtime.mjs'
import {listen} from './server.mjs'
import {createController,receiptJournal} from './lease.mjs'
import {routeAction} from './actions.mjs'
import {authorize} from './approval.mjs'

process.umask(0o077)
let stopping=false, restarting=false, server, control, device
const pending=new Set()
function bindDevice(current) {
  device=current
  current.context.on('close',()=>{if (!stopping && !restarting) process.exit(1)})
  current.page.on('crash',()=>stop(1))
}
function newSession() {
  control=createController({
    journal:receiptJournal(data+'/receipts.json'),
    authorize, execute:(a,grant)=>routeAction(device,a,grant),
    ready:async()=>device.page.evaluate(async()=>{
      if (!window.phone) return false
      const result=await window.phone.exec('getprop',['ro.build.version.release'],{signal:AbortSignal.timeout(3500)})
      return result.exitCode===0 && result.stdout.trim()==='17'
    })
  })
}
async function handle(a,signal) {
  if (stopping || restarting) {
    if (a?.op==='status') return {ready:false,stale:true,busy:true,owner:null}
    throw Error('Busy')
  }
  const result=control(a,signal)
  pending.add(result)
  try {return await result} finally {pending.delete(result)}
}
async function stop(code=0) {
  if (stopping) return
  stopping=true
  server?.close()
  await Promise.allSettled([...pending])
  await device?.context.close()
  process.exit(code)
}
async function reset(op,lab) {
  if (stopping || restarting) return 'busy'
  if (op==='restore' && !selectedLab(lab)) return 'refused'
  if (!['restore','service'].includes(op)) return 'refused'
  restarting=true
  try {
    if (op==='service') await new Promise(resolve=>server.close(resolve))
    await Promise.allSettled([...pending])
    if (stopping) return 'stopping'
    if (op==='restore') {
      // Only a private parent process can request a restart of an offline lab.
      // Keep the control socket alive, but invalidate the prior Android session.
      await device.context.close()
      bindDevice(await boot(false))
    } else {
      server=await listen(handle)
    }
    newSession()
    return op
  } catch {await stop(1)}
  finally {restarting=false}
}
process.on('SIGTERM',()=>stop())
process.on('SIGINT',()=>stop())
process.on('SIGHUP',()=>reset('service'))
try {
  bindDevice(await boot(process.argv.includes('--init-lab')))
  newSession()
  server=await listen(handle)
  console.log('Android 17 control socket ready')
  if (process.send) {
    process.on('message',async request=>process.send(await reset(request?.op,request?.lab)))
    process.send('ready')
  }
} catch(e) {console.error(e.message);await stop(1)}
