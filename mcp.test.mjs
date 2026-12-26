import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {operations} from './catalog.mjs'
import {listen} from './server.mjs'
import {createController} from './lease.mjs'
import {routeAction} from './actions.mjs'

const task='wasm_mcp_contract'
for(const role of ['dot','hermes']) {
  test('real '+role+' stdio exposes the complete contract and keeps leases private',async t=>{
    const dir=fs.mkdtempSync(path.join(tmpdir(),'ac-'))
    const socket=path.join(dir,'s')
    const actions=[]
    const service=await listen(createController({
      ready:async()=>true,authorize:()=>({expires:Date.now()+60000}),
      execute:async a=>{actions.push(a.op);return a.op==='screen'?{png:'AA==',width:1,height:1}:'ok'}
    }),socket)
    const client=new Client({name:'lab',version:'1.0'})
    const transport=new StdioClientTransport({command:process.execPath,args:[role+'-client.mjs'],
      env:{BRIDGE_SOCKET:socket,BRIDGE_DATA:dir}})
    t.after(async()=>{
      await client.close()
      service.close()
      fs.rmSync(dir,{recursive:true,force:true})
    })
    await client.connect(transport)
    const {tools}=await client.listTools()
    const targets=new Map()
    for (const tool of tools) for (const name of tool.inputSchema.properties.op.enum || [tool.inputSchema.properties.op.const]) {
      assert.equal(targets.has(name),false)
      targets.set(name,tool.name)
    }
    assert.deepEqual([...targets.keys()].sort(),Object.keys(operations).sort())
    const run=(op,args={})=>client.callTool({name:targets.get(op),arguments:{task,op,...args}})
    assert.equal(JSON.parse((await run('status')).content[0].text).ready,true)
    const acquired=JSON.parse((await run('acquire')).content[0].text)
    assert.equal(acquired.locked,true)
    assert.equal('lease' in acquired,false)
    for (const params of [{points:[50,1920]}, {points:[40,30],lease:'forged'}, {points:[1,1],value:'extra'}])
      assert.equal((await run('tap',{...params,requestId:'mcp_invalid'})).isError,true)
    assert.equal(actions.length,0)
    const examples={key:{value:'HOME'}, type:{value:'hello'}, launch:{value:'local.shared.probe'},
      install:{value:'probe.apk'}, tap:{points:[10,5]},swipe:{points:[10,20,30,40]}}
    for (const [op,entry] of Object.entries(operations)) {
      if (entry.access==='control') continue
      const result=await run(op,{...examples[op],...(['input','confirm'].includes(entry.access)?{requestId:'qa_action_'+op}:{})})
      assert.ok(!result.isError,op)
      if(op==='screen') {
        assert.equal(result.content[1].type,'image')
        assert.doesNotMatch(result.content[0].text,/AA==/)
      }
    }
    assert.ok(!(await run('renew')).isError)
    assert.equal((await run('release')).content[0].text,'released')
    assert.deepEqual(actions,Object.keys(operations).filter(op=>operations[op].access!=='control'))
  })
}

test('device switch implements the exact command catalogue',()=>{
  const routed=[...routeAction.toString().matchAll(/case '([a-z]+)'/g)].map(m=>m[1]).sort()
  assert.deepEqual(routed,Object.keys(operations).filter(k=>operations[k].access!=='control').sort())
})
