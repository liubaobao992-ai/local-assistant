// The ACP adapter labels individual messages for fixed, text-only discussions.
// Treat ordinary Markdown, incomplete headings and any ambiguous combination
// as plain messages. Parsing supplies presentation only, never permissions.
const heading = /^\*\*([\p{L}\p{N}_-]{1,12}) · (成员意见|汇总答复)\*\*\n\n/u
export function teamAnswer(text) {
  if(typeof text!=='string'||text.length>65536)return null
  const input=text.trim().replace(/\r\n?/g,'\n')
  const match=heading.exec(input)
  if(!match)return null
  const body=input.slice(match[0].length).trim()
  if(!body||/\n\*\*[\p{L}\p{N}_-]{1,12} · (?:成员意见|汇总答复)\*\*\n/u.test(body))return null
  if(/本轮没有收到|没有收到.{0,36}回执|未取得有效|没有获得.{0,14}授权|无法确认完成|本轮未执行|已请求停止|输出达到长度上限|本机模型不可用|没有返回有效/.test(body))return null
  const final=match[2]==='汇总答复'
  return {type:final?'summary':'opinion',title:match[1]+(final?'汇总':'的意见'),body}
}

// A standalone heading separates the supporting analysis from the user's
// message. If we can't delimit one plain revision, leave the reply untouched.
export function revisionAnswer(text){
  if(typeof text!=='string'||text.length>32000||!text.includes('修订稿'))return null
  const input=text.trim().replace(/\r\n?/g,'\n')
  if(/^[ \t]*(?:\x60{3}|~{3})/m.test(input)||/^### (?:文稿预览|会议纪要|表格预览|报价对比|资料清单)/.test(input))return null
  const headings=[...input.matchAll(/^(?:#{1,4}[ \t]+(?:\*\*修订稿\*\*|修订稿)|\*\*修订稿[:：]?\*\*)[:：]?[ \t]*$/gm)]
  if(headings.length!==1)return null
  const [split]=headings
  const before=input.slice(0,split.index).trim()
  const body=input.slice(split.index+split[0].length).trim()
  if(!before||!body||!/(?:原文|核对|草稿|差异|错误|依据|矛盾|不符)/.test(before))return null
  if(/^(?:[ \t]*(?:[#>*|]|---|(?:注|备注|说明|注意|提示|修改说明|修改原因|温馨提示|补充说明)[:：]))/m.test(body))return null
  return {type:'revision',title:'修订稿',before,body}
}
