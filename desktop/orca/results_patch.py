"""Studio-only transcript integration for the verified Orca 1.4.310 release and source tree."""
from pathlib import Path
import shutil

SRC = Path(__file__).resolve().parent / "src"
ASSETS = "out/renderer/assets/"
VIEW = ASSETS + "NativeChatView-DEjWY8A6.js"
ROWS = ASSETS + "structured-agent-session-delivery-notices-CI7NqgRm.js"
BOOT = """
import { createStudioResults } from "./results.js";
const StudioResults = createStudioResults(Z);
"""


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise ValueError("Orca 聊天记录版本不匹配 " + old[:80])
    return text.replace(old, new)


def patch_view(text):
    start = "function A0(e){let t=(0,Q.c)(237),{ref:n,session:r,journalItems:i,"
    wrapper = ("function A0(e){return (0,$.jsx)(StudioResults.Scope,{view:e,"
               "children:(0,$.jsx)(StudioTranscriptBody,{...e})})}")
    text = replace_once(text, start, wrapper + start.replace("A0", "StudioTranscriptBody"))
    text = replace_once(text, "[I,L]=qg(F),{hasMore:R", "[I,L]=StudioResults.useTurns(qg(F)),{hasMore:R")
    return text + BOOT


def patch_rows(text):
    old = "LE({rows:x.map((t,n)=>NE(t,a[n],s.get(t.id),e.botAnswers)),settledTurnKeys:v,expandedTurnKeys:d})"
    text = replace_once(text, old, "studioFold(LE," + old[3:-1] + ",x,s)")
    text = replace_once(text, "kf(S,a?!0:d),T=(0,Z.useContext)(If)",
                        "kf(...StudioResults.useDisclosure(S,a?!0:d,n)),T=(0,Z.useContext)(If)")
    text = replace_once(text, "work:A,askIsActive:j,live:M,callCount:N,", "work:A,askIsActive:j,live:studioLive,callCount:N,")
    text = replace_once(text, "interruptedCallCount:z}=O,B;t[12]===A?", "interruptedCallCount:z}=O,studioRecord=StudioResults.useStepRecords(A),M=!studioRecord&&studioLive,B;t[12]===A?")
    text = replace_once(text, "let ee=K,q;t[24]!==N||t[25]!==P||t[26]!==b?", "let ee=studioRecord??K,q;t[24]!==N||t[25]!==P||t[26]!==b?")
    text = replace_once(text, "{open:o,setOpen:s}=kf(i,!1),c;t[0]!==n||t[1]!==r?",
                        "{open:o,setOpen:s}=kf(...StudioResults.useDisclosure(i,!1,[n,r],!0)),c;t[0]!==n||t[1]!==r?")
    # A single system plan can opt into the local presentation.
    anchor = "suppressUsageLimitRow:p.length===1}),n;return t[72]===e?"
    plan = ("if(D.presentation===`plan-document`&&p.length===1)"
            "e=(0,$.jsx)(StudioResults.Plan,{working:o,findContext:Df,scrollContext:If,disclosureContext:jf,children:e});")
    text = replace_once(text, anchor, anchor.replace(";return", ";" + plan + "return"))
    # Leave the original paced Markdown element intact for copying, find and the original view.
    start = "R=O?(0,$.jsx)(R0,{rowKey:c.id,"
    end = "streaming:w}):null,t[10]=S,t[11]=c.id,"
    text = replace_once(text, start, "R=O?(0,$.jsx)(StudioResults.Reply,{Markdown:Rd,findContext:Df,scrollContext:If,disclosureContext:jf,children:" + start[4:])
    text = replace_once(text, end, end.replace("}):null", "})}):null"))
    return text + BOOT + 'import { studioFold } from "./results.js";\n'


def install(read, put):
    updated = {
        VIEW: patch_view(read(VIEW)),
        ROWS: patch_rows(read(ROWS)),
        "out/renderer/index.html": replace_once(read("out/renderer/index.html"), "</head>",
                                                '<link rel="stylesheet" href="./assets/results.css">\n  </head>')
    }
    for name in ("results.js", "results.css"):
        put(ASSETS + name, (SRC / name).read_text(), True)
    for name, content in updated.items():
        put(name, content)


DECLARATIONS = """import type { ComponentType, ReactNode } from 'react'
type StudioResults = {
  Scope: ComponentType<{ view: unknown; children: ReactNode }>
  Reply: ComponentType<{ children: ReactNode; Markdown: unknown; findContext: unknown; scrollContext: unknown; disclosureContext: unknown }>
  Plan: ComponentType<{ children: ReactNode; working: boolean | undefined; findContext: unknown; scrollContext: unknown; disclosureContext: unknown }>
  useTurns<T extends readonly unknown[]>(pair: T): T
  useStepRecords(blocks: readonly unknown[]): string | null
  useDisclosure(key: string | undefined, initial: boolean, blocks: readonly unknown[], line?: boolean): [string | undefined, boolean]
}
export function createStudioResults(react: typeof import('react')): StudioResults
export function studioFold<T, R>(fold: (options: T) => R, config: T, messages: unknown, receipts: unknown): R
"""


def export(tree, edit):
    components = "src/renderer/src/components/"
    chat = components + "native-chat/"
    studio = tree / components / "studio"
    for name in ("Results.jsx", "results.css"):
        shutil.copyfile(SRC / name, studio / name)
    (studio / "Results.d.ts").write_text(DECLARATIONS)
    (studio / "results-entry.ts").write_text("""import * as React from 'react'
import { createStudioResults } from './Results'
import './results.css'
export const StudioResults = createStudioResults(React)
""")
    entry = "import { StudioResults } from '@/components/studio/results-entry'\n"
    edit(chat + "NativeChatMessageList.tsx",
         ("export function NativeChatMessageList({", entry + """export function NativeChatMessageList(view: NativeChatMessageListProps): React.JSX.Element {
  return <StudioResults.Scope view={view}><StudioTranscriptBody {...view} /></StudioResults.Scope>
}

function StudioTranscriptBody({"""),
         (" = useNativeChatExpandedTurns(transcriptKey)", " = StudioResults.useTurns(useNativeChatExpandedTurns(transcriptKey))"))
    edit(chat + "conversation/slots/native-chat-transcript-slots.ts",
         ("import type {\n  NativeChatMessage,", "import { studioFold } from '@/components/studio/Results'\nimport type {\n  NativeChatMessage,"),
         (" = nativeChatTurnFold({\n    rows: foldRows,\n    settledTurnKeys,\n    expandedTurnKeys\n  })",
          " = studioFold(nativeChatTurnFold, { rows: foldRows, settledTurnKeys, expandedTurnKeys }, messages, receipts)"))
    notice = """          <NativeChatNoticeRow
            block={notice}
            messageId={message.id}
            timestamp={message.timestamp}
            agentName={agentName}
            hostAgentName={hostAgentName}
            suppressUsageLimitRow={blocks.length === 1}
          />"""
    edit(chat + "messages/rows/NativeChatMessageRow.tsx",
         ("import { NativeChatNoticeRow }", entry +
          "import { NativeChatToolRunWindowContext } from '../../tools/runs/native-chat-tool-run-window-context'\n"
          "import { NativeChatDisclosureContext } from '../disclosure/native-chat-disclosure-store'\n"
          "import { NativeChatTranscriptScrollContext } from '../../viewport/scroll/native-chat-transcript-scroll-context'\n"
          "import { NativeChatNoticeRow }"),
         ("  if (notice) {\n    return (", "  if (notice) {\n    const noticeRow = (\n" + notice + "\n    )\n    return ("),
         ("        ) : (\n" + notice + "\n        )}", """        ) : notice.presentation === 'plan-document' && blocks.length === 1 ? (
          <StudioResults.Plan working={activeTurnIsWorking} findContext={NativeChatToolRunWindowContext}
            scrollContext={NativeChatTranscriptScrollContext} disclosureContext={NativeChatDisclosureContext}>
            {noticeRow}
          </StudioResults.Plan>
        ) : noticeRow}"""))
    edit(chat + "messages/rows/NativeChatAssistantMessageRow.tsx",
         ("import { NativeChatPacedMarkdown }", entry +
          "import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'\n"
          "import { NativeChatToolRunWindowContext } from '../../tools/runs/native-chat-tool-run-window-context'\n"
          "import { NativeChatDisclosureContext } from '../disclosure/native-chat-disclosure-store'\n"
          "import { NativeChatTranscriptScrollContext } from '../../viewport/scroll/native-chat-transcript-scroll-context'\n"
          "import { NativeChatPacedMarkdown }"),
         ("        <NativeChatPacedMarkdown\n", """        <StudioResults.Reply
          Markdown={NativeChatMarkdown} findContext={NativeChatToolRunWindowContext}
          scrollContext={NativeChatTranscriptScrollContext} disclosureContext={NativeChatDisclosureContext}
        >
        <NativeChatPacedMarkdown
"""),
         ("          streaming={streaming}\n        />", "          streaming={streaming}\n        />\n        </StudioResults.Reply>"))
    edit(chat + "tools/runs/NativeChatToolRun.tsx",
         ("    live,\n    callCount,", "    live: studioLive,\n    callCount,"),
         ("  const viewedImages = useMemo(", "  const studioRecord = StudioResults.useStepRecords(headerBlocks)\n  const live = !studioRecord && studioLive\n  const viewedImages = useMemo("),
         ("  const runSentence = recomputeOn(", "  const runSentence = studioRecord ?? recomputeOn("))
    for filename, args, blocks in (
            ("runs/NativeChatToolRun.tsx", "runKey, revealedDiff ? true : expandSignal", "blocks"),
            ("lines/NativeChatToolLine.tsx", "disclosureKey, false", "[block, result], true")):
        edit(chat + "tools/" + filename,
             ("import { useNativeChatDisclosure }", entry + "import { useNativeChatDisclosure }"),
             ("useNativeChatDisclosure(" + args + ")", "useNativeChatDisclosure(...StudioResults.useDisclosure(" + args + ", " + blocks + "))"))
