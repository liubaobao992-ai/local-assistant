"""Pass a single confirmed assignment along Orca's normal structured send path.

Nothing is put into the transcript or the user's draft. These version-pinned
anchors are checked for uniqueness in both the release and the editable fork.
"""
from draft_patch import PICKER, SOURCE

CLIENT="out/renderer/assets/client-CbSR-CuJ.js"
SEND="out/renderer/assets/structured-agent-session-delivery-notices-CI7NqgRm.js"
BACK="out/main/chunks/packed-backend-Xk6-fdy8.js"
FRONT="src/renderer/src/components/native-chat/"
DELIVERY=FRONT+"session/structured/delivery/"
SUBMIT=FRONT+"composer/submit/"


def install(read, put, once):
    def patch(path,*pairs):
        text=read(path)
        for before,after in pairs:
            text=once(text,before,after)
        return text
    anchor="let O=ye(r),k=!1,A,j=!1;"
    hook="""let studioTicket;
    if(n==="studio-local"&&o.runtime==="local"&&!o.runtimeEnvironmentId&&!b&&!y&&!x&&
        r==="agent-session:"+o.sessionId){
      const waiting=studioBeforeSend(o,{raw:v,text:e,reply:!!E,images:g.length});
      if(waiting){
        studioTicket=await waiting;
        if(!studioTicket)return false;
        if(!C()||s()||!studioTicket.valid()){
          studioTicket.settled(false);
          return false
        }
      }
    }
    """
    handle="""handle.studioSubmit=()=>{
        if(q||tt||Ze.active||!studioCanAsk(T))return false
        at()
        return true
      }
      """
    text=patch(PICKER,
        (anchor,hook+anchor),
        ("id(o,e,g,wi(O.draft?.document),{...m,",
         "id(o,e,g,wi(O.draft?.document),{...m,...studioTicket?{studioClientMessageId:studioTicket.id}:{},"),
        ("N||M?.release(),B(r,O)","N||M?.release(),B(r,O),studioTicket?.settled(N)"),
        ("handle.studioDraft=()=>({input:ie.current,",handle+"handle.studioDraft=()=>({input:ie.current,"),
        ("reply:!!studioReply(M),staged:studioStaged(M),",
         "reply:!!studioReply(M),replyId:studioReply(M)?.id,staged:studioStaged(M),"),
        ("return ()=>{delete handle.studioDraft}","return ()=>{delete handle.studioDraft;delete handle.studioSubmit}"))
    put(PICKER,text+'\nimport {studioBeforeSend,studioCanAsk} from "./assistant.js";\n')
    put(SEND,patch(SEND,("onCreated:r?.onCreated,text:e,attachments:i,",
                        "onCreated:r?.onCreated,studioClientMessageId:r?.studioClientMessageId,text:e,attachments:i,")))
    put(CLIENT,patch(CLIENT,("clientMessageId:QFt(Bv),sessionId:e.sessionId,body:BD(e.text,t,e.skills)",
                           "clientMessageId:e.studioClientMessageId??QFt(Bv),sessionId:e.sessionId,body:BD(e.text,t,e.skills)")))
    old="function PKa(e,t,n,r,i){let a=e.lane.translator.injectsPromptIdentity?{promptId:n,requestId:n}:void 0,"
    new="""function PKa(e,t,n,r,i){let a=e.lane.translator.injectsPromptIdentity?{promptId:n,requestId:n}:void 0;
    if(e.lane.deps.agent==="studio-local")a={...a,studioClientMessageId:t.send.clientMessageId,studioChatId:e.lane.deps.sessionId};
    let """
    naming="if(l=p.vn(XMr(l)),!A.An(l)||!m(n))return null;"
    title='if(o)l=require("../studio/chat-title.cjs").chatTitleSeed(a,l);'
    put(BACK,patch(BACK,(old,new),(naming,title+naming)))


def export(tree,edit):
    (tree/'src/main/studio/chat-title.d.cts').write_text(
        "export function chatTitleSeed(record:{provider:string,location:{executionHostId:string}},text:string):string\n")
    edit("src/main/native-chat/structured-chat-naming.ts",
         ("import { hasStructuredChatPromptText }", "import { chatTitleSeed } from '../studio/chat-title.cjs'\nimport { hasStructuredChatPromptText }"),
         ("    firstPrompt = ownRetainedString(clampConversationNameFirstPrompt(firstPrompt))",
          "    if (automatic) firstPrompt = chatTitleSeed(record, firstPrompt)\n    firstPrompt = ownRetainedString(clampConversationNameFirstPrompt(firstPrompt))"))
    edit("src/renderer/src/components/studio/Assistant.d.ts",
         ("export function createLocalActions", """export function studioCanAsk(transport: object): boolean
export function studioBeforeSend(transport: object, draft: {raw:string,text:string,reply:boolean,images:number}):
  Promise<{id:string,valid():boolean,settled(accepted:boolean):void}|null>|null
export function createLocalActions"""))
    edit(SOURCE,("import { forwardRef,", "import { studioCanAsk } from '@/components/studio/Assistant'\nimport { forwardRef,"),
         ("        studioDraft: () => ({", """        studioSubmit: () => {
          if (disabled || sendHeld || goalMode.active || !studioCanAsk(structuredTransport)) return false
          send()
          return true
        },
        studioDraft: () => ({"""),
         ("          reply: Boolean(studioReply(draftScopeKey)),","          reply: Boolean(studioReply(draftScopeKey)),\n          replyId: studioReply(draftScopeKey)?.id,"),
         ("return () => { Reflect.deleteProperty(local, 'studioDraft') }",
          "return () => { Reflect.deleteProperty(local, 'studioDraft'); Reflect.deleteProperty(local, 'studioSubmit') }"))
    anchor="      const submission = captureNativeChatComposerSubmission(draftScopeKey)"
    edit(SUBMIT+'use-native-chat-structured-composer-send.ts',
         ("export function useNativeChatStructuredComposerSend(", """import { studioBeforeSend } from '@/components/studio/Assistant'

export function useNativeChatStructuredComposerSend("""),
         (anchor,"""      let studioTicket: NonNullable<Awaited<ReturnType<typeof studioBeforeSend>>> | undefined
      if (agent === 'studio-local' && structuredTransport.runtime === 'local' &&
          !structuredTransport.runtimeEnvironmentId && !hostCommand && !pickedModeSkill &&
          !interactionPrefix &&
          draftScopeKey === 'agent-session:' + structuredTransport.sessionId) {
        const waiting = studioBeforeSend(structuredTransport, {
          raw: submittedText, text, reply: !!reply, images: attachments.length
        })
        if (waiting) {
          const ticket = await waiting
          if (!ticket) return false
          if (!isCurrent() || isComposing() || !ticket.valid()) {
            ticket.settled(false)
            return false
          }
          studioTicket = ticket
        }
      }
""" + anchor),
         ("          ...intent,", "          ...intent,\n          ...(studioTicket ? {studioClientMessageId: studioTicket.id} : {}),"),
         ("        .finally(() => {","        .finally(() => {\n          studioTicket?.settled(transferred)"))
    edit(SUBMIT+'native-chat-structured-composer-dispatch.ts',
         ("'alternate' | 'prepareAttachments' | 'onSettled'","'alternate' | 'studioClientMessageId' | 'prepareAttachments' | 'onSettled'"))
    edit(DELIVERY+'structured-agent-session-send-slot.ts',
         ("  onCreated?: (clientMessageId: string) => void","  studioClientMessageId?: string\n  onCreated?: (clientMessageId: string) => void"),
         ("  | 'onCreated'","  | 'studioClientMessageId'\n  | 'onCreated'"),
         ("clientMessageId: createStructuredAgentSessionOperationId(createBrowserUuid),",
          "clientMessageId: input.studioClientMessageId ?? createStructuredAgentSessionOperationId(createBrowserUuid),"))
    edit(DELIVERY+'use-structured-agent-session-sends.ts',
         ("        onCreated: request?.onCreated,", "        onCreated: request?.onCreated,\n        studioClientMessageId: request?.studioClientMessageId,"))
    edit("src/main/acp/journal/acp-structured-lane.ts",
         ("export class AcpStructuredLane {","""export class AcpStructuredLane {
  get studioLocalId(): string | undefined {
    return this.deps.agent === 'studio-local' ? this.deps.sessionId : undefined
  }
"""))
    edit("src/main/acp/turns/acp-structured-turn-settlement.ts",
         ("  const meta = deps.lane.translator.injectsPromptIdentity","  const identity = deps.lane.translator.injectsPromptIdentity"),
         ("  let settled = false","""  const meta = deps.lane.studioLocalId
    ? {...identity, studioClientMessageId: entry.send.clientMessageId, studioChatId: deps.lane.studioLocalId}
    : identity
  let settled = false"""))
