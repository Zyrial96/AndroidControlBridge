import {catalog,search,apk} from './catalog.mjs'
import {setTimeout as wait} from 'node:timers/promises'
const environment=String.raw`export $(tr "\000" "\n" </proc/$(pidof zygote64)/environ |grep -E "^(ANDROID_|BOOTCLASSPATH|EXTERNAL_STORAGE|DEX2OAT)" |grep -v SOCKET); `
async function run(p,...args){
 const r=await p.evaluate(([c,...args])=>window.phone.exec(c,args,{signal:AbortSignal.timeout(45000)}),args.map(String))
 if(r.exitCode!==0)throw Error(r.stderr||r.stdout||'Android command failed')
 return r.stdout.trim()
}
async function save(p,grant){
 grant.assertCurrent()
 await run(p,'input','keyevent','HOME')
 await wait(3000)
 grant.assertCurrent()
 await p.locator('#row-save').click()
 const confirm=p.getByRole('button',{name:'Replace',exact:true})
 if(await confirm.isVisible() || await confirm.waitFor({timeout:2500}).then(()=>true,()=>false)) {grant.assertCurrent();await confirm.click()}
 await p.waitForFunction(()=>/Saved in this browser|Android is still drawing|Save failed/.test(document.body.innerText),null,{timeout:150000})
 if(!(await p.locator('body').innerText()).includes('Saved in this browser'))throw Error('Save failed, retry later')
}
async function ensure(s,id,grant){
 if(!/^[a-zA-Z]\w*(\.\w+)+$/.test(id))throw Error('Use an exact Android package id')
 const p=s.page
 const present=async()=> (await run(p,'pm','list','packages',id)).split('\n').includes('package:'+id)
 const existed=await present()
 let source
 if(!existed){
  const row=(await catalog()).get(id)
  if(!row)throw Error('No eligible F-Droid build. Check the exact publisher and free listing in Aurora Store. Stop for login, payment or permissions.')
  const file=await apk(row)
  if(await present())throw Error('Package appeared during download. Recheck before continuing.')
  grant.assertCurrent()
  await p.locator('#apkfile').setInputFiles(file)
  await p.waitForFunction(()=>document.body.innerText.includes('Installing…'),null,{timeout:10000}).catch(()=>{})
  await p.waitForFunction(()=>!document.body.innerText.includes('Installing…'),null,{timeout:150000})
  if(!(await present()))throw Error('Installation not confirmed by Android')
  source={repo:'F-Droid',version:row.version,sha256:row.file.sha256}
 }
 grant.assertCurrent()
 await routeAction(s,{op:'launch',value:id},grant)
 await wait(3000)
 const focus=async()=> (await run(p,'sh','-c','dumpsys window | grep -m1 mCurrentFocus')).includes(' '+id+'/')
 const ui=await routeAction(s,{op:'ui'}).catch(()=>'')
 const foreground=await focus()
 const result={id,source,installed:true,previouslyInstalled:existed,foreground,uiReadable:foreground&&ui.length>0}
 if(!existed&&foreground&&ui){
  await save(p,grant)
  result.saved=true
  grant.assertCurrent()
  await routeAction(s,{op:'launch',value:id},grant)
  await wait(2000)
  result.reopened=await focus()
 }
 result.next='Inspect ui or screen and test a harmless app-specific function. Stop before login, permissions, payment or subscription.'
 return result
}
export async function routeAction(s,a,grant){
 const p=s.page
 const cmd=(...args)=>run(p,...args)
 const sh=script=>cmd('sh','-c',script)
 const arg=String(a.value??'')
 switch(a.op){
 case 'apps': return cmd('pm','list','packages')
 case 'launch':{
 if(arg.startsWith('find:'))return {source:'F-Droid',matches:await search(arg.slice(5)),next:'Use launch value ensure:exact.package.id for an unambiguous required free app.'}
 if(arg.startsWith('ensure:'))return ensure(s,arg.slice(7),grant)
 if(!/^[a-zA-Z][\w]*(\.[\w]+)+$/.test(arg))throw Error('Invalid package')
 const component=(await cmd('cmd','package','resolve-activity','--brief','-a','android.intent.action.MAIN','-c','android.intent.category.LAUNCHER',arg)).split('\n').at(-1)
 if(!component.startsWith(arg+'/'))throw Error('No launcher. For a required missing free app use launch with ensure:'+arg+' or find:app name. Never enter credentials or pay.')
 grant.assertCurrent()
 return cmd('am','start','-n',component)
 }
 case 'screen':{
 const shot=p.locator('#fb')
 const {width,height}=await shot.boundingBox()
 return {width,height,android:'1080x1920',png:(await shot.screenshot()).toString('base64')}
 }
 case 'ui':{
 const xml=await sh(environment+'f=/data/local/tmp/shared-$$.xml; trap "rm -f $f" EXIT; uiautomator dump --compressed "$f" >/dev/null && cat "$f"')
 if(!xml.includes('<hierarchy'))throw Error('UI unavailable, use screen')
 return p.evaluate(xml=>Array.from(new DOMParser().parseFromString(xml,'text/xml').querySelectorAll('node')).map(n=>{
 const g=k=>n.getAttribute(k)
 return [g('class').split('.').pop(),g('bounds'),g('password')==='true'?'***':g('text'),g('password')==='true'?'':g('content-desc'),g('resource-id'),g('clickable')==='true'?'tap':''].filter(Boolean).join(' ')
 }).join('\n').slice(0,32000),xml)
 }
 case 'tap': case 'swipe':{
 const points=a.points
 if(!Array.isArray(points)||points.length!==(a.op==='tap'?2:4)||!points.every((x,i)=>Number.isInteger(x)&&x>=0&&x<(i%2?1920:1080)))throw Error('Use Android coordinates 1080x1920')
 return cmd('input',a.op,...points,...(a.op==='swipe'?[350]:[]))
 }
 case 'type':
 if(!/^[ -~]{1,500}$/.test(arg)||arg.includes('%s'))throw Error('Use printable ASCII without %s')
 return cmd('input','text',arg.replaceAll(' ','%s'))
 case 'key':
 if(!['HOME','BACK','ENTER','DEL','APP_SWITCH','NOTIFICATION','KEYCODE_ALL_APPS'].includes(arg))throw Error('Invalid key')
 return cmd('input','keyevent',arg)
 case 'notifications':return sh('dumpsys notification | grep "NotificationRecord(" |head -40')
 case 'files':return cmd('ls','-la','/sdcard/Download')
 case 'install':{
 grant.assertCurrent()
 await p.locator('#apkfile').setInputFiles({name:arg,mimeType:'application/vnd.android.package-archive',buffer:grant.buffer})
 await p.waitForFunction(()=>document.body.innerText.includes('Installing…'),null,{timeout:10000})
 await p.waitForFunction(()=>!document.body.innerText.includes('Installing…'),null,{timeout:150000})
 return 'install finished, verify the expected package with apps'
 }
 case 'save':await save(p,grant);return 'saved'
 default:throw Error('Unknown action')
 }
}
