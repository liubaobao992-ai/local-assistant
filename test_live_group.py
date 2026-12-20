import json
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock

from agent import SCHEMAS, AgentError
from group_chat import discuss
from test_smart_group import TEAM


def action(name, **kwargs):
    return {"tool_calls":[{"function":{"name":name,"arguments":kwargs}}]}


class LiveGroupTests(unittest.TestCase):
    def run_round(self, prompt, *, plan=("工程师","评审员"), history=(), reply=None, mode="smart", **fields):
        from live_group import GroupControl
        self.events, self.calls, self.schemas, self.links, self.live = [], [], [], [], []
        self.control = GroupControl(lambda kind, **data: self.live.append((kind,data)))
        self.tools = Mock(workspace=Path("/tmp"))
        self.tools.call.return_value={"ok":True,"path":"notes"}
        model = Mock()
        def speak(kind, member, phase, text):
            self.member=member["name"]
            if kind=="reply": self.events.append((self.member,phase))
        def respond(messages, schemas=None):
            if "协作调度" in messages[0]["content"]:
                return {"content":json.dumps({"steps":[dict(name=n,task="分工"+n) for n in plan]})}
            if messages[-1]["role"]=="tool":return {"content":"已交接"}
            env = json.loads(messages[-1]["content"])
            self.calls.append(env)
            self.schemas.append([s["function"]["name"] for s in (SCHEMAS if schemas is None else schemas)])
            if reply:
                result=reply(self.member,len(self.calls))
                if result:return result
            return {"content":"已回答"}
        model.chat.side_effect=respond
        group=dict(members=TEAM[:3],mode=mode,workspaceTools=True,executor="b")
        group.update(fields)
        discuss(model,self.tools,group,prompt,list(history),speak,Mock(),
                on_handoff=lambda a,b,t:self.links.append((a["name"],b["name"],t)),control=self.control)
        return [m for m,p in self.events]

    def test_named_reviewer_and_quote_never_gain_workspace_mutation(self):
        for mode in ("smart","discussion","independent","mention"):
            for prompt,fields in [("@评审员 核实",{}), ("检查",{"replyTo":{"member":"r","text":"之前的发言"}})]:
                self.assertEqual(self.run_round(prompt,mode=mode,**fields),["评审员"])
                self.assertIn("read_file",self.schemas[0])
                self.assertFalse({"write_file","edit_file","mac_app","run_command"}.intersection(self.schemas[0]))

    def test_review_can_return_work_for_two_repairs_and_one_final_summary(self):
        def review(name,n):
            if name=="评审员" and "request_revision" in self.schemas[-1]:
                return action("request_revision",task=f"请修正遗漏 {n}")
        self.assertEqual(self.run_round("开发并验收",reply=review),
                         ["工程师","评审员"]*3+["主持人"])
        self.assertEqual(sum(p=="summary" for _,p in self.events),1)
        self.assertNotIn("request_revision",self.schemas[-2])
        confirmed = self.calls[-1]["参考记录"]["已确认的群内交接"]
        self.assertEqual([x["类型"] for x in confirmed],
                         ["计划交接", "request_revision", "交还复核", "request_revision", "交还复核"])
        self.assertEqual([d["phase"] for k,d in self.live if k=="handoff"],
                         ["planned", "revision", "recheck", "revision", "recheck"])
        self.assertEqual(sum("write_file" in s for s in self.schemas),3)
        self.assertIn("请修正遗漏",self.calls[2]["参考记录"]["交给你的事项"]["事项"])

    def test_steer_invalidates_stale_tool_proposal_before_execution(self):
        def update(name,n):
            if n==1:
                self.control.receive({"action":"steer","id":"one","text":"@评审员 先不要写文件，只给意见"})
                return action("write_file",path="notes",content="old")
        self.assertEqual(self.run_round("@工程师 写文件",reply=update),["评审员"])
        self.tools.call.assert_not_called()
        self.assertIn("只给意见",self.calls[-1]["当前用户消息"])
        self.assertIn("accepted",[kind for kind,data in self.live])

    def test_explicit_joint_mentions_collaborate_without_inviting_others(self):
        self.assertEqual(self.run_round("@工程师 @评审员 一起讨论并给结论"),["工程师","评审员","主持人"])
        self.assertEqual(len(self.links),1)
        self.assertEqual(self.run_round("@评审员 @工程师 只分别表态"),["评审员","工程师"])

    def test_continue_routes_past_summary_to_owner(self):
        history=[dict(speaker="工程师", text="待完善"),dict(speaker="评审员",text="待修正"),dict(speaker="主持人",text="还差一步",summary=True,owner="b")]
        self.assertEqual(self.run_round("继续",history=history),["工程师"])

    def test_summary_interruption_cannot_write_or_dispatch(self):
        def update(name,n):
            if n==2:self.control.receive({"action":"summary","id":"stop","text":"给我结论"})
        self.assertEqual(self.run_round("开发并复核",reply=update),["工程师","主持人"])
        self.assertEqual(self.schemas[-1],[])
        self.assertEqual(self.events[-1][1],"summary")

    def test_pause_blocks_checkpoint_until_resumed(self):
        from live_group import GroupControl
        ack,done=threading.Event(),threading.Event()
        control=GroupControl(lambda kind,**kw:ack.set() if kind=="paused" else None)
        control.receive({"action":"pause"})
        t=threading.Thread(target=lambda:(control.checkpoint(),done.set()),daemon=True)
        t.start()
        self.assertTrue(ack.wait(1));self.assertFalse(done.is_set())
        control.receive({"action":"resume"})
        t.join(1);self.assertTrue(done.is_set())

    def test_local_stream_separates_hidden_thought_and_joins_arguments(self):
        from live_group import read_chat_stream
        def row(delta,finish=None):
            return ('data: '+json.dumps({"choices":[{"delta":delta,"finish_reason":finish}]})+'\n').encode()
        rows=[row({"reasoning_content":"隐私"}),row({"content":"好"}),row({"content":"的"},"stop"),
              b'data: {"choices":[],"usage":{"completion_tokens":2}}\n',b'data: [DONE]\n']
        parts=[]
        r=read_chat_stream(rows,parts.append)
        self.assertEqual("".join(parts),"好的")
        self.assertEqual(r["usage"]["completion_tokens"],2)
        rows=[row({"tool_calls":[{"index":0,"id":"call1","function":{"name":"read_file","arguments":'{"path":'}}]}),
              row({"tool_calls":[{"index":0,"function":{"arguments":'"a"}'}}]},"tool_calls"),b'data: [DONE]\n']
        r=read_chat_stream(rows,parts.append)
        self.assertEqual(r["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"],'{"path":"a"}')
        with self.assertRaises(AgentError):read_chat_stream(rows[:1],parts.append)
        rows=[row({"tool_calls":[{"id":"c1","function":{"name":"read_file","arguments":'{"path":"a"}'}}]}),
              row({"tool_calls":[{"id":"c2","function":{"name":"read_file","arguments":'{"path":"b"}'}}]},"tool_calls"),b'data: [DONE]\n']
        calls=read_chat_stream(rows,parts.append)["choices"][0]["message"]["tool_calls"]
        self.assertEqual([c["function"]["arguments"] for c in calls],['{"path":"a"}','{"path":"b"}'])

    def test_redirect_keeps_receipt_and_does_not_replay_effect(self):
        def update(name,n):
            if n==1:
                def completed(*args):
                    self.control.receive(dict(id="change",action="steer",text="@工程师 核实刚才的操作"))
                    return {"ok":True,"bytes_written":4}
                self.tools.call.side_effect=completed
            return action("write_file",path="notes",content="test")
        self.assertEqual(self.run_round("@工程师 写文件",reply=update),["工程师"])
        self.tools.call.assert_called_once()
        self.assertTrue(self.calls[-1]["参考记录"]["本轮工具回执"][0]["成功"])

    def test_batched_steering_cannot_relax_readonly(self):
        def update(name,n):
            if n==1:
                for key,body in [("a","先不要写代码"),("b","@工程师 继续分析")]:
                    self.control.receive(dict(id=key,action="steer",text=body))
        self.run_round("@工程师 写文件",reply=update)
        self.assertNotIn("write_file",self.schemas[-1])
        self.assertEqual([d["id"] for k,d in self.live if k=="accepted"],["a","b"])

    def test_no_repeat_for_identical_defect(self):
        def review(name,n):
            if name=="评审员" and "request_revision" in self.schemas[-1]:
                return action("request_revision",task="同一个缺陷")
        self.assertEqual(self.run_round("开发并验收",reply=review),
                         ["工程师","评审员","工程师","评审员","主持人"])

    def test_response_stream_does_not_publish_calls_or_reasoning(self):
        from live_group import read_response_stream
        def row(name,**kwargs):
            return ('data: '+json.dumps(dict(type="response."+name,**kwargs))+'\n').encode()
        rows=[row("reasoning_summary_text.delta",delta="不应显示"),row("function_call_arguments.delta",delta="{}"),
              row("output_text.delta",delta="答案"),row("completed",response={"status":"completed","output":[]})]
        parts,ticks=[],Mock()
        self.assertEqual(read_response_stream(rows,parts.append,ticks)["status"],"completed")
        self.assertEqual(parts,["答案"])
        self.assertEqual(ticks.call_count,4)
        with self.assertRaises(AgentError):read_response_stream(rows[:-1],parts.append)

    def test_coordination_with_named_actor_does_not_override_another_policy(self):
        restricted=[TEAM[0],dict(TEAM[1],settings={"tools":"readOnly"}),TEAM[2]]
        self.run_round("@工程师 @评审员 一起讨论并给出结论",members=restricted)
        self.assertFalse(any("write_file" in offered for offered in self.schemas))

    def test_independent_answers_do_not_see_other_members_even_when_named(self):
        self.run_round("@工程师 @评审员 各自说说",mode="independent")
        self.assertFalse(self.calls[1]["参考记录"]["本轮已发表的消息"])

    def test_discussion_only_can_return_work_but_cannot_open_workspace(self):
        def review(name,n):
            if name=="评审员" and n==2:
                return action("request_revision",task="需补充编号")
        self.run_round("@工程师 @评审员 一起讨论并给结论，只讨论文案",reply=review)
        self.assertIn("request_revision", self.schemas[1])
        self.assertEqual(self.events[2][1],"repair")
        self.assertEqual(self.events[3][1],"review")
        for offered in self.schemas:
            self.assertFalse({"list_files","read_file","search_text","run_command","write_file"}.intersection(offered))

    def test_codex_stream_suppresses_commentary_and_structured_proposals(self):
        from model_providers import CodexServer
        for schema,expected in [(None,["正文"]),({"type":"object"},[])]:
            server=CodexServer()
            server.on_delta=Mock()
            server.tmp=Mock()
            server.tmp.name="/tmp/isolated"
            server.rpc=Mock(side_effect=[{"model":"gpt-x","modelProvider":"openai","thread":{"id":"t"}},{"turn":{"id":"r"}}])
            def event(method,**kw):return dict(method=method,params=dict(threadId="t",turnId="r",**kw))
            server._next=Mock(side_effect=[
                event("item/started",item={"type":"agentMessage","id":"1","phase":"commentary"}),
                event("item/agentMessage/delta",itemId="1",delta="旁白"),
                event("item/started",item={"type":"agentMessage","id":"2","phase":"final_answer"}),
                event("item/agentMessage/delta",itemId="2",delta="正文"),
                event("item/completed",item={"type":"agentMessage","text":"正文"}),
                event("turn/completed",turn={"id":"r","status":"completed"})])
            server.complete("gpt-x","sys","synthetic",schema)
            self.assertEqual([c.args[0] for c in server.on_delta.call_args_list],expected)

    def test_edit_invalidates_prior_run_command_for_reviewer(self):
        from agent import Session
        completed = {}
        tools = Mock(workspace=Path("/tmp"))
        tools.call.side_effect = [
            {"ok": True, "exit_code": 0, "output": "pass-1"},
            {"ok": True, "path": "a.py", "bytes_written": 5},
            {"ok": True, "exit_code": 1, "output": "fail-2"},
        ]
        m1 = Mock()
        m1.chat.side_effect = [
            action("run_command", argv=["pytest"]),
            action("edit_file", path="a.py", old="1", new="2"),
            {"content": "done"},
        ]
        m2 = Mock()
        m2.chat.side_effect = [action("run_command", argv=["pytest"]), {"content": "failed"}]
        Session(m1, tools, completed_actions=completed).ask("test and edit")
        self.assertEqual(Session(m2, tools, completed_actions=completed).ask("retest"), "failed")
        self.assertEqual(tools.call.call_count, 3)

    def test_group_control_flushes_trailing_delta(self):
        from live_group import GroupControl
        emitted = []
        control = GroupControl(lambda kind, **data: emitted.append((kind, data.get("text"))))
        control.delta("hello")
        control.delta(" world")
        control.flush()
        self.assertEqual("".join(t for k, t in emitted if k == "delta"), "hello world")
