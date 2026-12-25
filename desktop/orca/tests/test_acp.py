"""Tests for Studio's native provider. No account, user data or remote server needed."""
import contextlib
import sqlite3
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
import studio_acp as acp
from studio_journal import conversation

FAKE = """
import sys, json
for line in sys.stdin:
    r=json.loads(line)
    if 'id' not in r:continue
    if r['method']=='initialize':
        result={'protocolVersion':r['params']['protocolVersion'],'capabilities':{'tools':{}}}
    elif r['method']=='tools/list':
        result={'tools':[{'name':'echo','inputSchema':{'type':'object'}}]}
    elif r['method']=='tools/call':
        result={'content':[{'type':'text','text':r['params']['arguments']['text']}]}
    print(json.dumps({'id':r['id'],'jsonrpc':'2.0','result':result}),flush=True)
"""

class NativeAgent(unittest.TestCase):
    def setUp(self):
        stack=contextlib.ExitStack()
        self.addCleanup(stack.close)
        self.dir=Path(stack.enter_context(tempfile.TemporaryDirectory())).resolve()
        self.cwd=self.dir/"project"
        self.cwd.mkdir()
        stack.enter_context(patch.dict(os.environ,{"STUDIO_ACCOUNT_HOME":str(self.dir/"LocalAssistant/Native")}))
        stack.enter_context(patch.object(acp,"models",return_value=["local/test"]))
        self.out=[]
        stack.enter_context(patch.object(acp,"write",side_effect=self.out.append))
        self.provider=p=acp.Provider()
        p.console=False
        self.session=p.session_open({"cwd":str(self.cwd)},"new")["sessionId"]

    def test_live_discussion_progress_follows_actual_speakers_and_keeps_other_plans(self):
        p=self.provider
        p.team={"title":"周报审校","mode":"discussion","members":[
            {"name":"编辑","role":"整理记录"},{"name":"审校","role":"核对数字"}]}
        data=p.build_request("写周报","off")
        self.assertTrue(data["group"]["studioChat"])
        plans=[]
        emit=lambda kind,entries:plans.append(entries)
        progress=acp.DiscussionProgress(data,emit)
        for kind,member in (("delta","member-0"),("speaking","member-1"),("reply","member-1"),
                            ("speaking","member-0"),("reply","member-0")):
            progress.observe(kind,member)
        self.assertEqual([x["content"] for x in plans[0]],["审校 · 核对数字","编辑 · 汇总答复"])
        self.assertEqual([[x["status"] for x in plan] for plan in plans],[
            ["in_progress","pending"],["completed","pending"],["completed","in_progress"],["completed","completed"]])
        for request in ({**data,"prompt":"@审校 检查"},{**data,"group":{**data["group"],"mode":"smart"}},
                        {**data,"group":{**data["group"],"sopSteps":[{}]}}):
            acp.DiscussionProgress(request,emit).observe("speaking","member-1")
        progress.observe("plan",None)
        progress.observe("speaking","member-0")
        self.assertEqual(len(plans),4)
        self.assertEqual(progress.heading("member-0","编辑","summary"),"编辑")
        live=acp.DiscussionProgress(data,emit)
        review=live.heading("member-1","审校","reply")
        summary=live.heading("member-0","编辑","summary")
        self.assertEqual((review,summary),("审校 · 成员意见","编辑 · 汇总答复"))
        for sep in ("\n","\n\n"):
            rows=[{"q":"写周报","a":f"**{review}**\n\n有依据。{sep}**{summary}**\n\n成果。"}]
            history=acp.group_history(rows,{"审校","编辑"})
            self.assertEqual([line["speaker"] for line in history],["用户","审校","编辑"])
            self.assertEqual(history[-1]["text"],"成果。")

    def test_only_orca_persists_messages(self):
        p=self.provider
        p.chat_id=str(uuid4())
        p.history=[{"q":"user-secret","a":"assistant-secret"}]
        p.persist()
        self.assertEqual(acp.read(p.file)["owner"],p.chat_id)
        self.assertNotIn("secret",p.file.read_text())
        for path in ("chats","native-chats","tab-links","handoffs"):
            self.assertFalse((p.state/path).exists())
        with self.assertRaisesRegex(ValueError,"所有者"):
            acp.Provider().session_open({"sessionId":self.session,"cwd":str(self.cwd)},"load")

    def test_new_model_and_permissions(self):
        p=self.provider
        self.assertEqual(p.access,"off")
        t={"title":"评审","id":str(uuid4()),"mode":"independent",
           "members":[{"name":name,"role":"校对"} for name in ("甲","乙")]}
        acp.save(p.state/"teams.json",[t])
        p.handle({"id":22,"method":"session/set_model","params":{"sessionId":self.session,"modelId":"team-"+t["id"]}})
        self.assertEqual(self.out[-1]["result"],{})
        self.assertEqual(p.team,t)
        self.assertTrue(p.build_request('test','readOnly')['group']['rules']['localOnly'])
        with self.assertRaisesRegex(ValueError,"团队"):
            p.run('/write do not run')
        p.team=None
        p.ask=lambda _:False
        self.assertIn("未获得",p.run('/write do not run')[0])
        self.assertIn("Mac 窗口访问授权",p.run('/mac do not run')[0])
        # The file approval follows the preview and names the one permitted destination.
        (self.cwd/"示例.md").write_text("用于核对")
        asked=[]
        p.ask=lambda command: asked.append(command) or False
        result=p.run('/清单 @示例.md',[dict(path="示例.md",isDirectory=False)])[0]
        self.assertEqual(len(asked),1)
        self.assertIn(".xlsx",asked[0])
        self.assertIn("没有创建",result)
        self.assertIn("示例.md",result)
        self.assertFalse(list(self.cwd.glob("*.xlsx")))

    def test_legacy_team_is_visible_only_to_an_already_selected_chat(self):
        p=self.provider
        def choices():
            pairs=[m["modelId"] for m in p.model_info()["availableModels"]]
            self.assertEqual(pairs,[m["value"] for m in p.config()[0]["options"]])
            return pairs
        self.assertEqual("auto",p.selected)
        self.assertNotIn("studio-team",choices())
        before=acp.read(p.file)
        acp.save(p.file,{**before,"model":"studio-team","team":p.catalog["studio-team"][3]})
        p.session_open({"sessionId":self.session,"cwd":str(self.cwd)},"resume")
        self.assertIn("studio-team",choices())
        self.assertEqual(p.selected,"studio-team")
        self.assertIn("本机小组",p.command("/诊断"))
        p.handle({"id":23,"method":"session/set_model","params":{"sessionId":self.session,"modelId":"auto"}})
        self.assertNotIn("studio-team",choices())
        self.assertIsNone(p.team)
        self.assertNotIn("group",p.build_request("只核对资料","off"))
        p.session_open({"sessionId":self.session,"cwd":str(self.cwd)},"resume")
        self.assertEqual(p.selected,"auto")
        self.assertNotIn("studio-team",choices())

    def test_refresh_live_choices_and_keep_running_team(self):
        p=self.provider
        entry={"title":"项目","mode":"mention","id":str(uuid4()),
               "members":[{"name":n,"role":"校对"} for n in ("主编","记者")]}
        acp.save(p.state/"teams.json",[entry])
        p.refresh()
        event=self.out[-1]["params"]["update"]
        self.assertEqual(event["sessionUpdate"],"config_option_update")
        key="team-"+entry["id"]
        self.assertIn(key,[row["value"] for row in event["configOptions"][0]["options"]])
        def choose(value):
            p.handle({"id":7,"method":"session/set_config_option","params":{
                "sessionId":self.session,"configId":"model","value":value}})
            self.assertEqual(self.out[-1]["result"]["configOptions"][0]["currentValue"],value)
        choose(key)
        acp.save(p.state/"teams.json",[])
        p.refresh()
        self.assertEqual(p.team["title"],"项目")
        choose("auto")
        self.assertNotIn(key,p.catalog)

    def test_identity_without_replay(self):
        p=self.provider
        p.preamble="校对员"
        req=p.build_request("hello","off")
        self.assertEqual(req["studioInstructions"],"校对员")
        self.assertFalse(req["allowCloud"])
        self.assertEqual(req["commandPolicy"],"strict")
        p.history=[{"q":"q","a":str(i)} for i in range(40)]
        p.persist()
        self.assertEqual(p.file.stat().st_mode & 0o777,0o600)
        q=acp.Provider()
        q.console=False
        q.session_open({"cwd":str(self.cwd),"sessionId":self.session},"load")
        self.assertEqual(len(self.out),0)
        self.assertEqual(q.history,[])
        with self.assertRaisesRegex(ValueError,"项目"):
            q.session_open({"cwd":str(self.dir),"sessionId":self.session},"resume")
        self.assertEqual(q.cwd,self.cwd)
        acp.save(self.dir/"orca-profile-index.json",{"activeProfileId":"second"})
        self.assertNotEqual(p.state,acp.root())

    def test_team_edit_applies_on_next_turn_and_resume(self):
        p=self.provider
        team={"title":"周报","id":str(uuid4()),"mode":"smart",
              "members":[{"name":name,"role":"校对"} for name in ("甲","乙")]}
        acp.save(p.state/"teams.json",[team])
        p.handle({"id":12,"method":"session/set_model","params":{"sessionId":self.session,"modelId":"team-"+team["id"]}})
        p.task=object()
        update={**team,"title":"资料组","mode":"debate",
                "members":[team["members"][0],{"name":"丙","role":"核对资料"}]}
        acp.save(p.state/"teams.json",[update])
        p.refresh()
        self.assertEqual(p.team,team)
        p.task=None
        with patch.object(p,'prompt') as execute, patch.object(p,'refresh',wraps=p.refresh) as reload_teams:
            p.handle({"id":13,"method":"session/prompt","params":{"sessionId":self.session,"prompt":[]}})
            p.task.join(2)
            execute.assert_called_once()
            reload_teams.assert_called()
        self.assertEqual(p.team,update)
        self.assertIn("丙",p.command("/诊断"))
        resumed=acp.Provider()
        resumed.session_open({"cwd":str(self.cwd),"sessionId":self.session},"resume")
        self.assertEqual(resumed.team,update)

    def test_actual_orca_journal_is_the_only_history(self):
        p=self.provider
        sid=p.chat_id=str(uuid4())
        con=sqlite3.connect(p.database)
        self.addCleanup(con.close)
        con.executescript("""
        CREATE TABLE agent_session_records(session_id,record_json);
        CREATE TABLE journal_chat_state(session_id,epoch);
        CREATE TABLE journal_removed_turns(session_id,epoch,turn_id);
        CREATE TABLE journal_items(session_id,epoch,root,hidden,subagent_row,kind,context_clear,
          ordinal,sequence,message_role,payload_json,lifecycle_state,item_id,turn_item_id,turn_id);
        """)
        con.execute("insert into agent_session_records values (?,?)",(sid,json.dumps({"provider":"studio-local","location":{"executionHostId":"local"}})))
        con.execute("insert into journal_chat_state values (?,1)",(sid,))
        def row(i,k,role=None,text="",turn=None,state=None,clear=0,epoch=1,root=1):
            body=json.dumps({"body":{"blocks":[{"type":"text","text":text},{"type":"thought","text":"secret"}]}})
            con.execute("insert into journal_items values (?,?,?,0,0,?,?,?,?,?,?,?,?,?,?)",
              (sid,epoch,root,k,clear,i,i,role,body,state,i,turn,turn))
        def pair(i,q,a,state="completed",epoch=1):
            row(i,"message","user",q,turn=i+1,epoch=epoch)
            row(i+1,"turn",turn=i+1,state=state,epoch=epoch)
            row(i+2,"message","assistant",a,i+1,epoch=epoch)
        pair(0,"old","do not include")
        row(3,"boundary",clear=1,root=0)
        pair(4,"first","answer")
        pair(7,"Orca: you were just created. Start your first-run setup.","hello")
        pair(10,"cancelled","bad","cancelled")
        pair(13,"other epoch","bad",epoch=2)
        pair(16,"removed","bad")
        con.execute("insert into journal_removed_turns values (?,1,17)",(sid,))
        pair(19,"current","**甲**\n\n第一条\n\n**乙**\n\n第二条")
        pair(22,"working","bad","in_progress")
        con.commit()
        acp.save(p.state/"sessions"/(sid+".json"),{"notes":"会话说明","tasks":[{"done":False,"title":"检查"}],"limit":2048})
        p.read_context()
        self.assertEqual([r["q"] for r in p.history],["first","current"])
        data=p.build_request("hello","off")
        self.assertEqual(data["chatID"],sid)
        self.assertEqual(data["context"],["会话说明","待办 · 检查"])
        self.assertEqual(data["settings"]["maxTokens"],2048)
        self.assertNotIn("secret",str(data))
        for mode in acp.MODES:
            p.team={"title":"编辑","mode":mode,"members":[{"name":name,"role":"校对"} for name in ("甲","乙")]}
            req=p.build_request("hello","off")
            self.assertEqual([m["speaker"] for m in req["groupHistory"]],["用户","本地助手","用户","甲","乙"])
            self.assertFalse(req["group"]["workspaceTools"])
        self.assertEqual(conversation(p.database,str(uuid4())),[])
        con.execute("update agent_session_records set record_json=?",(json.dumps({"provider":"other"}),))
        con.commit()
        with self.assertRaises(ValueError):p.read_context()

    def test_live_bot_specialty_and_local_model(self):
        p=self.provider
        bot=str(uuid4())
        folder=self.dir/"bots"/"bot"
        folder.mkdir(parents=True)
        acp.save(folder/"bot.json",{"agent":"studio-local","id":bot})
        (folder/"MEMORY.md").write_text("PRIVATE_BOT_CONTENT")
        (folder/"SOUL.md").write_text("# Bot\n\n最新职责\n\nPRIVATE_BOT_CONTENT")
        member={"name":"甲","botId":bot,"folder":"bot","model":"local/test","role":"初始"}
        p.team={"title":"编辑","mode":"smart","members":[member,{"name":"乙","role":"核对"}]}
        req=p.build_request("hello","off")
        self.assertNotIn('PRIVATE_BOT_CONTENT',str(req))
        one=req["group"]["members"][0]
        self.assertEqual(one["role"],"最新职责")
        self.assertEqual(one["settings"]["model"],"local/test")
        member["model"]="external"
        with self.assertRaises(ValueError):p.build_request("hello","off")
        member["model"]=""
        acp.save(folder/"bot.json",{"agent":"studio-local","id":bot,"paused":True})
        with self.assertRaises(ValueError):p.build_request("hello","off")

    def test_mention_and_evidence(self):
        bot=str(uuid4())
        folder=self.dir/"bots"/"planner"
        folder.mkdir(parents=True)
        acp.save(folder/"bot.json",{"agent":"studio-local","id":bot,"name":"策划"})
        (folder/"SOUL.md").write_text("# 策划\n\n工作分解")
        token="[Bot: 策划](bot:"+bot+")"
        people,question=acp.consult(self.dir,"/请教 "+token+" 方案 <orca_context>hidden</orca_context>")
        self.assertEqual([m["role"] for m in people],["工作分解"])
        self.assertEqual(question,"方案")
        self.assertIsNone(acp.consult(self.dir,"/chat /请教 "+token))
        with self.assertRaises(ValueError):acp.consult(self.dir,"/请教 [Bot: 策划](bot:"+bot+"@server) 方案")
        self.assertEqual(len(acp.consultation_directory(self.dir,self.cwd,[],[])["peers"]),1)
        self.assertFalse(acp.consultation_directory(self.dir,folder,[],[])["peers"])
        for filename in ["资料.txt","目录/abc.md"]:
            blocks=[{"type":"text","text":"/出处 @"+filename+" 费用"},
               {"type":"resource_link","name":filename,"uri":"file:///test/"+filename}]
            self.assertEqual(acp.evidence_search(blocks),"费用")

    def test_attachment_boundary(self):
        p=self.provider
        f=self.cwd/"确认.txt"
        f.write_text("测试")
        bad=self.dir/"outside"
        bad.write_text("outside")
        (self.cwd/"link").symlink_to(bad)
        block=lambda f: [{"type":"resource_link","uri":f.as_uri()}]
        p.ask=lambda _:True
        self.assertEqual(p.attachments(block(f)),[{"path":f.name,"isDirectory":False}])
        for target in (bad,self.cwd/"link",self.dir):
            with self.assertRaises(ValueError):p.attachments(block(target))
        p.ask=lambda _:False
        with self.assertRaises(ValueError):p.attachments(block(f))

    def test_invalid_lookup_is_not_a_successful_execution(self):
        p=self.provider
        with patch.object(p,'read_context'):
            p.prompt(38,{'prompt':[{'type':'text','text':'/出处 位置'}]})
        self.assertEqual(self.out[-1]['id'],38)
        self.assertIn('请用 @',self.out[-1]['error']['message'])
        self.assertFalse(p.history)

    def test_stop_while_waiting(self):
        p=self.provider
        p.handle({"id":3,"method":"session/prompt","params":{"sessionId":self.session,
            "prompt":[{"type":"text","text":"/write ignored"}]}})
        task=p.task
        for _ in range(100):
            if p.question:break
            time.sleep(.01)
        self.assertIsNotNone(p.question)
        p.handle({"method":"session/cancel","params":{"sessionId":self.session}})
        task.join(2)
        self.assertFalse(task.is_alive())
        self.assertEqual(self.out[-1]["result"]["stopReason"],"cancelled")
        self.assertFalse(p.history)

    def test_real_stdio_mcp(self):
        p=self.provider
        p.servers=[{"name":"fixture","command":sys.executable,"args":["-I","-u","-c",FAKE],
                    "env":[{"name":"TEST","value":"private-value"}]}]
        self.assertNotIn("private-value",p.mcp_command("/mcp"))
        with self.assertRaises(ValueError):p.mcp_command("/mcp http://example.test")
        p.ask=lambda _:False
        self.assertIn("取消",p.mcp_command("/mcp 1"))
        p.ask=lambda _:True
        self.assertIn("echo",p.mcp_command("/mcp 1"))
        p.ask=lambda what:what.startswith("连接")
        self.assertIn("取消",p.mcp_command('/mcp 1 echo {"text":"not sent"}'))
        p.ask=lambda _:True
        self.assertEqual(p.mcp_command('/服务 1 echo {"text":"ping"}'),"ping")
        self.assertNotIn("private-value",p.file.read_text())


    def test_git_candidates_guarded_adoption(self):
        import subprocess
        def git(*args):
            return subprocess.check_output(["/usr/bin/git","-c","core.hooksPath=/dev/null",*args],cwd=self.cwd,stderr=subprocess.PIPE)
        git("init","-q")
        git("config","user.name","Fixture")
        git("config","user.email","fixture@localhost")
        (self.cwd/"sample.txt").write_text("old\n")
        git("add","sample.txt")
        git("commit","-qm","initial")
        p=self.provider
        p.ask=lambda _:False
        self.assertIn("未创建",p.run("/竞技场 测试")[0])
        self.assertEqual(git("worktree","list").count(b"\n"),1)
        jobs=[]
        def candidate(data,access,**kwargs):
            self.assertTrue(kwargs["arena"])
            self.assertEqual(access,"off")
            if data["op"]=="arenaJudge":
                items=json.loads(data["prompt"])["contenders"]
                self.assertEqual(len(items),2)
                return json.dumps({"recommendedChatID":items[1]["chatID"],"reason":"更直接",
                    "scores":[dict(chatID=v["chatID"],score=80+i) for i,v in enumerate(items)]}),[],{}
            path=Path(data["workspace"])
            self.assertNotEqual(path,self.cwd)
            self.assertEqual(data["studioScope"],"arena")
            self.assertNotIn("history",data)
            jobs.append(path)
            (path/"sample.txt").write_text("candidate "+str(len(jobs))+"\n")
            return "done",[],{}
        p.ask=lambda _:True
        p.dispatch=candidate
        self.assertIn("独立评审建议方案 2",p.run("/竞技场 测试")[0])
        self.assertEqual((self.cwd/"sample.txt").read_text(),"old\n")
        with self.assertRaisesRegex(ValueError,"先发送"):
            p.run("/采纳 2")
        self.assertIn("+candidate 2",p.run("/方案 2")[0])
        p.ask=lambda _:False
        self.assertIn("未采纳",p.run("/采纳 2")[0])
        (jobs[0]/"sample.txt").write_text("external change")
        with self.assertRaisesRegex(ValueError,"已被改动"):
            p.run("/方案 1")
        p.ask=lambda _:True
        self.assertIn("已在本地合入",p.run("/采纳 2")[0])
        self.assertEqual((self.cwd/"sample.txt").read_text(),"candidate 2\n")
        self.assertEqual((jobs[0]/"sample.txt").read_text(),"external change")
        self.assertEqual(git("status","--porcelain"),b"")

    def test_repeat_uses_one_read_only_step_and_keeps_original_number(self):
        p=self.provider
        with self.assertRaisesRegex(ValueError,"最近"):
            p.run("/重跑 1")
        p.prefs={"steps":["抽取材料","复核"]}
        p.history=[dict(q="/工作流 生成 Excel",a="已完成")]
        p.dispatch=lambda data,access,**opts:(data,access,opts)
        req,access,options=p.run("/重跑 2 改成周五")
        self.assertEqual(access,"off")
        self.assertEqual(req["op"],"run")
        self.assertEqual([s["id"] for s in req["sopSteps"]],["step2"])
        self.assertTrue(req["sopSteps"][0]["readOnly"])
        self.assertIn("改成周五",req["prompt"])
        with self.assertRaisesRegex(ValueError,"编号"):
            p.run("/重跑 3")

if __name__=="__main__":unittest.main()
