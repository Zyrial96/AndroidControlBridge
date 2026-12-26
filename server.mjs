import net from 'node:net'
import path from 'node:path'
import fs from 'node:fs'
import { once } from 'node:events'
import { socketPath } from './runtime.mjs'

const publicMessages = /^(Invalid command|Lease missing|Approval missing|Missing (read|view|input) approval|Action requires|APK changed|Confirmation already|Busy$|Disconnected$|Duplicate input|Request history full|Device action failed)/

// A service restart may encounter the abandoned socket of its own crashed
// process. Never unlink a live listener, a symlink or an unrelated file.
async function prepare(socket) {
  const parent=path.dirname(socket)
  fs.mkdirSync(parent,{recursive:true,mode:0o700})
  const dir=fs.lstatSync(parent)
  if (!dir.isDirectory() || (dir.mode&0o077) || dir.uid!==process.getuid()) throw Error('BRIDGE_SOCKET needs a private directory (0700)')
  let st
  try { st=fs.lstatSync(socket) } catch (e) { if (e.code==='ENOENT') return; throw e }
  if (!st.isSocket() || st.uid!==process.getuid()) throw Error('Unexpected socket path')
  const check=net.connect(socket)
  try {
    await once(check,'connect')
    throw Error('Bridge is already active')
  } catch (e) {
    if (e.code!=='ECONNREFUSED') throw e
    const current=fs.lstatSync(socket)
    if (st.dev!==current.dev || st.ino!==current.ino) throw Error('Socket changed')
    fs.unlinkSync(socket)
  } finally { check.destroy() }
}
export async function listen(handle,socket=socketPath) {
  await prepare(socket)
  const server=net.createServer(client=>{
    const abort=new AbortController()
    let buf='', received=false
    client.on('error',()=>client.destroy())
    client.on('end',()=>{ if (!client.writableEnded) abort.abort() })
    client.on('close',()=>{ if (!client.writableFinished) abort.abort() })
    client.setTimeout(8000,()=>client.destroy())
    client.setEncoding('utf8')
    client.on('data',async chunk=>{
      if (received) return client.destroy()
      buf+=chunk
      if (Buffer.byteLength(buf)>8192) return client.destroy()
      if (!buf.includes('\n')) return
      received=true
      client.setTimeout(240000)
      try {
        const result=await handle(JSON.parse(buf),abort.signal)
        if (!client.destroyed) client.end(JSON.stringify(result)+'\n')
      } catch (e) {
        const error=publicMessages.test(e.message) ? e.message : 'Invalid or unavailable request'
        if (!client.destroyed) client.end(JSON.stringify({error})+'\n')
      } finally { buf='' }
    })
  })
  server.listen(socket)
  await once(server,'listening')
  fs.chmodSync(socket,0o600)
  return server
}
