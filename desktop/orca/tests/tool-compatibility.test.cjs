'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')

// Frozen from the Mac client before the task-view redesign, 2026-12-19.
// Keep these independent of the implementation. New actions and rearranged
// menus are welcome. The old words must still find the corresponding action
// and command drafts must retain the exact prefix, including trailing spaces.
const original=[
  // tools
  ["文稿","生成文稿","/文稿 ",["docx","报告","周报","写作"]],
  ["表格","生成表格","/表格 ",["xlsx","电子表格","数据表"]],
  ["纪要","会议纪要","/纪要 ",["会议记录","会议总结"]],
  ["比价","报价对比","/比价 ",["比较价格","供应商","差价","隐藏费用"]],
  ["清单","文件清单","/清单 ",["目录","文件列表"]],
  ["复核","复核资料","/复核 ",["核对","校对"]],
  // writing
  ["notes","随手整理",null,["行动项","购物清单","待办提取"]],
  ["proof","发前核对",null,["承诺","核查","金额","检查草稿","对照原文"]],
  ["aside","临时提问",null,["插问","旁聊","/btw","/side"]],
  ["drafts","草稿箱",null,["草稿","暂存","⌘S"]],
  // collab
  ["together","分工协作",null,["分工","小组协作","修订稿"]],
  ["协作","分步复核","/协作 ",["多人"]],
  ["请教","请教助手","/请教 ",["bot","agent"]],
  ["会诊","专家会诊","/会诊 ",[]],
  ["steps","工作流",null,["SOP","/工作流","/重跑"]],
  ["crew","自定义团队",null,["编辑成员","编队","智能体","分工","圆桌","讨论","点名","独立作答","辩论","自治","本机小组"]],
  // library
  ["出处","查看出处","/出处 ",[]],
  ["检索","检索资料","/检索 ",[]],
  ["索引","建立索引","/索引",[]],
  ["清除索引","清除索引","/清除索引",[]],
  // project
  ["snapshot","分析窗口",null,["窗口快照","窗口取字"]],
  ["read","只读分析","/read ",[]],
  ["审阅","审阅代码","/审阅 ",[]],
  ["write","修改项目","/write ",[]],
  ["验收","修改并验收","/验收 ",[]],
  ["arena","Git 多方案",null,["/竞技场","/方案","/采纳","分支"]],
  ["mac","操作 Mac","/mac ",[]],
  // changes
  ["检查点","查看改动","/检查点",[]],
  ["对照","对照文件","/对照 ",[]],
  ["恢复检查点","恢复文件","/恢复检查点",["回滚","撤销","还原"]],
  // settings
  ["memory","记忆",null,[]],
  ["behavior","回复偏好",null,[]],
  ["quick","窗口与快捷键",null,["OCR","划词","Safari","网页正文"]],
  ["devices","设备共享",null,["iPhone","Apple","Watch","手机","手表"]],
  ["system","系统设置",null,["历史记录","导入","旧版","维护","终端","聊天界面"]],
  ["service","扩展与服务",null,[]],
  // service
  ["诊断","会话信息","/诊断",["会话诊断","会话状态"]],
  ["扩展","本机扩展","/扩展",[]],
  ["服务","MCP 服务","/服务",[]],
  ["规则","命令规则","/规则",[]],
  ["帮助","使用帮助","/帮助",[]],
  // primary
  ["guide","使用指南",null,["怎么用","如何使用","教程","新手","帮助"]],
  ["teams","模型与权限",null,["agent","bot","单聊","只读","模式","本机自动","自动选模型"]],
  ["gallery","常用模板",null,["提示词","写作","范例","填空"]],
  ["tasks","待办",null,["/进度","/继续","断点","续做","恢复任务"]]
]
test('改版前的 45 项操作、名称、命令前缀和原有搜索词仍然可用',async()=>{
  const {menuGroups,searchTools}=await import('../src/assistant.js')
  const actions=new Map(menuGroups.flatMap(group=>group.rows.map(r=>[r[0],r])))
  assert.equal(new Set(original.map(row=>row[0])).size,45)
  for(const [id,name,command,terms] of original){
    assert.ok(actions.has(id),name)
    assert.equal(actions.get(id)[3]??null,command,name)
    const searches=[name,...terms]
    if(command)searches.push(command.trim())
    for(const word of searches){
      assert.ok(searchTools(word).some(hit=>hit.row[0]===id),name+' ← '+word)
    }
  }
})
