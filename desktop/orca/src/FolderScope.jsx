// Reuse the host dialog for focus trapping, Escape, screen readers, and
// nested modal ownership. The two actions use the ordinary folder/Git flows.
export function createFolderScope(React,{Dialog,DialogContent,DialogTitle,DialogDescription}){
  function Review({path,parent,onFolder,onParent,onCancel}){
    const [whole,setWhole]=React.useState(false)
    const name=React.useId()
    const sent=React.useRef(false)
    function submit(event){
      event.preventDefault()
      if(sent.current)return
      sent.current=true
      if(whole)onParent()
      else onFolder()
    }
    return <Dialog open onOpenChange={open=>{if(!open)onCancel()}}>
      <DialogContent className="pw-scope" showCloseButton={false}>
        <DialogTitle>要打开哪一部分？</DialogTitle>
        <DialogDescription>这个文件夹属于一个更大的 Git 项目。选好范围后再打开。</DialogDescription>
        <form onSubmit={submit}>
          <fieldset>
            <legend className="sr-only">项目范围</legend>
            <label>
              <input type="radio" name={name} value="folder" checked={!whole} onChange={()=>setWhole(false)}/>
              <span>
                <strong>只打开所选文件夹</strong>
                <span className="pw-scope-path" dir="auto">{path}</span>
                <span>在这个文件夹里查看、编辑和搜索文件。</span>
              </span>
            </label>
            <label>
              <input type="radio" name={name} value="parent" checked={whole} onChange={()=>setWhole(true)}/>
              <span>
                <strong>打开整个项目</strong>
                <span className="pw-scope-path" dir="auto">{parent}</span>
                <span>包含项目里的其他文件夹，支持 Git 版本管理。</span>
              </span>
            </label>
          </fieldset>
          <div className="pw-scope-actions">
            <button type="button" className="pw-scope-cancel" onClick={onCancel}>取消</button>
            <button type="submit">{whole?'打开整个项目':'只打开文件夹'}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  }
  // A second request is always a new decision, even inside one modal slot.
  return props=><Review key={JSON.stringify([props.path,props.parent])} {...props}/>
}
