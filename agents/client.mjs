import {execFile} from 'node:child_process'
export function call({role,...request}){
  if (role!=='hermes') throw Error('Wrong role')
  const host=process.env.BRIDGE_SSH
  if (!host || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(host)) throw Error('Set BRIDGE_SSH to a private SSH alias')
  return new Promise((resolve,reject)=>{
    const child=execFile('/usr/bin/ssh',['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=8',host,
      'docker exec -i WasmDroid node bridge.mjs hermes'],{timeout:205000,maxBuffer:16000000},(err,out)=>{
      if(err) return reject(Error('Bridge transport unavailable'))
      try {resolve(JSON.parse(out))} catch {reject(Error('Incomplete bridge reply'))}
    })
    child.stdin.on('error',reject)
    child.stdin.end(JSON.stringify(request))
  })
}
