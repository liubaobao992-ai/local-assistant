'use strict'

// Apply before NativeChat shortens its initial automatic title. Titles are
// display text only. Do not mutate the message, identify files or open them.
function chatTitleSeed(record,text){
  if(record.provider!=='studio-local'||record.location.executionHostId!=='local')return text
  const request=text.replace(/(?:^|\s)@(?:"(?:\\"|[^"])*"|'[^']*'|[^\s]+)/gu,token=>
    /\/agent-session-attachments\/[\da-f-]{36}\/orca-paste-\d{13}-[\da-f-]{36}\.txt["']?$/iu.test(token)?' ':token
  ).trim()
  if(!request)return text.trim()?'粘贴的文本':text
  // Only drop leading filename chips when followed by the actual request.
  const goal=request.replace(/^(?:@(?:"[^"]+\.[a-z0-9]{1,12}"|'[^']+\.[a-z0-9]{1,12}'|[^\s@"']+\.[a-z0-9]{1,12})\s+)+/iu,'')
  return goal.trim()||request
}
module.exports={chatTitleSeed}
