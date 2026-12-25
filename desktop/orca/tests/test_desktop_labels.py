"""Keep desktop labels specific to the client and preserve external service identities."""
from pathlib import Path
import json
import re
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import native


class DesktopLabels(unittest.TestCase):
    def test_local_copy_only(self):
        catalog={'settings':{'appearance':{'language':{'description':'选择 Orca 界面使用的语言'}},
                             'general':{'about':{'version':'Orca {{version}}'}},
                             'browser':{'passwords':{'description':'Orca 会提示保存登录信息'}}},
                 'remote':{'login':'连接到 Orca','account':'你的 Orca 账号'},
                 'notifications':{'test':{'body':'这是一条来自 Orca 的测试通知',
                          'keywords':'Orca 搜索关键词','site':'https://orca.dev/docs',
                          'command':'用 \u0060orca status\u0060','app':'Orca Mobile','name':'Orca'}}}
        snapshot=json.dumps(catalog)
        labels=native.local_descriptions(catalog)
        self.assertEqual(labels['选择 Orca 界面使用的语言'],'选择界面语言')
        self.assertEqual(labels['Orca 会提示保存登录信息'],'本地助手会提示保存登录信息')
        self.assertEqual(labels['这是一条来自 Orca 的测试通知'],'这是一条来自本地助手的测试通知')
        self.assertEqual(labels['Orca'],'本地助手')
        self.assertEqual(labels['Orca {{version}}'],'本地助手 {{version}}')
        self.assertEqual(labels['连接到 Orca'],'连接到本地助手')
        self.assertEqual(labels['你的 Orca 账号'],'你的云端账户')
        self.assertEqual(labels['Orca Mobile'],'移动伴侣')
        for after in labels.values():
            self.assertIsNone(re.search(r'orca',after,re.I))
        self.assertEqual(snapshot,json.dumps(catalog))

    def test_placeholders_and_menu(self):
        client={'installedBundleReplaced':{'detailWithVersions':'已安装 {{installedVersion}}，请重启 Orca 后打开 {{path}}'}}
        labels=native.local_descriptions(client)
        for before,after in labels.items():
            self.assertEqual(re.findall(r'\{\{.*?\}\}',before),re.findall(r'\{\{.*?\}\}',after))
        def quoted(s):
            return chr(96)+''.join(c if ord(c)<128 else '\\u%04X'%ord(c) for c in s)+chr(96)
        source=','.join(map(quoted,['关于 Orca','隐藏 Orca','{{title}} — Orca',
                      'Orca','Orca CLI','Orca Relay','停止所有终端会话并退出 Orca？']))
        result=native.local_mac_menu(source,{'quitAndStopAllSessions':{'message':'停止所有终端会话并退出 Orca？'}})
        self.assertIn(quoted('停止所有终端会话并退出本地助手？'),result)
        for label in ('关于本地助手','隐藏本地助手','{{title}} — 本地助手','本地助手','本地助手 CLI','中继服务'):
            self.assertIn(quoted(label),result)
        self.assertNotIn('Orca',result)

    def test_drop_never_suggests_deletion_or_changes_other_commands(self):
        drop={'ffc769ca29':'删除文件夹以添加项目'}
        side={'sidebar':{'project':{'drop':drop}},'NonGitFolderDialog':{},
              'deleteProject':'删除项目','useSidebarProjectDrop':{'windowsDriveOnWslHost':'{{value0}}'}}
        hooks={'useGlobalFileDrop':{'template':'{{count}}'}}
        native.folder_labels({'auto':{'components':{'sidebar':side},'hooks':hooks}})
        self.assertEqual(drop['ffc769ca29'],'松开即可添加项目')
        self.assertIn('打开范围',drop['669e12dd97'])
        self.assertIn('直接查看',side['NonGitFolderDialog']['8fba4b8cbb'])
        self.assertNotIn('删除',str(hooks)+str(side['useSidebarProjectDrop']))
        self.assertEqual(side['deleteProject'],'删除项目')
        self.assertIn('{{value0}}',str(side))
        self.assertIn('{{count}}',str(hooks))

    def test_menu_requires_all_anchors(self):
        with self.assertRaises(ValueError):native.local_mac_menu('unrelated application')

