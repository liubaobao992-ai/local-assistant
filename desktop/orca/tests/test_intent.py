"""Local shortcuts route only the user's direct request, never embedded material."""
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
import studio_acp
from studio_intent import shortcut,route_blocks,workflow_task,guide_answer
from studio_delivery import delivery_intent


class Shortcuts(unittest.TestCase):
    def test_product_questions_have_concrete_paths_including_old_names(self):
        for prompt,phrases in [
            ('请问本机小组怎么用？',('更多 → 协作与流程 → 自定义团队','从周报审校开始','保存并启用','填入周报示例','切回单聊')),
            ('「本机小组」这个功能有什么用',('固定成员','分步复核')),
            ('本地助手怎么用？',('帮我分工','看看例子','使用指南','更多')),
            ('如何使用智能分工',('自动判断','按此分工开始','直接回答','取消','保存分工')),
            ('帮我分工是什么意思',('分工', '确认')),
            ('分工协作在哪里？',('分工协作','一起写周报','用我的材料','启用并填入','切回单聊')),
            ('如何使用检查一份草稿',('分工协作','原始记录','待改草稿','点发送')),
            ('如何使用随手整理',('更多 → 随手整理','提取待办')),
            ('怎么连接本机模型',('检查连接','Start server')),
            ('省内存模式在哪里？',('更多 → 模型与权限','开启省内存模式','手动发送','本聊天')),
            ('如何切回单聊',('团队名','自动判断')),
            ('/帮助 发前核对',('原始记录','开始核对')),
            ('选段编辑怎么用？',('答复下方','只复制这段','不会自动发送')),
            ('如何使用固定团队',('从已保存的分工创建团队','保存并启用','切回单聊')),
            ('报价对比怎么用',('模板 → 报价对比','确认读取')),
            ('怎么保存草稿',('⌘S','草稿箱')),
            ('草稿箱在哪',('接着做',))]:
            answer=guide_answer([{'type':'text','text':prompt}],prompt)
            self.assertTrue(answer,prompt)
            for phrase in phrases:self.assertIn(phrase,answer,prompt)

    def test_guide_never_intercepts_other_tasks_or_referenced_content(self):
        single={'type':'text','text':'本机小组怎么用'}
        for text in ('如何使用团队协作写报告','请翻译“本机小组怎么用”','帮我写一篇本地助手使用指南',
                     '本机小组怎么用\n请写成一篇推文','本机小组怎么用？请直接做一次','/chat 如何使用本机小组',
                     '/帮助','使用指南：新的资料','本机模型怎么训练','你能做什么样的表格','草稿箱在哪里能找到汇报'):
            self.assertIsNone(guide_answer([{'type':'text','text':text}],text),text)
        for blocks in ([single,single],[single,{'type':'resource_link'}],[{'type':'resource'}]):
            self.assertIsNone(guide_answer(blocks,single['text']))

    def test_empty_arguments_are_guidance_only_no_permissions_or_inference(self):
        for key in ('文稿','表格','纪要','比价','清单','复核','协作','请教','会诊','出处','检索',
                    'read','审阅','write','验收','mac'):
            text='/'+key
            original={'type':'text','text':text+' '}
            reply=guide_answer([original],text)
            self.assertTrue(reply.startswith('**补充内容 · '),key)
            self.assertIsNone(guide_answer([original,{'type':'resource_link'}],text))
            self.assertIsNone(guide_answer([{'type':'resource','resource':{'text':text}}],text))
            self.assertIsNone(guide_answer([original],text+' 已给出目标'))
            self.assertIsNone(guide_answer([original],text+'\n原文'))
        for text in ('/帮助','/规则','/诊断','/扩展','/服务','/索引','/对照','/检查点','/恢复检查点','/清除索引','/检索 贴纸','/文稿 我的报告','/请教 @甲 你好','/mac 打开计算器'):
            self.assertIsNone(guide_answer([dict(type='text',text=text)],text),text)

    def test_common_requests(self):
        for question,start in [
            ('请帮我查看当前记忆','/记忆'), ('查看待办','/记忆'), ('查看 MCP 服务','/服务'),
            ('查看上次改动','/检查点'), ('请按工作流整理记录','/工作流 整理记录'),
            ('请使用当前工作流：整理表格','/工作流 整理表格'), ('重做第二步，重新核对','/重跑 2 重新核对'),
            ('请帮我审阅当前分支','/审阅 '), ('只读分析当前项目','/read '), ('请让团队检查需求','/协作 '),
            ('生成文件清单','/清单 '), ('复核这些资料','/复核 '), ('请帮我搜索资料库：运费','/检索 运费'),
            ('请教 [Bot: 甲](bot:abc) 任务','/请教 [Bot: 甲](bot:abc) 任务'),
            ('按工作流分别整理两周记录','/工作流 分别整理两周记录'),
        ]:
            with self.subTest(question):
                self.assertTrue(shortcut(question,start in ('/清单 ','/复核 ')).startswith(start))
        self.assertEqual(workflow_task('按当前工作流：逐项检查'),'逐项检查')
        self.assertEqual(workflow_task('/工作流 逐项检查'),'逐项检查')

    def test_no_unrequested_actions(self):
        for text in ('/chat 修改当前项目：清理','/仅对话 生成文件清单','告诉我如何执行工作流','不要审查代码',
                     '修改当前项目：这是示例','编辑当前项目：如何添加？','“建立项目索引”','清除索引','恢复检查点',
                     '只讨论操作 Mac：打开照片','发送消息','查看待办吗','如果我说“查看待办”','请翻译：分工协作',
                     '操作 Mac：打开文件\n其他内容', '修改当前项目：不要执行','/write do this'):
            self.assertEqual(shortcut(text),text)
        for b in ([dict(type='resource',resource={'text':'查看待办'})],
                  [dict(type='resource_link',uri='file:///tmp/查看待办')],
                  [dict(type='text',text='修改当前项目：改文档'),dict(type='resource_link',uri='file:///x')],
                  [dict(type='text',text='查看待办'),dict(type='text',text='举例')]):
            raw=studio_acp.text_prompt(b)
            self.assertEqual(route_blocks(b,raw),raw)

    def test_previewed_outputs(self):
        for txt,format in [('把数据整理成 Excel 表格','xlsx'),('请生成 Word 文档','docx'),
                           ('制作一份电子表格','xlsx'),('写一份周报文稿','docx'),('把数据按类别整理成 Excel 表格','xlsx')]:
            self.assertEqual(delivery_intent(txt)['output'],format)
        for txt in ('怎么生成 Excel 表格？','只解释如何生成文稿','不要生成 Word 文档','“生成 Word”是什么意思',
                    '/chat 帮我生成文稿','/read 生成表格','用这个示例教我如何导出表格',
                    '别生成表格','不要生成会议纪要','请把这句话翻译成英文，不要整理会议纪要'):
            self.assertIsNone(delivery_intent(txt),txt)

    def test_approvals_still_required(self):
        p=studio_acp.Provider()
        p.access='off'
        p.prefs={}
        p.cwd=Path.cwd()
        p.team=None
        asked=[]
        p.ask=lambda msg:asked.append(msg) or False
        p.dispatch=lambda *a,**k:self.fail('denied task was dispatched')
        for text in ('编辑当前项目：调整标题','修改并验收这个项目：修正标题','操作 Mac：打开日历'):
            self.assertIn('未获得', p.run(shortcut(text))[0])
        self.assertEqual(len(asked),3)

    def test_lookup_shows_only_requested_information(self):
        p=studio_acp.Provider()
        p.prefs={"notes":"用中文","tasks":[{"title":"核对运费","done":False}]}
        self.assertIn("核对运费",p.command(shortcut("查看待办")))
        self.assertNotIn("用中文",p.command(shortcut("查看待办")))
        self.assertIn("用中文",p.command(shortcut("查看记忆")))
        self.assertNotIn("核对运费",p.command(shortcut("查看记忆")))
        self.assertIn("用中文",p.command(shortcut("查看记忆和待办")))
        self.assertIn("核对运费",p.command("/记忆"))
        p.local_models=["local/small","local/large"]
        p.catalog=studio_acp.options(p.local_models)
        p.selected="studio-team"
        p.team=p.catalog[p.selected][3]
        p.access="off"
        p.history=[]
        info=p.command(shortcut("查看会话状态"))
        self.assertIn("当前团队**　本机小组",info)
        self.assertIn("本机模型**　自动选择（local/small）",info)
        self.assertIn("默认权限**　仅对话",info)
        self.assertIn("local/large",p.command(shortcut("查看可用模型")))
        p.team["members"][1]["model"]="local/large"
        self.assertIn("评审员（local/large）",p.command("/诊断"))
        p.team=None
        p.selected=next(i for i in p.catalog if i.startswith('read-'))
        p.access="readOnly"
        self.assertIn("默认权限**　只读当前项目",p.command("/诊断"))
