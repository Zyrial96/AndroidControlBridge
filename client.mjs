import net from 'node:net'
import {socketPath} from './runtime.mjs'
export function call(request,{timeout=205000,socket=socketPath}={}) {
  return new Promise((ok,fail)=>{
    let buf=''
    const c=net.connect(socket,()=>c.write(JSON.stringify(request)+'\n'))
    c.setEncoding('utf8')
    c.setTimeout(timeout,()=>c.destroy(new Error('Bridge timeout. Check state before retrying.')))
    c.on('error',fail).on('data',d=>{
      buf+=d
      if (buf.length>16000000) c.destroy(new Error('Oversized bridge response'))
    }).on('end',()=>{
      try {ok(JSON.parse(buf))} catch {fail(Error('Bridge reply incomplete. Check status.'))}
    })
  })
}
