"""Conservative Chinese shortcuts for the local composer. No tools are run here."""
from functools import lru_cache
import json
from pathlib import Path
import re

from dialogue import explicitly_text_only

_EXACT = {
    '帮助': '帮助', '你能做什么': '帮助', '查看帮助': '帮助', '查看工具列表': '帮助',
    '查看记忆': '记忆 偏好', '查看待办': '记忆 待办', '查看我的待办': '记忆 待办', '查看待办事项': '记忆 待办',
    '查看会话记忆': '记忆 偏好', '查看当前记忆': '记忆 偏好', '查看记忆和待办': '记忆',
    '诊断当前会话': '诊断', '查看可用模型': '诊断 模型', '查看会话状态': '诊断', '会话诊断': '诊断',
    '查看命令规则': '规则', '查看本机扩展': '扩展', '查看mcp服务': '服务', '列出mcp服务': '服务',
    '查看上次改动': '检查点', '查看检查点': '检查点', '查看候选方案': '方案',
    '查看工作流进度': '进度', '查看工作流成果': '进度', '查看检查点历史': '检查点',
    '建立项目索引': '索引', '建立资料索引': '索引', '重建项目索引': '索引',
}
_PREFIX = re.compile(r'^(?:请你|请(?!教|团队))?(?:帮我|给我|替我)?\s*')
_QUESTION = re.compile(r'^(?:如何|怎么|能否|是否|为什么|解释|举例|假设|如果|比如|请问|我想知道|什么是)|[?？]|(?:吗|么|呢)[。！!\s]*$')
_NEGATIVE = re.compile(r'(?<![分识类区级性特])别|不要|不用|不需要|无需|不必|禁止|暂不|不得|不能|取消|只(?:聊|讨论|解释|回答|说)|仅(?:聊天|讨论|解释|回答)')
_WORKFLOW = re.compile(r'^(?:按(?:照)?|使用|执行|运行|用|走)(?:当前|已有|我的|保存的|这个|本次|本聊天的)?工作流(?:来)?[\s，,：:]*([\s\S]+)')
_NUMBER = {v:str(i) for i,v in enumerate('一二三四五六七八',1)}


@lru_cache(maxsize=1)
def _guide_topics():
    """The installed, read-only guide is also used by the renderer."""
    rows=json.loads(Path(__file__).with_name('guide.json').read_text(encoding='utf-8'))
    return {name:row for row in rows for name in row['terms']}


@lru_cache(maxsize=1)
def _input_prompts():
    return json.loads(Path(__file__).with_name('input-prompts.json').read_text(encoding='utf-8'))


def guide_answer(blocks,text):
    """Recognize whole, single-message UI questions. No model, link or workspace access."""
    if len(blocks)!=1 or blocks[0].get('type')!='text' or not text or len(text)>96 or '\n' in text:
        return None
    # An empty tool prefix cannot start an inference, file read or permission
    # flow. Keep real arguments, mentions and standalone commands intact.
    if text.startswith('/') and text==blocks[0].get('text','').strip():
        card=_input_prompts().get(text[1:])
        if card:
            return f"**补充内容 · {card['title']}**\n\n{card['hint']}"
    value=re.sub(r'[ \t\u3000]+','',text).rstrip('？?！!。')
    value=re.sub(r'^(?:请问一下|请问|请教一下|请告诉我|能告诉我|我想知道|请)', '',value)
    if value in ('本地助手怎么用','如何使用本地助手','怎么使用本地助手','本地助手能做什么','本地助手使用指南',
                 '你能做什么','使用指南','新手指南','这个软件怎么用','这个应用怎么用'):
        return ("**第一次使用本地助手**\n\n"
                "1. 在输入框写下目标并发送。简单问题直接答，复杂任务会先给分工建议。\n"
                "2. 点「帮我分工」可以主动看安排。核对或调整后，再点「按此分工开始」。\n"
                "3. 想试用，点「新任务 → 看看例子」。没连接模型时，可以先试用报价示例。\n\n"
                "在「更多 → 模型与权限」检查连接。左侧「指南」可查看使用指南和操作示例，「接着做」能找回草稿和待办。")
    if re.fullmatch(r'(?:如何|怎么|怎样)(?:切回单聊|回到单聊|退出(?:本机小组|自定义团队|团队模式|团队))',value):
        return ("**切回单聊**\n\n点输入框上方的「切回单聊」，也可点「团队 · 团队名」再切回。"
                "如果还在回答，请先等本轮结束或停止任务。在简洁对话里看到「自动判断」或「直接回答」就已切回。原来的记录和已保存的团队都会保留。")
    value=re.sub(r'^本地助手(?:中|里)?的?', '',value)
    if value in ('怎么保存草稿','如何保存草稿','怎么暂存草稿','如何暂存草稿','哪里找回草稿','怎么找回草稿'):
        value='草稿箱怎么用'
    if value in ('怎么连接本机模型','如何连接本机模型','本机模型怎么连接','本机模型怎么设置'):
        value='本机模型怎么用'
    match=(re.fullmatch(r'(.{2,12}?)(?:这个功能)?(?:怎么用|如何用|如何使用|怎么使用|怎么操作|怎么打开|在哪(?:里)?|有什么用(?:途)?|有什么功能|是做什么的|是干什么的|是干嘛的|是什么意思|是什么|使用方法)(?:呢|啊|呀|吗)?',value)
           or re.fullmatch(r'(?:如何|怎么|怎样)(?:打开|找到|使用|启用|设置|用)(.{2,12}?)(?:呢|啊|呀|吗)?',value)
           or re.fullmatch(r'/帮助(.{2,12})',value))
    if not match:
        return None
    key=match[1].removeprefix('「').removesuffix('」')
    row=_guide_topics().get(key)
    if not row:return None
    steps='\n'.join(f"{i}. {step}" for i,step in enumerate(row["steps"],1))
    intro=row['intro']
    if key in ('本机小组','本地小组'):
        intro=row['legacy']+intro
    return f"**使用指南 · {row['title']}**\n\n{intro}\n\n**打开「{row['path']}」**\n\n{steps}\n\n{row['note']}"


def instruction(text):
    return _PREFIX.sub('', text.strip()).strip()


def workflow_task(text):
    if text.startswith('/工作流 '):
        return text[5:].strip()
    first = instruction(text)
    match = _WORKFLOW.match(first)
    if match and not _QUESTION.search(first.splitlines()[0]) and not _NEGATIVE.search(first.splitlines()[0]):
        return match[1].strip()
    return None


def shortcut(text, has_links=False):
    """Only direct, unquoted requests can select a route. Never infer a destructive command."""
    if not text or text.startswith('/') or len(text)>64000:
        return text
    request=instruction(text)
    if not request:
        return text
    first=request.splitlines()[0]
    if not has_links and request in ('你能做什么？','你能做什么?'):
        return '/帮助'
    if _QUESTION.search(first) or _NEGATIVE.search(first) or explicitly_text_only(first):
        return text
    if not has_links and '\n' not in text:
        name=_EXACT.get(request.rstrip('。！!').lower().replace(' ',''))
        if name:
            return '/'+name
        found=re.fullmatch(r'(?:检索资料|搜索资料库|在资料库(?:中|里)?[搜检]索)[：:\s]+(.+)',request)
        if found:
            return '/检索 '+found[1]
        found=re.fullmatch(r'(?:重跑|重做|重新执行)第?\s*([1-8一二三四五六七八])\s*步[：:，,\s]*(.*)',request)
        if found:
            return ('/重跑 '+_NUMBER.get(found[1],found[1])+' '+found[2]).strip()
    task=workflow_task(text)
    if task:
        return '/工作流 '+task
    if re.match(r'^(?:请教|问问|咨询)\s*\[Bot: ',request):
        return '/请教 '+re.sub(r'^(请教|问问|咨询)\s*','',request)
    if re.match(r'^(?:请团队|让团队|团队协作|分工协作|分工处理|多人协作|组织团队|协作完成|一起分工)',request):
        return '/协作 '+request
    if has_links and re.match(r'^(?:复核|交叉核对|核查)(?:所选|这些|这份|附件|文件|资料|材料|\s*@)',request):
        return '/复核 '+request
    if has_links and re.match(r'^(?:请)?(?:生成|制作|整理|列出|导出|创建|做一份).{0,24}(?:文件|资料)清单',first):
        return '/清单 '+request
    # Keep permissions explicit. A natural-language request to widen the scope
    # must include a concrete target and still passes through the ACP approvals.
    if not has_links and '\n' not in text and len(request)<=1000 and not re.search(r'[“”「」`<>]|file://|@|(?:示例|举例|翻译|是什么|这句话)',request):
        for pattern,cmd in (
            (r'^(?:只读分析|只读检查|只读查看)(?:当前|这个)?项目','read'),
            (r'^(?:审阅|审查|评审)(?:当前|本次|这个|一下)?(?:分支|代码|改动)','审阅'),
            (r'^(?:修改并验收|修改并测试)(?:当前|这个)?项目[：:\s]+\S','验收'),
            (r'^(?:修改|编辑)(?:当前|这个)项目[：:\s]+\S','write'),
            (r'^(?:操作|控制)\s*Mac[：:\s]+\S','mac'),
        ):
            if re.match(pattern, request, re.I):
                return '/'+cmd+' '+request
    return text


def route_blocks(blocks, text):
    # Never derive a shortcut from a URI, file content, a tool result, or a
    # second pasted block. Explicit protocol commands keep their original form.
    if re.match(r'^/(继续|恢复检查点|对照|检查点|进度)(?:\s|$)',text):
        if len(blocks)!=1 or blocks[0].get('type')!='text':
            raise ValueError("请单独发送本条命令，不要附加资料。")
    if text.startswith('/') or any(b.get('type') not in ('text','resource_link') for b in blocks):
        return text
    written=[b.get('text','') for b in blocks if b.get('type')=='text' and b.get('text','').strip()]
    if len(written)!=1:
        return text
    raw=written[0].strip()
    visible=re.sub(r'<orca_context>.*?</orca_context>','',raw,flags=re.S).strip()
    if not visible or not raw.startswith(visible):
        return text
    routed=shortcut(visible, any(b.get('type')=='resource_link' for b in blocks))
    if routed==visible:
        return text
    return routed
