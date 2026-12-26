import {call} from './client.mjs'
import {roleName} from './catalog.mjs'
const role=process.argv[2]
try {
  if (role==='health') {
    const result=await call({op:'status'},{timeout:6500})
    console.log(JSON.stringify(result))
    process.exitCode=result.ready?0:1
  } else {
    roleName.parse(role)
    let data=''
    process.stdin.setEncoding('utf8')
    for await(const chunk of process.stdin) {
      data+=chunk
      if (Buffer.byteLength(data)>8000) throw Error()
    }
    const a=JSON.parse(data)
    if (Object.hasOwn(a,'role')) throw Error()
    console.log(JSON.stringify(await call({...a,role})))
  }
} catch {
  console.log(JSON.stringify({ready:false,error:'Check service, role, private socket and input format'}))
  process.exitCode=1
}
