"""Expose Orca's own text coordinates on this local structured composer's handle.

The same layout effect runs after Orca forwards the handle in both builds. Never
infer a draft from DOM labels (file chips, multiline text and IME are lossy).
"""

PICKER = 'out/renderer/assets/NativeChatComposer-DEGgYX84.js'
ADAPTER = 'out/renderer/assets/use-native-chat-picker-state-mDcH3G1f.js'
SOURCE = 'src/renderer/src/components/native-chat/composer/NativeChatComposerPane.tsx'
EDITOR = 'src/renderer/src/components/native-chat/composer/editor/'

# A single undoable native edit, validated before dispatch. No clipboard, file
# picker, upload, attachment intake, or send path is involved in a restoration.
RESTORE = """      if (isNativeChatComposerEditorDisposed(editor) || !editor.isEditable ||
          editor.view.composing || !scopeKey?.startsWith('agent-session:')) return false
      const content = editor.schema.nodeFromJSON(document)
      content.check()
      const tr = closeHistory(editor.state.tr)
      const end = tr.doc.content.size - 1
      tr.replaceRange(append ? end : 1, end, new Slice(content.content, 1, 1))
      if (promptText(tr.doc) !== expected) return false
      editor.view.dispatch(tr.scrollIntoView())
      return true
    },
"""


def install(read, put):
    text = read(PICKER)
    anchor = 'let ut=Eo(lt),dt='
    for marker in (anchor, 'L2 as D,', 'T$ as ae,', '_4 as xe,', 'attachmentScopeKey:M,allowWithoutTarget:!!T',
                   'pastedTextSaving:Y.pastedTextSaving', 'goalActive:Ze.active',
                   'editSession:a,root:Me,handle:je,ref:t,draftScopeKey:M,agent:l,'):
        if text.count(marker) != 1:
            raise ValueError(f'草稿接口版本不匹配 ({marker})')
    hook = """(0,Z.useLayoutEffect)(()=>{
      const handle=je.current
      if(!handle||l!=="studio-local"||a||T?.runtime!=="local"||T.runtimeEnvironmentId||
         M!=="agent-session:"+T.sessionId)return
      handle.studioDraft=()=>({input:ie.current,record:studioReadDraft(M),sessionId:T.sessionId,
        workspace:T.worktreeId,reply:!!studioReply(M),staged:studioStaged(M),
        pending:Y.pastedTextSaving,images:De.length,goal:Ze.active})
      return ()=>{delete handle.studioDraft}
    });"""
    put(PICKER, text.replace(anchor, hook + anchor) +
        '\nimport {L2 as studioReadDraft,T$ as studioReply,_4 as studioStaged} from "./client-CbSR-CuJ.js";\n')
    text = read(ADAPTER)
    anchor = 'applyTextEdit:t=>!In(e)&&Rn(e,t),'
    for marker in (anchor, 'function rl({editor:e,scopeKey:t,', 'let{doc:a}=e.state,o=Vn(a);',
                   'new xi(p.content,1,1)', 'stagePastedText:a(t=>{let n={type:Tn.name,attrs:{token:t}};e.view.dispatch(ta(e.state.tr))'):
        if text.count(marker) != 1:
            raise ValueError(f'草稿文件引用接口版本不匹配 ({marker})')
    method = """studioRestore:(document,expected,append)=>{
      const editor=e,scopeKey=t,isNativeChatComposerEditorDisposed=In,
        closeHistory=ta,Slice=xi,promptText=Vn
""" + RESTORE
    put(ADAPTER, text.replace(anchor, anchor + method))


def export(tree, edit):
    anchor = '    const interrupt = useNativeChatComposerInterrupt({'
    hook = """    useLayoutEffect(() => {
      const handle = localHandle.current
      if (!handle || agent !== 'studio-local' || editSession ||
        structuredTransport?.runtime !== 'local' || structuredTransport.runtimeEnvironmentId ||
        draftScopeKey !== 'agent-session:' + structuredTransport.sessionId) {
        return
      }
      const local = Object.assign(handle, {
        studioDraft: () => ({
          input: textareaRef.current,
          record: studioReadDraft(draftScopeKey),
          sessionId: structuredTransport.sessionId,
          workspace: structuredTransport.worktreeId,
          reply: Boolean(studioReply(draftScopeKey)),
          staged: studioStaged(draftScopeKey),
          pending: attachments.pastedTextSaving,
          images: imageAttachments.length,
          goal: goalMode.active
        })
      })
      return () => { Reflect.deleteProperty(local, 'studioDraft') }
    })

"""
    edit(SOURCE, ("import { forwardRef, useCallback, useRef } from 'react'",
                  "import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react'\n"
                  "import { readNativeChatComposerDraft as studioReadDraft } from '../drafts/native-chat-composer-draft-store'\n"
                  "import { hasNativeChatStagedFiles as studioStaged } from '../drafts/native-chat-draft-attachment-staging'\n"
                  "import { readNativeChatReplyTarget as studioReply } from './reply/native-chat-reply-target'"),
         (anchor, hook + anchor))
    anchor = '  applyTextEdit?: (edit: MarkdownTextEdit) => boolean'
    edit(EDITOR+'native-chat-composer-input.ts',
         (anchor, anchor + '\n  studioRestore?: (document: unknown, expected: string, append: boolean) => boolean'))
    anchor = '    applyTextEdit: (edit) =>'
    edit(EDITOR+'native-chat-prompt-input-adapter.ts',
         (anchor, '    studioRestore: (document, expected, append) => {\n' + RESTORE + anchor))
