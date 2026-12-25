// Spatial Liquid-Glass Theme & Choreography Engine:
// - 8 Dual-Tone Aurora Gradient Themes + WCAG-AA clamped arbitrary Custom Color picker
// - Synchronous circular View-Transition wave (`reveal`)
// - FLIP Web-Animations sliding liquid-glass active pill glider
// - Delegated 3D specular glare & damped-spring return (`tilt`, k=230, damping=27)
// - Offscreen/hidden & prefers-reduced-motion lifecycle guards
const ACCENT_KEY='studio.ui.accent'
const CUSTOM_KEY='studio.ui.custom'
const THEME_EVENT='studio-ui-theme'
const DEFAULT_CUSTOM='#6d3be0'

export const UI_MODES=[
  ['light','浅色','冰晶晨雾亮色液态毛玻璃'],
  ['dark','深色','黑曜极光暗色折射毛玻璃'],
  ['system','跟随系统','自动匹配 macOS 系统明暗外观']
]

export const UI_ACCENTS=[
  {
    id:'cobalt',name:'星云蓝靛',swatch:'#1459cf',swatchEnd:'#3544bd',
    lightPrimary:'#1459cf',lightDeep:'#0f449c',lightActive:'#0c387f',
    partner:'#3544bd',partnerHover:'#273499',
    darkAccent:'#80b4ff',darkMark:'#b8d6ff',darkPartner:'#96a8ff',
    lightTint:'#e6f0ff',darkTint:'#1c3661',
    lightHover:'#eef5ff',darkHover:'#233d69',
    lightStroke:'#c8dcfa',darkStroke:'#3a5a87'
  },
  {
    id:'teal',name:'冰川青翠',swatch:'#0b7560',swatchEnd:'#0277bd',
    lightPrimary:'#0b7560',lightDeep:'#085c4b',lightActive:'#06483b',
    partner:'#0277bd',partnerHover:'#075985',
    darkAccent:'#34eab0',darkMark:'#8ef5d1',darkPartner:'#5cc8ff',
    lightTint:'#e2f7f1',darkTint:'#123b36',
    lightHover:'#ebfbf6',darkHover:'#184741',
    lightStroke:'#baeae0',darkStroke:'#2b6e63'
  },
  {
    id:'rose',name:'落日粉金',swatch:'#be184b',swatchEnd:'#c2410c',
    lightPrimary:'#be184b',lightDeep:'#9b113c',lightActive:'#7d0d30',
    partner:'#c2410c',partnerHover:'#9a3412',
    darkAccent:'#fb7185',darkMark:'#fecdd3',darkPartner:'#fdba74',
    lightTint:'#fde8ef',darkTint:'#451b2c',
    lightHover:'#fef1f5',darkHover:'#522135',
    lightStroke:'#f9c6d6',darkStroke:'#7d3450'
  },
  {
    id:'cyan',name:'极昼天青',swatch:'#0369a1',swatchEnd:'#0f766e',
    lightPrimary:'#0369a1',lightDeep:'#075280',lightActive:'#064066',
    partner:'#0f766e',partnerHover:'#115e59',
    darkAccent:'#38bdf8',darkMark:'#9be1ff',darkPartner:'#5eead4',
    lightTint:'#e3f3fc',darkTint:'#133854',
    lightHover:'#edf7fd',darkHover:'#194363',
    lightStroke:'#bee3f8',darkStroke:'#2c638a'
  },
  {
    id:'violet',name:'霓虹紫玫',swatch:'#5b37d6',swatchEnd:'#be185d',
    lightPrimary:'#5b37d6',lightDeep:'#4626b5',lightActive:'#371c96',
    partner:'#be185d',partnerHover:'#9d174d',
    darkAccent:'#b79eff',darkMark:'#d8cbff',darkPartner:'#f472b6',
    lightTint:'#efeaff',darkTint:'#2b2056',
    lightHover:'#f4f0ff',darkHover:'#342865',
    lightStroke:'#d8ccff',darkStroke:'#544296'
  },
  {
    id:'amber',name:'琥珀暖阳',swatch:'#9a4706',swatchEnd:'#b91c1c',
    lightPrimary:'#9a4706',lightDeep:'#7c3704',lightActive:'#632b03',
    partner:'#b91c1c',partnerHover:'#991b1b',
    darkAccent:'#fbbf24',darkMark:'#fde68a',darkPartner:'#fca5a5',
    lightTint:'#fef1e3',darkTint:'#422814',
    lightHover:'#fff6ed',darkHover:'#4f3018',
    lightStroke:'#f7d6b5',darkStroke:'#7a4c25'
  },
  {
    id:'indigo',name:'深空靛青',swatch:'#3544bd',swatchEnd:'#0369a1',
    lightPrimary:'#3544bd',lightDeep:'#273499',lightActive:'#1d2778',
    partner:'#0369a1',partnerHover:'#075280',
    darkAccent:'#96a8ff',darkMark:'#c7d2fe',darkPartner:'#67e8f9',
    lightTint:'#e9ecff',darkTint:'#202959',
    lightHover:'#f1f3ff',darkHover:'#28336b',
    lightStroke:'#cbd2fc',darkStroke:'#46549c'
  },
  {
    id:'slate',name:'曜石银光',swatch:'#334155',swatchEnd:'#4338ca',
    lightPrimary:'#334155',lightDeep:'#1e293b',lightActive:'#0f172a',
    partner:'#4338ca',partnerHover:'#3730a3',
    darkAccent:'#cbd5e1',darkMark:'#f1f5f9',darkPartner:'#a5b4fc',
    lightTint:'#eaf0f6',darkTint:'#222d3d',
    lightHover:'#f1f5f9',darkHover:'#2a374a',
    lightStroke:'#cbd5e1',darkStroke:'#475569'
  }
]

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
export const revealRadius=(x,y,w,h)=>Math.hypot(Math.max(x,w-x),Math.max(y,h-y))

export function springStep({x,v},target,dt,k=230,damping=27){
  const step=Math.min(dt,1/30)
  const nextV=v+(k*(target-x)-damping*v)*step
  return {x:x+nextV*step,v:nextV}
}

export function normalizeHex(input){
  if(typeof input!=='string')return null
  const clean=input.trim().toLowerCase()
  if(/^#[0-9a-f]{6}$/.test(clean))return clean
  if(/^#[0-9a-f]{3}$/.test(clean))return '#'+clean[1]+clean[1]+clean[2]+clean[2]+clean[3]+clean[3]
  return null
}

function hexToRgb(hex){
  const v=parseInt(hex.slice(1),16)
  return [(v>>16)&255,(v>>8)&255,v&255]
}

function rgbToHex(r,g,b){
  const c=n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,'0')
  return '#'+c(r)+c(g)+c(b)
}

function rgbToHsl(r,g,b){
  r/=255;g/=255;b/=255
  const max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2
  if(max===min)return [0,0,l]
  const d=max-min
  const s=l>.5?d/(2-max-min):d/(max+min)
  const h=max===r?(g-b)/d+(g<b?6:0):max===g?(b-r)/d+2:(r-g)/d+4
  return [h*60,s,l]
}

function hslToHex(h,s,l){
  const hue=((h%360)+360)%360
  const c=(1-Math.abs(2*l-1))*s
  const x=c*(1-Math.abs((hue/60)%2-1))
  const m=l-c/2
  const [r,g,b]=hue<60?[c,x,0]:hue<120?[x,c,0]:hue<180?[0,c,x]:
    hue<240?[0,x,c]:hue<300?[x,0,c]:[c,0,x]
  return rgbToHex((r+m)*255,(g+m)*255,(b+m)*255)
}

function luminance(hex){
  const [r,g,b]=hexToRgb(hex).map(v=>{
    const c=v/255
    return c<=.04045?c/12.92:((c+.055)/1.055)**2.4
  })
  return .2126*r+.7152*g+.0722*b
}

export function contrastRatio(a,b){
  const la=luminance(a),lb=luminance(b)
  return (Math.max(la,lb)+.05)/(Math.min(la,lb)+.05)
}

function clampDarkenForLight(h,s,startL,bgHex,minRatio){
  let l=Math.min(.52,Math.max(.18,startL))
  for(let i=0;i<36;i++){
    const hex=hslToHex(h,s,l)
    if(contrastRatio(hex,bgHex)>=minRatio)return {hex,l}
    l=Math.max(.12,l-.018)
  }
  return {hex:hslToHex(h,s,l),l}
}

function clampLightenForDark(h,s,startL,bgHex,minRatio){
  let l=Math.max(.62,Math.min(.88,startL))
  for(let i=0;i<36;i++){
    const hex=hslToHex(h,s,l)
    if(contrastRatio(hex,bgHex)>=minRatio)return {hex,l}
    l=Math.min(.93,l+.018)
  }
  return {hex:hslToHex(h,s,l),l}
}

export function deriveCustomPalette(rawHex){
  const base=normalizeHex(rawHex)||DEFAULT_CUSTOM
  const [r,g,b]=hexToRgb(base)
  const [h,rawS,rawL]=rgbToHsl(r,g,b)
  const s=Math.max(.38,Math.min(.88,rawS||.62))
  const primary=clampDarkenForLight(h,s,rawL,'#f4f7fc',4.8)
  const deep=clampDarkenForLight(h,Math.min(.9,s+.04),primary.l-.07,'#eaf0fa',6.4)
  const active=hslToHex(h,Math.min(.92,s+.05),Math.max(.11,deep.l-.06))
  const partnerH=(h+28)%360
  const partner=clampDarkenForLight(partnerH,Math.min(.88,s+.03),primary.l+.01,'#ffffff',4.7)
  const partnerHover=hslToHex(partnerH,Math.min(.9,s+.04),Math.max(.14,partner.l-.06))
  const darkAcc=clampLightenForDark(h,Math.min(.92,Math.max(.55,s)),.72,'#162235',5.4)
  const darkMark=clampLightenForDark(h,Math.min(.9,Math.max(.48,s-.06)),Math.min(.9,darkAcc.l+.09),'#1c2b45',7.2)
  const darkPartner=clampLightenForDark(partnerH,Math.min(.9,Math.max(.5,s)),.74,'#162235',5.2)
  return {
    id:'custom',name:'自定义',swatch:base,swatchEnd:partner.hex,
    lightPrimary:primary.hex,lightDeep:deep.hex,lightActive:active,
    partner:partner.hex,partnerHover,
    darkAccent:darkAcc.hex,darkMark:darkMark.hex,darkPartner:darkPartner.hex,
    lightTint:hslToHex(h,Math.min(.78,s),.95),
    darkTint:hslToHex(h,Math.min(.56,s),.22),
    lightHover:hslToHex(h,Math.min(.74,s),.97),
    darkHover:hslToHex(h,Math.min(.52,s),.26),
    lightStroke:hslToHex(h,Math.min(.68,s),.87),
    darkStroke:hslToHex(h,Math.min(.48,s),.38)
  }
}

export function resolveUiPalette(accentId,customHex){
  if(accentId==='custom')return deriveCustomPalette(customHex)
  return UI_ACCENTS.find(item=>item.id===accentId)||UI_ACCENTS[0]
}

function readStorage(key){
  if(typeof window==='undefined')return null
  try{return window.localStorage?.getItem(key)||null}catch{return null}
}

function writeStorage(key,value){
  if(typeof window==='undefined')return
  try{window.localStorage?.setItem(key,value)}catch{}
}

export function readUiTheme(){
  const rawAccent=readStorage(ACCENT_KEY)||'cobalt'
  const custom=normalizeHex(readStorage(CUSTOM_KEY))||DEFAULT_CUSTOM
  const accent=rawAccent==='custom'||UI_ACCENTS.some(x=>x.id===rawAccent)?rawAccent:'cobalt'
  return {accent,custom,palette:resolveUiPalette(accent,custom)}
}

const USER_VARS=[
  '--user-jade','--user-ivy','--user-partner','--user-action-primary','--user-action-hover','--user-action-active',
  '--user-focus-ring','--user-action-gradient','--user-action-gradient-hover',
  '--user-tb-mark','--user-tb-current','--user-tb-hover','--user-tb-stroke'
]

export function syncUiThemeDom(){
  if(typeof document==='undefined'||!document.documentElement)return readUiTheme()
  const current=readUiTheme()
  const {palette:p}=current
  const root=document.documentElement
  root.dataset.studioAccent=p.id
  root.style.setProperty('--studio-swatch',p.swatch)
  root.style.setProperty('--studio-swatch-end',p.swatchEnd||p.partner)
  root.style.setProperty('--user-partner',`light-dark(${p.partner},${p.darkPartner||p.darkAccent})`)
  if(p.id==='cobalt'){
    for(const key of USER_VARS){
      if(key!=='--user-partner')root.style.removeProperty(key)
    }
  }else{
    root.style.setProperty('--user-jade',`light-dark(${p.lightPrimary},${p.darkAccent})`)
    root.style.setProperty('--user-ivy',`light-dark(${p.lightDeep},${p.darkMark})`)
    root.style.setProperty('--user-action-primary',p.lightPrimary)
    root.style.setProperty('--user-action-hover',p.lightDeep)
    root.style.setProperty('--user-action-active',p.lightActive)
    root.style.setProperty('--user-focus-ring',p.darkAccent)
    root.style.setProperty('--user-action-gradient',`linear-gradient(135deg,${p.lightPrimary} 0%,${p.partner} 100%)`)
    root.style.setProperty('--user-action-gradient-hover',`linear-gradient(135deg,${p.lightDeep} 0%,${p.partnerHover} 100%)`)
    root.style.setProperty('--user-tb-mark',`light-dark(${p.lightDeep},${p.darkMark})`)
    root.style.setProperty('--user-tb-current',`light-dark(${p.lightTint},${p.darkTint})`)
    root.style.setProperty('--user-tb-hover',`light-dark(${p.lightHover},${p.darkHover})`)
    root.style.setProperty('--user-tb-stroke',`light-dark(${p.lightStroke},${p.darkStroke})`)
  }
  return current
}

function prefersReducedMotion(){
  if(typeof window==='undefined'||typeof window.matchMedia!=='function')return false
  try{return !!window.matchMedia('(prefers-reduced-motion: reduce)')?.matches}catch{return false}
}

function resolveOrigin(event){
  if(typeof window==='undefined')return {x:0,y:0}
  const w=window.innerWidth||1200,h=window.innerHeight||800
  if(event&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY)&&(event.clientX!==0||event.clientY!==0)){
    return {x:event.clientX,y:event.clientY}
  }
  const el=event?.currentTarget||event?.target
  if(el?.getBoundingClientRect){
    const r=el.getBoundingClientRect()
    if(r.width||r.height)return {x:r.left+r.width/2,y:r.top+r.height/2}
  }
  return {x:w/2,y:h/2}
}

let activeTransition=null
let transitionGeneration=0

// $dynamic-interaction `reveal`: circular clip-path View Transition expanding
// from exact touch/focus origin to farthest viewport corner; rapid clicks cancel stale transitions.
export function runThemeReveal(event,mutate){
  if(typeof document==='undefined'||typeof window==='undefined'||
    typeof document.startViewTransition!=='function'||prefersReducedMotion()){
    return mutate()
  }
  const gen=++transitionGeneration
  if(activeTransition){
    try{activeTransition.skipTransition()}catch{}
    activeTransition=null
  }
  const w=window.innerWidth||1200,h=window.innerHeight||800
  const {x,y}=resolveOrigin(event)
  const radius=Math.ceil(revealRadius(x,y,w,h)+8)
  const root=document.documentElement
  root.style.setProperty('--vt-x',`${Math.round(x)}px`)
  root.style.setProperty('--vt-y',`${Math.round(y)}px`)
  root.style.setProperty('--vt-r',`${radius}px`)
  root.dataset.vtReveal='1'
  let result
  try{
    const vt=document.startViewTransition(async()=>{result=await mutate()})
    activeTransition=vt
    Promise.resolve(vt?.finished).catch(()=>{}).finally(()=>{
      if(transitionGeneration===gen){
        activeTransition=null
        delete root.dataset.vtReveal
      }
    })
  }catch{
    delete root.dataset.vtReveal
    return mutate()
  }
  return result
}

// $dynamic-interaction `tilt`, `glow` pause & FLIP Sliding Liquid-Glass Pill glider
let motionInstalled=false
const cardSprings=new WeakMap()
const sliderAnims=new WeakMap()

const SLIDER_GROUPS='.pw-switch,.studio-mode-grid,.tb-header > nav,.folio-pref-tabs,.folio-live-threads,.sa-nav,[data-tab-group-strip-id]'
const ACTIVE_ITEM='[aria-pressed="true"],[aria-current],[aria-selected="true"],[data-active="true"]'

export function ensureStudioMotion(){
  if(motionInstalled||typeof window==='undefined'||typeof document==='undefined')return
  motionInstalled=true
  const syncHidden=()=>{
    if(!document.documentElement)return
    if(document.hidden)document.documentElement.dataset.docHidden='1'
    else delete document.documentElement.dataset.docHidden
  }
  syncHidden()
  document.addEventListener('visibilitychange',syncHidden)

  // FLIP Liquid-Glass Active Pill Glider across segmented switches & nav rails
  let pendingFlip=null
  const captureFlip=e=>{
    if(prefersReducedMotion())return
    const group=e.target?.closest?.(SLIDER_GROUPS)
    if(!group)return
    const current=group.querySelector(ACTIVE_ITEM)
    if(!current||typeof current.animate!=='function')return
    const rect=current.getBoundingClientRect()
    if(!rect.width||!rect.height)return
    pendingFlip={group,prevEl:current,rect,ts:performance.now()}
  }
  const playFlip=()=>{
    const snap=pendingFlip
    if(!snap)return
    pendingFlip=null
    if(performance.now()-snap.ts>600)return
    requestAnimationFrame(()=>{
      const next=snap.group.querySelector(ACTIVE_ITEM)
      if(!next||next===snap.prevEl||typeof next.animate!=='function')return
      const nr=next.getBoundingClientRect()
      if(!nr.width||!nr.height)return
      const dx=snap.rect.left-nr.left
      const dy=snap.rect.top-nr.top
      if(Math.abs(dx)<2&&Math.abs(dy)<2)return
      try{sliderAnims.get(next)?.cancel()}catch{}
      try{
        const anim=next.animate([
          {transform:`translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${clamp(snap.rect.width/nr.width,.86,1.16).toFixed(3)},${clamp(snap.rect.height/nr.height,.88,1.14).toFixed(3)})`},
          {transform:'none'}
        ],{duration:260,easing:'cubic-bezier(0.16, 1, 0.3, 1)'})
        sliderAnims.set(next,anim)
      }catch{}
    })
  }
  window.addEventListener('pointerdown',captureFlip,true)
  window.addEventListener('keydown',e=>{if(['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))captureFlip(e)},true)
  window.addEventListener('click',playFlip,true)
  window.addEventListener('keyup',e=>{if(['Enter',' ','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))playFlip()},true)

  // 3D Tilt & Specular Spotlight tracking on Bento & Showcase Liquid-Glass cards
  const selector='.folio-try-body,.folio-welcome-preview,.studio-bento-card'
  let activeCard=null

  function releaseCard(card){
    if(!card)return
    const prev=cardSprings.get(card)
    if(prev?.raf)cancelAnimationFrame(prev.raf)
    card.style.setProperty('--glare-alpha','0')
    if(prefersReducedMotion()){
      card.style.removeProperty('--tilt-rx')
      card.style.removeProperty('--tilt-ry')
      delete card.dataset.tilting
      return
    }
    let rx={x:prev?.rx??0,v:prev?.vx??0}
    let ry={x:prev?.ry??0,v:prev?.vy??0}
    let last=performance.now()
    const state={rx:rx.x,ry:ry.x,vx:rx.v,vy:ry.v,raf:0}
    cardSprings.set(card,state)
    const tick=now=>{
      const dt=Math.min((now-last)/1000,1/30);last=now
      rx=springStep(rx,0,dt)
      ry=springStep(ry,0,dt)
      state.rx=rx.x;state.ry=ry.x;state.vx=rx.v;state.vy=ry.v
      if(Math.abs(rx.x)<.08&&Math.abs(ry.x)<.08&&Math.abs(rx.v)<.08&&Math.abs(ry.v)<.08){
        card.style.removeProperty('--tilt-rx')
        card.style.removeProperty('--tilt-ry')
        delete card.dataset.tilting
        state.raf=0
        return
      }
      card.style.setProperty('--tilt-rx',`${rx.x.toFixed(2)}deg`)
      card.style.setProperty('--tilt-ry',`${ry.x.toFixed(2)}deg`)
      state.raf=requestAnimationFrame(tick)
    }
    state.raf=requestAnimationFrame(tick)
  }

  window.addEventListener('pointermove',e=>{
    if(prefersReducedMotion())return
    const card=e.target?.closest?.(selector)||null
    if(activeCard&&activeCard!==card)releaseCard(activeCard)
    activeCard=card
    if(!card)return
    const prev=cardSprings.get(card)
    if(prev?.raf){cancelAnimationFrame(prev.raf);prev.raf=0}
    const r=card.getBoundingClientRect()
    if(!r.width||!r.height)return
    const nx=clamp((e.clientX-r.left)/r.width,0,1)
    const ny=clamp((e.clientY-r.top)/r.height,0,1)
    const targetRx=clamp((0.5-ny)*7,-4.5,4.5)
    const targetRy=clamp((nx-0.5)*7,-4.5,4.5)
    card.dataset.tilting='1'
    card.style.setProperty('--tilt-rx',`${targetRx.toFixed(2)}deg`)
    card.style.setProperty('--tilt-ry',`${targetRy.toFixed(2)}deg`)
    card.style.setProperty('--glare-x',`${(nx*100).toFixed(1)}%`)
    card.style.setProperty('--glare-y',`${(ny*100).toFixed(1)}%`)
    card.style.setProperty('--glare-alpha','1')
    cardSprings.set(card,{rx:targetRx,ry:targetRy,vx:0,vy:0,raf:0})
  },{passive:true})

  window.addEventListener('pointerout',e=>{
    if(!activeCard)return
    if(!e.relatedTarget||!activeCard.contains(e.relatedTarget)){
      releaseCard(activeCard);activeCard=null
    }
  },{passive:true})
  const clearAll=()=>{if(activeCard){releaseCard(activeCard);activeCard=null}}
  window.addEventListener('pointercancel',clearAll,{passive:true})
  window.addEventListener('blur',clearAll)
}

function broadcastTheme(){
  syncUiThemeDom()
  if(typeof window!=='undefined'){
    const Ev=window.Event||Event
    window.dispatchEvent(new Ev(THEME_EVENT))
  }
}

export function setUiAccent(id,event){
  const next=id==='custom'||UI_ACCENTS.some(x=>x.id===id)?id:'cobalt'
  const apply=()=>{
    writeStorage(ACCENT_KEY,next)
    broadcastTheme()
  }
  if(event)runThemeReveal(event,apply)
  else apply()
}

export function setUiCustomColor(hex){
  const clean=normalizeHex(hex)
  if(!clean)return
  writeStorage(CUSTOM_KEY,clean)
  writeStorage(ACCENT_KEY,'custom')
  broadcastTheme()
}

export function isEffectiveDark(mode){
  if(mode==='dark')return true
  if(mode==='light')return false
  if(typeof document!=='undefined'&&document.documentElement?.classList.contains('dark'))return true
  if(typeof document!=='undefined'&&document.documentElement?.classList.contains('light'))return false
  if(typeof window!=='undefined'&&typeof window.matchMedia==='function'){
    try{return !!window.matchMedia('(prefers-color-scheme: dark)')?.matches}catch{}
  }
  return false
}

export function setHostThemeMode(useStore,nextMode,event){
  if(!useStore?.getState)return
  const state=useStore.getState()
  if(!state)return
  const apply=async()=>{
    if(typeof document!=='undefined'&&document.documentElement&&(nextMode==='dark'||nextMode==='light')){
      document.documentElement.classList.toggle('dark',nextMode==='dark')
      document.documentElement.classList.toggle('light',nextMode==='light')
    }
    if(typeof state.updateSettingsOrThrow==='function'){
      try{await state.updateSettingsOrThrow({theme:nextMode})}catch{}
    }else if(typeof state.updateSettings==='function'){
      state.updateSettings({theme:nextMode})
    }
  }
  if(event)return runThemeReveal(event,apply)
  return void apply()
}

const modePaths={
  light:'M12 3v2.2M12 18.8V21M4.2 12H2M22 12h-2.2M6.3 6.3 4.8 4.8M19.2 19.2l-1.5-1.5M17.7 6.3l1.5-1.5M4.8 19.2l1.5-1.5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  dark:'M20.4 14.8A8.5 8.5 0 0 1 9.2 3.6a8.5 8.5 0 1 0 11.2 11.2Z',
  system:'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm4 15h8m-4-4v4',
  palette:'M12 3a9 9 0 0 0 0 18h1.4a2.1 2.1 0 0 0 1.5-3.6 1.7 1.7 0 0 1 1.2-2.9H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5ZM7.5 11.5a1 1 0 1 0 .1 0Zm2.5-3.5a1 1 0 1 0 .1 0Zm4.5 0a1 1 0 1 0 .1 0Z'
}

export function useUiTheme(React){
  const [snapshot,setSnapshot]=React.useState(()=>readUiTheme())
  React.useLayoutEffect(()=>{
    ensureStudioMotion()
    setSnapshot(syncUiThemeDom())
    const refresh=()=>setSnapshot(syncUiThemeDom())
    window.addEventListener(THEME_EVENT,refresh)
    window.addEventListener('storage',refresh)
    return ()=>{
      window.removeEventListener(THEME_EVENT,refresh)
      window.removeEventListener('storage',refresh)
    }
  },[])
  return snapshot
}

export function createThemeWidgets(React,useStore){
  const {useState,useRef,useEffect}=React
  function ThemeIcon({name}){
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={modePaths[name]||modePaths.palette}/>
    </svg>
  }
  function ThemePanel({mode,onMode,disabled}){
    const {accent,custom,palette}=useUiTheme(React)
    const activeMode=mode||'system'
    return <div className="studio-theme-panel" data-theme-panel="">
      <div className="studio-theme-block">
        <div className="studio-theme-head">
          <strong>明暗材质</strong>
          <span>{UI_MODES.find(m=>m[0]===activeMode)?.[1]||'跟随系统'}</span>
        </div>
        <div className="studio-mode-grid" role="group" aria-label="明暗模式">
          {UI_MODES.map(([key,label,tip])=><button key={key} type="button"
            className="studio-mode-pill" data-theme-mode={key}
            aria-pressed={activeMode===key} disabled={disabled} title={tip}
            onClick={e=>runThemeReveal(e,()=>{
              if(typeof document!=='undefined'&&typeof document.startViewTransition==='function'&&(key==='dark'||key==='light')){
                document.documentElement.classList.toggle('dark',key==='dark')
                document.documentElement.classList.toggle('light',key==='light')
              }
              return onMode(key)
            })}>
            <ThemeIcon name={key}/><span>{label}</span>
          </button>)}
        </div>
      </div>
      <div className="studio-theme-block">
        <div className="studio-theme-head">
          <strong>双色极光主题</strong>
          <span>{palette.name}{accent==='custom'?' · '+custom.toUpperCase():''}</span>
        </div>
        <div className="studio-swatch-grid" role="group" aria-label="界面主题色">
          {UI_ACCENTS.map(item=><button key={item.id} type="button"
            className="studio-swatch-chip" data-accent-choice={item.id}
            aria-pressed={accent===item.id} title={item.name}
            onClick={e=>setUiAccent(item.id,e)}>
            <i className="studio-swatch-orb" aria-hidden="true"
              style={{'--orb-a':item.swatch,'--orb-b':item.swatchEnd}}/>
            <span>{item.name}</span>
          </button>)}
          <label className="studio-swatch-chip studio-swatch-custom" data-accent-choice="custom"
            data-active={accent==='custom'||undefined} title="自选任意界面颜色">
            <i className="studio-swatch-orb studio-swatch-rainbow" aria-hidden="true"
              style={{'--orb-a':custom,'--orb-b':deriveCustomPalette(custom).partner}}/>
            <span>自定义</span>
            <input type="color" aria-label="自定义界面主题色" value={custom}
              onClick={e=>{if(accent!=='custom')setUiAccent('custom',e)}}
              onChange={e=>setUiCustomColor(e.target.value)}/>
          </label>
        </div>
      </div>
    </div>
  }
  function ThemeQuickButton({className,compact,placement='side'}){
    const mode=useStore(s=>s.settings?.theme||'system')
    const {palette}=useUiTheme(React)
    const [open,setOpen]=useState(false)
    const [coords,setCoords]=useState(null)
    const wrap=useRef(null),btn=useRef(null),pop=useRef(null)
    React.useLayoutEffect(()=>{
      if(!open)return
      const updatePos=()=>{
        const r=wrap.current?.getBoundingClientRect?.()
        if(!r||typeof window==='undefined')return
        const vw=window.innerWidth||1200,vh=window.innerHeight||800
        if(placement==='side'){
          setCoords({left:Math.round(r.right+12)+'px',bottom:Math.max(12,Math.round(vh-r.bottom-6))+'px'})
        }else{
          setCoords({top:Math.round(r.bottom+8)+'px',right:Math.max(12,Math.round(vw-r.right))+'px'})
        }
      }
      updatePos()
      try{pop.current?.showPopover?.()}catch{}
      window.addEventListener('resize',updatePos)
      return ()=>{
        window.removeEventListener('resize',updatePos)
        try{if(pop.current?.matches?.(':popover-open'))pop.current.hidePopover()}catch{}
      }
    },[open,placement])
    useEffect(()=>{
      if(!open)return
      const onPointer=e=>{
        if(wrap.current?.contains(e.target)||pop.current?.contains(e.target))return
        setOpen(false)
      }
      const onKey=e=>{
        if(e.key==='Escape'){
          e.preventDefault();e.stopPropagation()
          setOpen(false);btn.current?.focus({preventScroll:true})
        }
      }
      document.addEventListener('pointerdown',onPointer)
      window.addEventListener('keydown',onKey,true)
      return ()=>{
        document.removeEventListener('pointerdown',onPointer)
        window.removeEventListener('keydown',onKey,true)
      }
    },[open])
    const darkNow=isEffectiveDark(mode)
    const nextMode=darkNow?'light':'dark'
    const currentModeText=darkNow?'深色':'浅色'
    const nextModeText=darkNow?'切换为浅色模式':'切换为深色模式'
    return <div className={'studio-theme-anchor '+(className||'')} ref={wrap} data-placement={placement}>
      <div className="studio-theme-capsule" role="group" aria-label="明暗与主题配色">
        <button type="button" className="studio-mode-quick" data-quick-mode={nextMode}
          aria-label={nextModeText+'（当前'+currentModeText+'）'}
          title={nextModeText+' · 点击触发圆形转场'}
          onClick={e=>setHostThemeMode(useStore,nextMode,e)}>
          <ThemeIcon name={darkNow?'dark':'light'}/>
          {!compact&&<span>{currentModeText}</span>}
        </button>
        <button ref={btn} type="button" className="studio-theme-trigger"
          aria-expanded={open} aria-haspopup="dialog"
          aria-label={'主题色面板，当前'+palette.name}
          title={'选择双色极光主题与明暗材质（当前：'+palette.name+'）'}
          onClick={()=>setOpen(v=>!v)}>
          <i className="studio-theme-dot" aria-hidden="true"/>
          {!compact&&<span>配色</span>}
        </button>
      </div>
      {open&&<div ref={pop} popover="manual" className="studio-theme-popover"
        style={coords||undefined} role="dialog" aria-label="外观与主题色">
        <ThemePanel mode={mode} onMode={next=>setHostThemeMode(useStore,next)}/>
      </div>}
    </div>
  }
  return {ThemePanel,ThemeQuickButton,ThemeIcon}
}
