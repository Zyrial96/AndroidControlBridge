import {test} from 'node:test'
import assert from 'node:assert/strict'
import {candidate,validate} from './catalog.mjs'
const file={size:3,sha256:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',name:'/org.example_2.apk'}
const manifest={usesSdk:{targetSdkVersion:35},versionCode:2,signer:{sha256:['trusted']}}
const pick=v=>candidate('org.example',{metadata:{preferredSigner:'trusted'},versions:{test:{file,manifest,...v}}})
test('size and integrity',()=>{
 assert.equal(validate(Buffer.from('abc'),file).toString(),'abc')
 for(const text of ['abd','abcd'])assert.throws(()=>validate(Buffer.from(text),file))
})
test('stable and signed Android 17 APK',()=>assert.ok(pick({})))
for(const [name,v] of Object.entries({
 path:{file:{...file,name:'/../org.example_2.apk'}},otherSigner:{manifest:{...manifest,signer:{sha256:['other']}}},
 beta:{releaseChannels:['Beta']},x86:{manifest:{...manifest,nativecode:['x86']}},
 tooNew:{manifest:{...manifest,usesSdk:{minSdkVersion:38,targetSdkVersion:38}}},antiFeatures:{antiFeatures:{Tracking:{}}}
}))test('reject '+name,()=>assert.equal(pick(v),undefined))
