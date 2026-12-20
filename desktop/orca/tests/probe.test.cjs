'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {createModelProbe}=require('../src/model-probe.cjs')
test('A manual model check is deduplicated, receives no chat material and never echoes raw errors',async()=>{
  let requests=0,complete
  const found={service:'本机',automatic:'local/模型',count:2}
  const probe=createModelProbe('/engine',(exe,args,options,finish)=>{
    assert.equal(exe,'/usr/bin/python3')
    assert.deepEqual(args,['-I','-B','/engine/studio_aside.py','--catalog'])
    assert.deepEqual(Object.keys(options.env),['PATH','LANG'])
    requests++
    complete=finish
    return {}
  })
  const p=probe(),another=probe()
  assert.equal(p,another)
  assert.equal(requests,1)
  complete(null,JSON.stringify({catalog:{...found,other:'ignored'}}))
  assert.deepEqual(await p,found)
  for(const bad of ['no catalog','{"catalog":null}',JSON.stringify({catalog:{...found,automatic:'bad\u202Edata'}})]){
    const next=probe()
    complete(null,bad)
    assert.equal(await next,null)
  }
  const retry=probe()
  complete(Error('private information'),'')
  assert.equal(await retry,null)
  assert.equal(requests,5)
})
