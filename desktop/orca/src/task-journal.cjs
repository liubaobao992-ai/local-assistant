'use strict'
// A read-only index over already admitted conversations. Never build a new
// transcript or treat a persisted prompt as an actionable permission.
const commands=new Map([
  ['read','read'],['读项目','read'],['出处','source'],['检索','source'],['复核','source'],
  ['write','write'],['改项目','write'],['新建文件','write'],['恢复检查点','write'],
  ['文稿','export'],['表格','export'],['清单','export'],['比价','export'],['纪要','export'],
  ['工作流','flow'],['继续','resume'],['重跑','repeat'],['协作','team'],['会诊','team'],
  ['审阅','read'],['验收','command'],['mac','command'],['索引','command'],['清除索引','command'],
  ['竞技场','team'],['采纳','write']
])
const ceiling=8000
function statement(db){
  const columns=new Set(db.prepare('PRAGMA table_info(journal_items)').all().map(x=>x.name))
  if(!['payload_json','turn_item_id','lifecycle_state','item_id','ordinal'].every(name=>columns.has(name)))
    return 'SELECT ? as scope,? as project WHERE 0'
  // Read only the leading directive, never the text of a response, command
  // or attachment. The original request is fetched via the host on selection.
  return `
    SELECT t.session_id AS sessionId,t.item_id AS id,t.lifecycle_state AS state,t.turn_id AS turnId,
      json_extract(t.payload_json,'$.body.userItemId') AS userItemId,
      json_extract(t.payload_json,'$.body.outcome') AS outcome,
      coalesce(json_extract(t.payload_json,'$.body.completedAt'),json_extract(t.payload_json,'$.observedAt')) AS updatedAt,
      coalesce(json_extract(t.payload_json,'$.body.startedAt'),json_extract(t.payload_json,'$.observedAt')) AS startedAt,
      CASE WHEN substr(ltrim(json_extract(u.payload_json,'$.body.blocks[0].text')),1,1)='/'
        THEN substr(ltrim(json_extract(u.payload_json,'$.body.blocks[0].text')),1,18) END AS directive,
      EXISTS(SELECT 1 FROM journal_items p
        WHERE p.session_id=t.session_id AND p.epoch=t.epoch AND p.turn_item_id=t.item_id
          AND p.kind='status' AND p.root=1 AND p.hidden=0 AND p.subagent_row=0
          AND p.sequence BETWEEN 1 AND c.last_sequence
          AND json_extract(p.payload_json,'$.body.presentation')='plan-document') AS planned,
      (SELECT answer.item_id FROM journal_items answer
        WHERE answer.session_id=t.session_id AND answer.epoch=t.epoch AND answer.turn_item_id=t.item_id
          AND ((answer.kind='message' AND answer.message_role='assistant') OR
            (answer.kind='status' AND json_extract(answer.payload_json,'$.body.tone')='error'))
          AND answer.root=1
          AND answer.hidden=0 AND answer.subagent_row=0 AND answer.sequence BETWEEN 1 AND c.last_sequence
        ORDER BY answer.ordinal DESC LIMIT 1) AS resultItemId,
      a.kind AS request,a.lifecycle_state AS resolution,
      json_extract(a.payload_json,'$.body.resolution.selectedOptionId') AS selected,
      json_extract(a.payload_json,'$.observedAt') AS requestedAt
    FROM json_each(?) x
    JOIN journal_chat_state c ON c.session_id=json_extract(x.value,'$[0]') AND c.epoch=json_extract(x.value,'$[1]')
    JOIN journal_items t ON t.session_id=c.session_id AND t.epoch=c.epoch AND t.kind='turn'
    JOIN journal_items u ON u.session_id=t.session_id AND u.epoch=t.epoch
      AND u.item_id=json_extract(t.payload_json,'$.body.userItemId') AND u.kind='message' AND u.message_role='user'
      AND u.root=1 AND u.hidden=0 AND u.subagent_row=0 AND u.sequence BETWEEN 1 AND c.last_sequence
    LEFT JOIN journal_items a ON a.session_id=t.session_id AND a.epoch=t.epoch AND a.turn_item_id=t.item_id
      AND a.kind IN ('approval','question') AND a.hidden=0 AND a.root=1 AND a.subagent_row=0
      AND a.sequence BETWEEN 1 AND c.last_sequence
    WHERE c.workspace_id=? AND t.root=1 AND t.hidden=0 AND t.subagent_row=0
      AND t.sequence BETWEEN 1 AND c.last_sequence
      AND NOT EXISTS (SELECT 1 FROM journal_removed_turns r
        WHERE r.session_id=t.session_id AND r.epoch=t.epoch AND r.turn_id=t.turn_id)
      AND (a.kind IS NOT NULL OR directive IS NOT NULL OR planned OR u.item_id GLOB 'orca:*-57ad10c0ffee*')
    ORDER BY t.session_id,t.ordinal DESC,a.ordinal DESC LIMIT ${ceiling+1}`
}

const time=value=>Number.isSafeInteger(value)&&value>0&&value<8640000000000000?value:0
const key=value=>typeof value==='string'&&value.length<=2048&&value.length>0
function apply(sessions,hits){
  const sessionsById=new Map(sessions.map(s=>[s.sessionId,s]))
  for(const hit of hits.slice(0,ceiling)){
    const {id,userItemId,turnId,sessionId,request,selected,resolution,state}=hit
    const session=sessionsById.get(sessionId)
    if(!session||!key(id)||!key(userItemId))continue
    let job=session.jobs.at(-1)
    if(job?.id!==id){
      const command=hit.directive?.match(/^\/([^\s]+)(?:\s|$)/u)?.[1]
      const kind=/^orca:\d{13}-57ad10c0ffee[0-9a-f]{20}$/.test(userItemId)?'team':
        commands.get(command)||(hit.planned?'team':request?'permission':null)
      if(!kind)continue
      const status=hit.outcome==='failure'||state==='failed'?'failed':
        ['cancellation','superseded'].includes(hit.outcome)||['stopped','cancelled','interrupted'].includes(state)?'stopped':
        state==='completed'&&hit.outcome==='success'?'completed':'unverified'
      job={id,userItemId,turnId:key(turnId)?turnId:null,kind,status,
        startedAt:time(hit.startedAt),updatedAt:time(hit.updatedAt)||session.updatedAt}
      if((status==='completed'||status==='failed')&&key(hit.resultItemId))job.resultItemId=hit.resultItemId
      session.jobs.push(job)
    }
    if(!request)continue
    if(request==='approval'&&resolution!=='resolved'&&state==='completed'&&
       time(hit.requestedAt)&&job.updatedAt-time(hit.requestedAt)>=299000&&!job.pending){
      job.status='expired'
    }else if(resolution==='pending'){
      job.status='pending'
      job.pending=(job.pending||0)+1
      job.request=request
      job.updatedAt=Math.max(job.updatedAt,time(hit.requestedAt))
    }else if(!job.pending&&job.status!=='expired'){
      if(selected==='deny')job.status='denied'
      else if(resolution!=='resolved'&&job.status!=='denied')job.status='unverified'
    }
  }
  for(const session of sessions)session.jobs=session.jobs.filter(job=>job.kind!=='permission'||job.pending)
  return hits.length>ceiling
}

module.exports={statement,apply}
