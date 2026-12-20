const {test}=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {buildSync}=require('esbuild')

test('the editable release resolves the local agent from the running copy or development tree',async()=>{
  const {outputFiles}=buildSync({
    entryPoints:[join(__dirname,'../src/studio-executable.ts')],
    platform:'node',bundle:true,write:false,format:'esm'
  })
  const {studioExecutable}=await import('data:text/javascript;base64,'+
    Buffer.from(outputFiles[0].contents).toString('base64'))
  const cwd=()=>'/work/local agent'
  const dev='/work/local agent/resources/darwin/bin/studio-local'
  const resourcesPath='/Apps/本地助手.app/Contents/Resources'
  assert.equal(studioExecutable({cwd,resourcesPath}),resourcesPath+'/bin/studio-local')
  assert.equal(studioExecutable({cwd,resourcesPath,defaultApp:true}),dev)
  assert.equal(studioExecutable({cwd}),dev)
  assert.equal(studioExecutable(),join(process.cwd(),'resources/darwin/bin/studio-local'))
})
