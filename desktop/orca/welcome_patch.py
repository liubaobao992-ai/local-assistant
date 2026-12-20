"""Use the native first-run overlay, shortcut router, language picker and actions."""
from pathlib import Path

SRC = Path(__file__).parent / 'src'
WEB = 'out/renderer/assets/'
FLOW = WEB + 'OnboardingFlow-CGIrIyo_.js'
APP = WEB + 'App-B9wldr1J.js'


def install(read, put, once):
    # Also cover the project chooser shown while the last workspace restores.
    landing = WEB + 'Landing-R08d2G3X.js'
    page = once(read(landing), 'backgroundColor:`#12181e`', 'backgroundColor:`transparent`')
    page = once(page, 'flex items-center justify-center size-20 rounded-2xl border border-border/80 shadow-lg shadow-black/40',
                'flex items-center justify-center size-20')
    page = once(page, 'src:T,alt:r,className:`size-12`',
                'src:new URL("./icon-DcVXyfru.png",import.meta.url).href,alt:r,className:`size-20`')
    put(landing, page)
    # An explicit replay from Settings looks like a new profile in persisted state.
    app = once(read(APP), 'new CustomEvent(U$,{detail:e})',
               'new CustomEvent(U$,{detail:studioManualSetup(e)})')
    put(APP, app + '\nimport {manualSetup as studioManualSetup} from "./welcome.js";\n')
    s = read(FLOW)
    s = once(s, '{next:O,dismissOnboarding:ee}=r,',
             'studioEntry=StudioWelcome.useEntry(e,r,studioLocale()),'
             '{next:studioNext,dismissOnboarding:ee}=r,O=studioEntry.active?r.setUpLater:studioNext,')
    s = once(s, '"data-agent-surface-treatment":f||void 0,',
             '"data-studio-welcome":studioEntry.active?"start":studioEntry.back?"custom":void 0,'
             '"data-agent-surface-treatment":!studioEntry.active&&f||void 0,')
    body = '`max-w-[1100px]`),children:'
    s = once(s, body, body +
             'studioEntry.active?(0,$.jsx)(StudioWelcome.Page,{flow:r,entry:studioEntry,'
             'icon:studioIcon,modifier:a,blocked:x||C,'
             'language:(0,$.jsx)(wt,{offer:y,open:x,onOpenChange:S})}):')
    logo = '(0,$.jsxs)(`div`,{className:`flex items-center gap-3 text-base font-semibold tracking-tight`'
    s = once(s, logo,
             'studioEntry.back?(0,$.jsx)(StudioWelcome.Back,{entry:studioEntry,disabled:!!c||x||C}):' + logo)
    put(FLOW, s + """
import {zO as studioMain,ylt as studioLocale} from "./client-CbSR-CuJ.js"
import {createWelcome} from "./welcome.js"
const StudioWelcome=createWelcome(Q,l,studioMain)
const studioIcon=new URL("./icon-DcVXyfru.png",import.meta.url).href
""")
    put(WEB + 'welcome.js', (SRC / 'welcome.js').read_text(), True)


def export(tree, edit):
    components = 'src/renderer/src/components/'
    studio = tree / components / 'studio'
    edit(components+'onboarding/landing/landing-layout.tsx',
         ("import logo from '../../../../../../resources/logo.svg'",
          "import logo from '../../studio/icon-DcVXyfru.png'"),
         ('flex items-center justify-center size-20 rounded-2xl border border-border/80 shadow-lg shadow-black/40',
          'flex items-center justify-center size-20'),
         ("backgroundColor: '#12181e'", "backgroundColor: 'transparent'"),
         ('className="size-12"', 'className="size-20"'))
    for name in ('Welcome.jsx', 'welcome.css'):
        (studio / name).write_bytes((SRC / name).read_bytes())
    (studio / 'Welcome.d.ts').write_text("""import type {ComponentType, ReactNode} from 'react'
import type {useOnboardingFlow} from '../onboarding/use-onboarding-flow'
import type {OnboardingState} from '../../../../shared/onboarding/onboarding-state-types'
type Flow = ReturnType<typeof useOnboardingFlow>
type Entry = {active: boolean, back: boolean, customize: () => void, returnHome: () => void}
export function manualSetup(state: OnboardingState): OnboardingState
export function createWelcome(react: unknown, store: unknown, main: () => boolean): {
  useEntry: (state: OnboardingState, flow: Flow, locale: string) => Entry
  Page: ComponentType<{flow: Flow, entry: Entry, icon: string, language: ReactNode, modifier: string, blocked: boolean}>
  Back: ComponentType<{entry: Entry, disabled: boolean}>
}
""")
    edit(components + 'onboarding/show-onboarding-event.ts',
         ('const ONBOARDING_REOPENED_EVENT =',
          "import { manualSetup } from '../studio/Welcome'\n\nconst ONBOARDING_REOPENED_EVENT ="),
         ('{ detail: nextOnboarding }', '{ detail: manualSetup(nextOnboarding) }'))
    edit(components + 'onboarding/OnboardingFlow.tsx',
         ('type OnboardingFlowProps =', """import * as StudioReact from 'react'
import { useAppStore } from '@/store/index'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { useIntlLocale } from '@/i18n/use-translate'
import { createWelcome } from '../studio/Welcome'
import studioIcon from '../studio/icon-DcVXyfru.png'
import '../studio/welcome.css'

const StudioWelcome = createWelcome(StudioReact, useAppStore, isMainWindow)

type OnboardingFlowProps ="""),
         ('  const { next: flowNext, dismissOnboarding: flowDismissOnboarding } = flow',
          """  const studioEntry = StudioWelcome.useEntry(onboarding, flow, useIntlLocale())
  const flowNext = studioEntry.active ? flow.setUpLater : flow.next
  const flowDismissOnboarding = flow.dismissOnboarding"""),
         ('          data-agent-surface-treatment={showTreatment || undefined}',
          """          data-studio-welcome={studioEntry.active ? 'start' : studioEntry.back ? 'custom' : undefined}
          data-agent-surface-treatment={(!studioEntry.active && showTreatment) || undefined}"""),
         ('          <div\n            className={cn(',
          """          {studioEntry.active ? (
            <StudioWelcome.Page
              entry={studioEntry}
              flow={flow}
              icon={studioIcon}
              modifier={continueShortcutModifierLabel}
              blocked={languagePickerOpen || skipConfirmOpen}
              language={
                <OnboardingLanguageSwitcher
                  offer={languageOffer}
                  open={languagePickerOpen}
                  onOpenChange={setLanguagePickerOpen}
                />
              }
            />
          ) : (
          <div
            className={cn("""),
         ('              <div className="flex items-center gap-3 text-base font-semibold tracking-tight">',
          """              {studioEntry.back ? (
                <StudioWelcome.Back entry={studioEntry} disabled={Boolean(busyLabel) || languagePickerOpen || skipConfirmOpen} />
              ) : (
              <div className="flex items-center gap-3 text-base font-semibold tracking-tight">"""),
         ('              </div>\n              <OnboardingLanguageSwitcher',
          '              </div>\n              )}\n              <OnboardingLanguageSwitcher'),
         ('          </div>\n        </section>', '          </div>\n          )}\n        </section>'))
