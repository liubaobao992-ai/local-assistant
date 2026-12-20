'use strict'
const {modelEnv}=require('./planning.cjs')
const {execFile}=require('node:child_process')
const {join}=require('node:path')

// Only a manual check reads the local catalog. One in-flight probe per app.
// A visible model in the catalog does not guarantee successful inference.
function createModelProbe(engine,launch=execFile){
  let pending
  return function probe(){
    if(pending)return pending
    pending=new Promise(resolve=>{
      const child=launch('/usr/bin/python3',['-I','-B',join(engine,'studio_aside.py'),'--catalog'],
        {cwd:engine,env:modelEnv(),maxBuffer:8192,timeout:16000,encoding:'utf8'},
        (err,out)=>{
          if(err)return resolve(null)
          try{
            const {catalog}=JSON.parse(out)
            const {service,count,automatic}=catalog
            if(typeof service!=='string'||!service||service.length>60||typeof automatic!=='string'||
               !automatic||automatic.length>252||/[\p{Cc}\p{Bidi_Control}]/u.test(service+automatic)||
               !Number.isSafeInteger(count)||count<1)return resolve(null)
            resolve({service,count,automatic})
          }catch{resolve(null)}
        })
      child.stdin?.end()
    }).catch(()=>null).finally(()=>{pending=null})
    return pending
  }
}
module.exports={createModelProbe}
