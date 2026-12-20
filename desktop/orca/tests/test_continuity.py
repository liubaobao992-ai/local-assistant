"""Exercise durable restarts with a real isolated worker and synthetic local replies."""
import contextlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

SRC=Path(__file__).resolve().parents[1]/"src"
sys.path.insert(0,str(SRC))
import studio_acp as acp
from checkpoints import CheckpointRecorder
from local_tools import Tools
from studio_intent import route_blocks,shortcut

# Both model entry points are replaced inside the worker. The ACP pipes, workflow
# engine, materials, preview, file writes and checkpoint calls are production code.
WORKER='''
import sys, os, json, threading, time
from pathlib import Path
from unittest.mock import Mock
sys.path.insert(0,PROJECT)
from desktop import bridge
import studio_delivery
request=json.loads(sys.stdin.buffer.readline())
if request["op"] in ("run","nativeDelivery"):
    script=iter(json.loads(Path("script").read_text()))
    with Path("requests").open("a") as f:f.write(json.dumps(request)+"\\n")
    def chat(messages,schemas=None):
        value=next(script)
        with Path("calls").open("a") as f:f.write(json.dumps([value,messages])+"\\n")
        if value=="error":raise ValueError("模拟中断")
        if value=="exit":os._exit(9)
        if value=="wait":time.sleep(30)
        return {"content":value}
    model=Mock(model="fixture",models=["fixture"])
    model.chat.side_effect=chat
    bridge.LocalModel=studio_delivery.LocalModel=Mock(return_value=model)
    bridge.threading=Mock(Event=threading.Event,Lock=threading.Lock)
    if Path("lose-receipt").exists():
        emit=bridge.emit
        def drop(kind,**fields):
            if kind=="checkpoint":os._exit(9)
            emit(kind,**fields)
        bridge.emit=drop
try:bridge.run_request(request,inbox=iter(sys.stdin.buffer))
except Exception as exc:bridge.emit("error",text=str(exc) or type(exc).__name__)
'''


class DurableWorkflow(unittest.TestCase):
    def setUp(self):
        stack=contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.home=Path(stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        self.cwd=self.home/"项目"
        self.cwd.mkdir()
        self.engine=self.home/"engine"
        self.engine.mkdir()
        (self.engine/"bridge.py").write_text(WORKER.replace("PROJECT",repr(str(SRC.parents[2]))))
        self.owner=str(uuid4())
        stack.enter_context(patch.dict(os.environ,HOME=str(self.home),ORCA_AGENT_SESSION_ID=self.owner,
                                      STUDIO_ACCOUNT_HOME=str(self.home/"LocalAssistant/Native")))
        stack.enter_context(patch.object(acp,"ENGINE",self.engine))
        stack.enter_context(patch.object(acp,"models",return_value=["fixture"]))
        self.sent=[]
        stack.enter_context(patch.object(acp,"write",side_effect=self.sent.append))
        self.provider=self.open()
        self.file=self.provider.state/"continuity"/(self.owner+".json")
        stack.enter_context(patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(self.provider.state)))

    def open(self,session=None):
        p=acp.Provider()
        p.console=False
        p.session_open({"cwd":str(self.cwd),"sessionId":session},"resume" if session else "new")
        p.ask=lambda msg:False
        return p

    def script(self,*items):
        (self.engine/"script").write_text(json.dumps(items))

    def events(self,name):
        return [json.loads(line) for line in (self.engine/name).read_text().splitlines()]

    def job(self):
        return acp.read(self.file)["workflow"]

    def test_single_workflow_shows_one_final_answer_and_retains_earlier_work(self):
        p=self.provider
        acp.save(p.state/"sessions"/(self.owner+".json"),{"steps":["梳理","拟稿","定稿"]})
        with contextlib.closing(sqlite3.connect(p.database)) as db:
            db.execute("CREATE TABLE agent_session_records (session_id TEXT, record_json TEXT)")
        self.script("原始依据","相同的方案","相同的方案")
        p.prompt(42,{"prompt":[{"type":"text","text":"/工作流 整理明天的安排"}]})
        events=[m["params"]["update"] for m in self.sent if m.get("method")=="session/update"]
        def updates(kind):
            return [item for item in events if item.get("sessionUpdate")==kind]
        self.assertEqual([e["content"]["text"] for e in updates("agent_message_chunk")],["相同的方案"])
        records=[e for e in updates("tool_call_update") if e.get("title","").startswith("第 ")]
        self.assertEqual([e["content"][0]["content"]["text"] for e in records],["原始依据","相同的方案"])
        self.assertEqual([e["status"] for e in records],["completed","completed"])
        self.assertEqual([s["output"] for s in self.job()["steps"]],["原始依据","相同的方案","相同的方案"])
        self.assertIn("原始依据",p.command("/进度 1"))

    def test_restart_keeps_original_steps_and_handoff_across_team_switch(self):
        p=self.provider
        p.prefs={"steps":["抽取","检查","写出结论"]}
        self.script("第一步的依据","error")
        with self.assertRaisesRegex(ValueError,"模拟中断"):p.run("/工作流 归纳项目")
        self.assertEqual(self.job()["status"],"failed")
        self.assertEqual(self.file.stat().st_mode & 0o777,0o600)
        self.assertNotIn("第一步的依据",p.file.read_text())
        q=self.open(p.session)
        self.assertEqual(len(self.events("requests")),1)
        self.assertIn("1/3",q.command("/进度"))
        self.assertIn("第一步的依据",q.command("/进度 1"))
        self.assertIn("还没有收到",q.command("/进度 2"))
        q.prefs={"steps":["后来改过的模板"]}
        q.team=q.catalog["studio-team"][3]
        self.script("核对结果","最终结论")
        result=q.run("/继续")[0]
        self.assertIn("最终结论",result)
        req=self.events("requests")[-1]
        self.assertEqual([s["id"] for s in req["group"]["sopSteps"]],["step2","step3"])
        self.assertEqual(req["group"]["sopSteps"][0]["instruction"],"检查")
        self.assertIn("第一步的依据",str(self.events("calls")[-1]))
        self.assertTrue(all(s["readOnly"] for s in req["group"]["sopSteps"]))
        self.assertFalse(req["group"]["workspaceTools"])
        self.assertEqual(req["settings"]["tools"],"off")
        self.assertEqual(self.job()["status"],"completed")
        self.assertIn("3/3",q.run("/继续")[0])
        self.assertEqual(len(self.events("requests")),2)

    def test_cancel_then_resume_with_attachment_reapproval_and_digest(self):
        f=self.cwd/"材料.md"
        f.write_text("初稿")
        p=self.provider
        p.prefs={"steps":["阅读","复核"]}
        self.script("读完了","wait")
        with contextlib.ExitStack() as stack:
            worker=threading.Thread(target=p.run,args=("/工作流 汇总",[{"path":f.name,"isDirectory":False}]))
            worker.start()
            stack.callback(worker.join,4)
            stack.callback(p.stop)
            deadline=time.monotonic()+7
            while time.monotonic()<deadline and not (self.file.exists() and self.job()["steps"][0].get("output")):
                time.sleep(.03)
            q=self.open()
            self.assertIn("进行中",q.command("/进度"))
            with self.assertRaisesRegex(ValueError,"仍在运行"):q.run("/继续")
        self.assertFalse(worker.is_alive())
        self.assertEqual(self.job()["status"],"paused")
        self.assertTrue(self.job()["attachments"][0]["digest"])
        with self.assertRaisesRegex(ValueError,"未授权"):q.run("/继续")
        self.assertEqual(len(self.events("requests")),1)
        f.write_text("外部修改")
        q.ask=lambda msg:f.name in msg
        with self.assertRaisesRegex(ValueError,"变更"):q.run("/继续")
        self.assertEqual(self.job()["steps"][0]["output"],"读完了")
        f.write_text("初稿")
        self.script("复核完成")
        self.assertIn("复核完成",q.run("/继续")[0])
        self.assertIn("读完了",str(self.events("calls")[-1]))

    def test_worker_exit_and_provider_crash_release_process_lease(self):
        p=self.provider
        p.prefs={"steps":["整理","总结"]}
        self.script("保留","exit")
        with self.assertRaises(ValueError):p.run("/工作流 汇总")
        self.assertEqual(self.job()["steps"][0]["output"],"保留")
        code="""
import sys,os
sys.path.insert(0,sys.argv[1])
sys.path.insert(0,sys.argv[2])
import studio_acp as acp
acp.models=lambda:[]
p=acp.Provider()
p.session_open({"cwd":sys.argv[3]},"new")
with acp.Continuity(p).open() as log:
    log.doc["workflow"]["status"]="running"
    log.flush()
    os._exit(19)
"""
        result=subprocess.run([sys.executable,"-I","-B","-c",code,str(SRC),str(SRC.parents[2]),str(self.cwd)],
                              timeout=10)
        self.assertEqual(result.returncode,19)
        q=self.open()
        self.assertIn("已中断",q.command("/进度"))
        self.assertEqual(len(self.events("requests")),1)
        self.script("继续完成")
        self.assertIn("继续完成",q.run("/继续")[0])

    def test_export_resumes_without_repeating_model_or_lost_write_receipt(self):
        p=self.provider
        p.prefs={"steps":["提取关键事实","写正文"]}
        self.script("前一步证据","error")
        with self.assertRaisesRegex(ValueError,"模拟中断"):p.run("/工作流 生成 Word 文稿")
        self.assertIn("1/3",p.command("/进度"))
        q=self.open()
        self.script("最终文稿")
        asked=[]
        q.ask=lambda command:asked.append(command) or True
        (self.engine/"lose-receipt").touch()
        with self.assertRaisesRegex(ValueError,"不能重复导出"):q.run("/继续")
        self.assertEqual(len(asked),1)
        self.assertIn("前一步证据",str(self.events("calls")[-1]))
        self.assertEqual(self.events("requests")[-1]["deliveryResults"][0]["output"],"前一步证据")
        self.assertTrue(self.job()["published"])
        self.assertEqual(len(list(self.cwd.glob("*.docx"))),1)
        r=self.open()
        self.assertIn("不能重复导出",r.run("/继续")[0])
        self.assertIn(".docx",r.command("/检查点"))
        self.assertEqual(len(self.events("requests")),2)
        self.assertEqual(len(list(self.cwd.glob("*.docx"))),1)

    def test_export_bad_sheet_then_decline_never_replays(self):
        p=self.provider
        p.prefs={"steps":["核实","制表"]}
        self.script("表格依据","无效数据")
        with self.assertRaisesRegex(ValueError,"列名"):p.run("/工作流 生成 Excel 表格")
        self.assertIn("1/3",p.command("/进度"))
        self.script('{"headers":["项目"],"rows":[["有效数据"]]}')
        result=p.run("/继续")[0]
        self.assertEqual(result.count("有效数据"),1)
        self.assertIn("没有创建",result)
        self.assertIn("3/3",p.run("/继续")[0])
        self.assertEqual(len(self.events("requests")),2)
        self.assertFalse(list(self.cwd.glob("*.xlsx")))

    def test_cancel_before_export_then_resume_only_preview_and_confirmation(self):
        p=self.provider
        p.prefs={"steps":["制表"]}
        self.script('{"headers":["项目"],"rows":[["有效数据"]]}')
        p.ask=lambda _:p.stop() or False
        p.run("/工作流 生成 Excel 表格")
        self.assertEqual(self.job()["status"],"paused")
        self.assertNotIn("headers",p.command("/进度 1"))
        self.assertIn("| 有效数据 |",p.command("/进度 1"))
        self.assertFalse(list(self.cwd.glob("*.xlsx")))
        q=self.open()
        self.script()
        q.ask=lambda msg:".xlsx" in msg
        self.assertIn("回读校验",q.run("/继续")[0])
        self.assertEqual(len(self.events("calls")),1)
        self.assertIn("2/2",q.run("/继续")[0])
        self.assertEqual(len(list(self.cwd.glob("*.xlsx"))),1)

    def test_no_cross_chat_workspace_profile_or_implicit_resume(self):
        p=self.provider
        self.script("保留","error")
        with self.assertRaises(ValueError):p.run("/工作流 测试")
        with patch.dict(os.environ,ORCA_AGENT_SESSION_ID=str(uuid4())):
            self.assertIn("还没有",self.open().run("/继续")[0])
            with self.assertRaisesRegex(ValueError,"所有者"):self.open(p.session)
        self.assertEqual(shortcut("继续"),"继续")
        self.assertEqual(shortcut("继续工作流"),"继续工作流")
        for command in ("/继续","/恢复检查点 1"):
            with self.assertRaises(ValueError):route_blocks([{"type":"resource","resource":{"text":command}}],command)
        with self.assertRaises(ValueError):p.run("/继续 其他任务")
        with patch.dict(os.environ,STUDIO_ACCOUNT_HOME=str(self.home/"another/LocalAssistant/Native")):
            with self.assertRaises(ValueError):p.run("/继续")
        self.cwd.rename(self.home/"之前的项目")
        self.cwd.mkdir()
        with self.assertRaises(ValueError):p.run("/继续")
        with self.assertRaises(ValueError):self.open().run("/继续")
        self.assertEqual(len(self.events("requests")),1)

    def checkpoint(self,*paths,legacy=False):
        key=str(uuid4())
        writer=Tools(self.cwd,lambda _:False)
        rec=writer.checkpoint_recorder=CheckpointRecorder(self.cwd,key)
        for path in paths:
            if (self.cwd/path).exists():writer.edit_file(path,"之前","现在")
            else:writer.write_file(path,"新增文件")
        if legacy:
            self.provider.last_checkpoint=key
            self.provider.persist()
        else:
            with acp.Continuity(self.provider).open() as log:log.checkpoint(key,rec.summary())
        return key

    def test_legacy_history_stable_number_single_file_restore_and_conflict(self):
        path="12 月计划.md"
        odd="特殊\n名称`.txt"
        (self.cwd/path).write_text("之前\n")
        self.checkpoint(path,odd,legacy=True)
        p=self.open(self.provider.session)
        self.assertIn("早期记录",p.command("/检查点"))
        self.checkpoint("第二份.md")
        self.assertIn("记录 2",p.command("/检查点"))
        self.assertIn("修改",p.command("/检查点 1"))
        self.assertIn("+现在",p.command("/对照 1 #1"))
        self.assertIn("+现在",p.command("/对照 1 "+path))
        self.assertIn("特殊\\u000a",p.command("/对照 1 #2"))
        self.assertIn("新增文件",p.command("/对照 第二份.md"))
        self.assertIn("取消",p.command("/恢复检查点 1 #2"))
        self.assertTrue((self.cwd/odd).exists())
        with self.assertRaises(ValueError):p.command("/恢复检查点 99")
        with self.assertRaises(ValueError):p.command("/对照 1 #3")
        prompts=[]
        p.ask=lambda command:prompts.append(command) or True
        (self.cwd/path).write_text("人工修改")
        self.assertIn("冲突",p.command("/恢复检查点 1"))
        self.assertTrue((self.cwd/odd).exists())
        self.assertIn("已恢复",p.command("/恢复检查点 1 #2"))
        self.assertNotIn(path,prompts[-1])
        self.assertFalse((self.cwd/odd).exists())
        self.assertEqual((self.cwd/path).read_text(),"人工修改")
        self.assertTrue((self.cwd/"第二份.md").exists())
        self.assertIn("已有恢复",p.command("/恢复检查点 1 #2"))
        self.assertEqual(len(prompts),2)
        self.assertIn("已恢复",p.command("/恢复检查点"))
        self.assertFalse((self.cwd/"第二份.md").exists())

    def test_checkpoint_selection_pinned_to_file_list_at_approval(self):
        key=self.checkpoint("a.txt")
        def ask(_):
            writer=Tools(self.cwd,lambda _:False)
            writer.checkpoint_recorder=CheckpointRecorder(self.cwd,key)
            writer.write_file("after.txt","另一份")
            return True
        self.provider.ask=ask
        with self.assertRaisesRegex(ValueError,"列表已变化"):
            self.provider.command("/恢复检查点 1")
        self.assertTrue((self.cwd/"a.txt").exists())
        self.assertTrue((self.cwd/"after.txt").exists())

    def test_long_journal_handoff_is_scoped_bounded_and_not_persisted(self):
        p=self.provider
        with contextlib.closing(sqlite3.connect(p.database)) as db:
            db.executescript("""
            CREATE TABLE agent_session_records(session_id,record_json);
            CREATE TABLE journal_chat_state(session_id,epoch);
            CREATE TABLE journal_removed_turns(session_id,epoch,turn_id);
            CREATE TABLE journal_items(session_id,epoch,root,hidden,subagent_row,kind,context_clear,
                ordinal,sequence,message_role,payload_json,lifecycle_state,item_id,turn_item_id,turn_id);
            """)
            db.execute("INSERT INTO agent_session_records VALUES(?,?)",
                       (self.owner,json.dumps({"provider":"studio-local","location":{}})))
            db.execute("INSERT INTO journal_chat_state VALUES(?,1)",(self.owner,))
            def row(n,kind,role,text,turn,clear=0):
                body=json.dumps({"body":{"blocks":[{"type":"text","text":text},{"type":"thought","text":"私密推理"}]}})
                db.execute("INSERT INTO journal_items VALUES(?,1,1,0,0,?,?,?,?,?,?,?,?,?,?)",
                           (self.owner,kind,clear,n,n,role,body,"completed",n,turn,turn))
            for i in range(180):
                q={0:"清空之前",1:"用户约定海风项目",2:"删除的记录"}.get(i,f"需求 {i}")
                row(3*i,"message","user",q,3*i+1)
                row(3*i+1,"turn",None,"",3*i+1)
                row(3*i+2,"message","assistant","答复 "+str(i),3*i+1)
            db.execute("UPDATE journal_items SET context_clear=1 WHERE ordinal=2")
            db.execute("INSERT INTO journal_removed_turns VALUES(?,1,7)",(self.owner,))
            db.commit()
        p.read_context()
        solo=p.build_request("接下来怎么做","off")
        p.team=p.catalog["studio-team"][3]
        team=p.build_request("接下来怎么做","off")
        anchor=team["groupHistory"][0]
        self.assertEqual(anchor["speaker"],"历史摘要")
        self.assertTrue(anchor["text"].startswith("[CONTEXT COMPACTION]"))
        self.assertEqual(anchor["text"],solo["history"][1]["content"])
        for history in [team["groupHistory"],solo["history"]]:
            self.assertIn("海风项目",str(history))
            self.assertIn("答复 179",str(history))
            for bad in ["私密推理","删除的记录","清空之前"]:self.assertNotIn(bad,str(history))
            self.assertLess(len(str(history)),25000)
        p.persist()
        self.assertNotIn("海风项目",p.file.read_text())
        self.assertFalse(self.file.exists())


if __name__=="__main__":unittest.main()
