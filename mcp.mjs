import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {parseRequest, operations, mcpFields, roleName} from './catalog.mjs'

const description='Shared Android 17. Use existing integrations first. Acquire before use, renew during long tasks and release when done. Supply a stable requestId for launch, input, install and save. Use ui coordinates 1080x1920. Do not retry an uncertain input with a new ID. Only use approved apps and exact packages. Stop before credentials, payment, sending, permissions or account changes.'

// A single trusted MCP transport owns its leases. Never include a lease in tool results.
export function makeMcp(role,send) {
  roleName.parse(role)
  const server=new McpServer({name:'shared-android',version:'2.0.0'})
  const leases=new Map()
  async function run(input) {
    try {
      const request={...input,role}
      if (!['status','acquire'].includes(input.op)) request.lease=leases.get(input.task)
      const result=await send(parseRequest(request))
      if (result?.error) return {isError:true,content:[{type:'text',text:result.error}]}
      if (input.op==='acquire') leases.set(input.task,result.lease)
      if (input.op==='release') leases.delete(input.task)
      const content=[{type:'text',text:typeof result==='string'?result:JSON.stringify({...result,png:undefined,lease:undefined})}]
      if (result?.png) content.push({type:'image',mimeType:'image/png',data:result.png})
      return {content}
    } catch {return {isError:true,content:[{type:'text',text:'Invalid command or missing lease. Check status and acquire first.'}]}}
  }
  if(role==='hermes') {
    server.registerTool('phone',{description,inputSchema:z.strictObject(mcpFields)},run)
  } else {
    const groups={
      android_status:['status'],
      android_read:Object.keys(operations).filter(op=>['read','view'].includes(operations[op].access)),
      android_control:Object.keys(operations).filter(op=>op!=='status' && !['read','view'].includes(operations[op].access))
    }
    for(const [name,ops] of Object.entries(groups)) {
      const readOnlyHint=name!=='android_control'
      const fields=readOnlyHint?{task:mcpFields.task}:mcpFields
      server.registerTool(name,{description,inputSchema:z.strictObject({...fields,op:z.enum(ops)}),
        annotations:{readOnlyHint,destructiveHint:!readOnlyHint,openWorldHint:true}},run)
    }
  }
  return server
}
export async function serve(role,send) {
  await makeMcp(role,send).connect(new StdioServerTransport())
}
