// A single source for the two sample inputs and their own default titles.
// Derive the visible title only from text already in the native label. Never
// fetch more of a transcript or persist a second title.
export const quotePrompt='请逐项指出草稿里不符合原文的说法，并附上修订稿。'
export const weeklyPrompt='请对照原文核实数字和单位，整理一份简短周报。只发更正后的周报正文，不生成文件。'
export const quoteSample=quotePrompt+'\n原文：样品 12 套，每套 80 元。运费另计，周五寄出，到达时间未定。\n草稿：您订购的 12 套样品共 980 元包邮，周五保证送到。'
export const weeklySample=weeklyPrompt+'\n原文：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。下周回访尚未提交建议的试用者。\n草稿：收集到 8 条建议，已修复 5 个问题。'

const titles=[['/协作 '+quotePrompt,'核对草稿'],[weeklyPrompt,'周报']]
export function sceneTitle(title){
  if(!title)return title
  // Older generated titles may end in a clipped local @path. Never load
  // file contents, rewrite history or touch a user-set name.
  if(title.endsWith('…')){
    const clipped=title.replace(/(?:^|\s)@(?:"\/[^"]*|'\/[^']*|\/[^\s]*)…$/u,'').trim()
    if(clipped!==title)return clipped||'所选资料'
  }
  for(const [prompt,task] of titles){
    if(!title.startsWith(prompt))continue
    const rest=title.slice(prompt.length).trim()
    if(!rest.startsWith('原文：'))break
    const subject=rest.slice(3).split(/\s+草稿：/u,1)[0].trim()
    return subject&&subject!=='…'?task+' · '+subject:task
  }
  return title
}
