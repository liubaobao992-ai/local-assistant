"""Exercise the private bridge with synthetic members and in-memory dependencies."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch,Mock
from desktop import bridge
from extension_tools import tool_alias
from private_turn import mask, resolve, next_scope, write_followup


class ProtectedTasks(unittest.TestCase):
    def setUp(self):
        self.t=tempfile.TemporaryDirectory()
        self.addCleanup(self.t.cleanup)
        self.root=Path(self.t.name).resolve()
        self.policy={"server":"private","executorID":"registered","executor":"Reader","writerID":"author",
                     "reasoningModel":"gpt-6-luna","skill":"example","groupAddresses":["Reader"],"direct":["Reader"]}
        self.alias=tool_alias("private","people_today")
        self.spec={"actions":{"today":{"tool":"people_today","defaults":{"view":"names"},"drafts":True,"requires":["生日"]}},
                   "resume":["我已经开启了","做完了吗"],"bundles":{"both":["greeting","needs"]},
                   "writers":{"greeting":{"member":"writer","title":"祝福","instructions":"safe greetings"},
                              "needs":{"member":"executor","title":"需求","instructions":"safe conversation"}}}
        self.query="查生日，写祝福并拟需求沟通稿"
        path=self.root/"private-mcp-routes.json"
        path.write_text(json.dumps({str(self.root):self.policy}))
        path.chmod(0o600)
        env=patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(self.root),LOCAL_AGENT_MEMORY_WORKSPACE=str(self.root))
        env.start()
        self.addCleanup(env.stop)
        self.group={"workspaceTools":True,"mode":"smart","members":[
            {"id":"registered","name":"Reader","role":"read","settings":{"tools":"inherit"}},
            {"id":"author","name":"Writer","role":"write","settings":{"tools":"readOnly"}}]}
        self.app=Mock()
        self.app.skills={"example":{}}
        self.app.definitions={"load_skill":{},self.alias:{}}
        self.app.private_reads={self.alias}
        self.app.servers={self.alias:({"id":"private"},"people_today")}
        self.decision=dict(action="today",subject="none",drafts="both",number="none",select="none")
        self.events=[]
    def run_request(self,prompt,allow=True,**context):
        self.events=[]
        def stub(_,deny,approve,**kwargs):
            def call(tool,args):
                if tool=="load_skill":return {"ok":True,"content":"test"}
                if tool==tool_alias("private","pingan_reminders_preview"):
                    self.assertEqual(args,{})
                    if not approve("approved","pingan_reminders_preview",args):
                        return {"ok":False,"error":"declined"}
                    return {"ok":True,"output":"preview-receipt-marker","structured":{"context":{"fields":{"提醒总条数":getattr(self,"total",3)}}}}
                if tool==tool_alias("private","archive") and "portfolio" in self.spec["actions"]:
                    self.assertEqual(args,dict(name="周小禾",page=1,filter="all",order="latest"))
                    if not approve("approved","archive",args):
                        return {"ok":False,"error":"declined"}
                    return {"ok":True,"output":"private-list-marker","structured":{"context":{
                        "name":args["name"],"binding":"private-binding-marker","page":1,"size":3}}}
                if tool!=self.alias or args not in ({"view":"names"},{"view":"count"}):raise ValueError("unexpected tool")
                if not approve("approved","people_today",args):
                    return {"ok":False,"error":"denied"}
                self.observed_args=args
                return getattr(self,"receipt",{"ok":True,"output":"zero verified","structured":{"contacts":[],"context":{"fields":{"total":0}}}})
            self.app.call.side_effect=call
            return self.app
        def capture(event,**kw):self.events.append((event,kw))
        def decisions():
            yield json.dumps(dict(op="decision",id=self.events[-1][1]["id"],allow=allow))
        def choose(prompt,spec,prior,*args,**kw):
            names,numbers=mask(prompt,spec)[1:] if "portfolio" in spec["actions"] else ({},{})
            return resolve(prompt,spec,prior,self.decision,names,numbers),{}
        with patch.object(bridge,"ExtensionTools",side_effect=stub),patch.object(bridge,"emit",side_effect=capture), \
             patch("private_turn.load_plan",return_value=self.spec),patch("private_turn.choose",side_effect=choose), \
             patch("private_turn.CodexServer") as server:
            session=server.return_value.__enter__.return_value
            session.models.return_value=["gpt-6-luna"]
            self.completions=session.complete
            drafts=iter(context.pop("mock_drafts",["先说这一件事。","从另一个角度核对。","按分工整理下一步。","单独拟一段话。","最后再核实。"]))
            session.complete.side_effect=lambda *_a,**_k:(json.dumps({"draft":next(drafts)}),{})
            bridge.run_request({"op":"run","memoryOnly":True,"workspace":str(self.root),"prompt":prompt,
                "group":self.group,"volatileRequests":["做完了吗",self.query],**context},decisions())
        return [v for k,v in self.events if k=="reply"]
    def test_first_approval_completes_all_requested_roles(self):
        posts=self.run_request(self.query)
        self.assertEqual([v["member"] for v in posts],["registered","author","registered"])
        self.assertIn("zero verified",posts[0]["text"])
        self.assertIn("通用",posts[1]["text"])
        self.assertIn("通用",posts[2]["text"])
        self.assertEqual([v["name"]for k,v in self.events if k=="approval"],["mcp"])
        self.assertEqual(self.events[-1][0],"done")
    def test_enable_continues_approved_scope_and_multiple_mentions(self):
        posts=self.run_request("@Reader @Writer 我已经开启了")
        self.assertEqual(len(posts),3)
        self.assertIn("zero verified",posts[0]["text"])
    def test_count_only_cannot_be_upgraded_to_names_or_drafts(self):
        self.spec["actions"]["today"]["countOnly"]=["不显示姓名"]
        step=resolve("只看生日人数，不显示姓名",self.spec,{},self.decision,{}, {})
        self.assertEqual(step["args"],{"view":"count"})
        self.assertFalse(step.get("drafts"))

    def test_do_not_repeat_a_declined_request_as_a_write(self):
        from private_turn import resume_request
        self.spec["neverResume"]=["正式启动"]
        result=resume_request("我已经开启了",["正式启动"],self.spec,{},self.group["members"])
        self.assertEqual(result,"我已经开启了")

    def test_denied_query_never_starts_writer(self):
        replies=self.run_request(self.query,False)
        self.assertEqual(len(replies),1)
        self.assertEqual(replies[0]["text"],"denied")
    def test_no_access_by_same_display_name(self):
        self.group['members'][0]['id']="copy"
        with self.assertRaises(ValueError):self.run_request(self.query)
        self.assertFalse(any(k=="approval" for k,_ in self.events))
    def test_no_accidental_whole_directory_reads(self):
        result=resolve("只查一张保单",self.spec,{},self.decision,{}, {})
        self.assertNotIn("method",result)

    def with_coordinator(self):
        self.group["members"].append(dict(id="third",name="待办管家",role="整理待办与分工",settings={"tools":"readOnly"}))
        self.spec.update(words="查 生日 祝福 养老 通用 任务 写 规划 你来 他们 完成",batchWords="本批",fields=["total"])

    def goal_setup(self):
        self.with_coordinator()
        self.group.update(mode="roundtable",goalDispatch=True)
        self.spec["actions"]["birthdays"]=dict(self.spec["actions"]["today"],countOnly=["不显示姓名","只要人数"],
            exclude=["明天","本周"],limited="只支持今天")
        self.spec["actions"]["birthday_count"]=dict(tool="people_today",defaults={"view":"count"},requires=["生日"])
        self.spec["bundles"].update(greeting=["greeting"],needs=["needs"])
        self.spec["writers"]["greeting"]["requires"]=["祝福"]
        self.spec["writers"]["needs"]["requires"]=["需求沟通","养老"]
        self.spec["fields"]=["今日生日待办"]
        self.receipt={"ok":True,"output":"合成名单","structured":{"contacts":["周小禾"],
                      "context":{"fields":{"今日生日待办":1}}}}

    def test_private_one_sentence_runs_read_drafts_and_delivery(self):
        self.goal_setup()
        replies=self.run_request("把今天过生日的客户关怀准备好，写好祝福和养老需求沟通稿，不发微信。")
        self.assertEqual([p["member"] for p in replies],["registered","author","registered","third"])
        self.assertEqual([p.get("stepID") for p in replies],["team-T1-1","team-T2-1","team-T3-1",None])
        self.assertEqual([p["phase"] for p in replies],["reply","reply","reply","summary"])
        self.assertEqual(sum(k=="approval" for k,v in self.events),1)
        boards=[v["tasks"] for k,v in self.events if k=="team_board"]
        self.assertEqual([t["depends_on"] for t in boards[-1]],[[],["T1"],["T1"]])
        self.assertTrue(all(t["status"]=="done" for t in boards[-1]))
        self.assertNotIn("周小禾",str(boards)+str(self.completions.call_args_list))
        self.assertIn("周小禾",replies[-1]["text"])
        self.assertEqual(self.completions.call_count,2)

    def test_outcome_does_not_invent_other_sales_or_followups(self):
        self.goal_setup()
        posts=self.run_request("帮我把今天的客户生日关怀做好")
        self.assertEqual([p["member"] for p in posts],["registered","author","third"])
        self.assertEqual(self.completions.call_count,1)
        self.assertNotIn("养老",posts[-1]["text"])
        self.assertNotIn("继续",posts[-1]["text"])
        posts=self.run_request("只要人数，今天有几位生日客户？")
        self.assertEqual(self.observed_args,{"view":"count"})
        self.assertEqual(len(posts),1)
        self.assertFalse(self.completions.called)

    def preview_goal_setup(self):
        self.goal_setup()
        self.group["mode"]="discussion"
        self.group["members"].insert(1,dict(id="check",name="客户维护",role="复核"))
        self.spec["fields"].append("提醒总条数")
        self.spec["actions"]["preview"]={"tool":"pingan_reminders_preview"}
        method="pingan_reminders_preview"
        alias=tool_alias("private",method)
        self.app.definitions[alias]={}
        self.app.servers[alias]=({"id":"private","name":"approved","fingerprint":"test"},method)
        self.app.private_reads.add(alias)

    def test_service_in_discussion_room_splits_requested_delivery(self):
        self.preview_goal_setup()
        q="把今天的服务提醒整理成跟进清单，附一段微信话术，不发送。"
        replies=self.run_request(q,mock_drafts=["核对服务对象和截止日。","近期方便聊一下吗？"])
        self.assertEqual([r["member"]for r in replies],["registered","check","author","third"])
        self.assertIn("核对服务对象",replies[-1]["text"])
        self.assertIn("方便聊一下",replies[-1]["text"])
        self.assertIn("3 条",replies[-1]["text"])
        self.assertNotIn("preview-receipt-marker",str(self.completions.call_args_list))
        self.assertEqual(len([v for k,v in self.events if k=="approval"]),1)
        self.assertNotIn("readScope",next(v for k,v in self.events if k=="approval"))
        self.assertFalse(any(t["needs_write"] for k,b in self.events if k=="team_board" for t in b["tasks"]))

    def test_no_send_wording_keeps_drafts_and_verified_counts_local(self):
        self.preview_goal_setup()
        for suffix in ("不要发出去","先别发送","别给客户发消息","暂时不要发微信","不用发送"):
            with self.subTest(suffix=suffix):
                replies=self.run_request("把今天服务提醒按优先级整理一下，给我一份跟进清单和微信话术，"+suffix,
                                         mock_drafts=["核对截止日。","最近方便聊一下吗？"])
                self.assertEqual([p["member"] for p in replies],["registered","check","author","third"])
                self.assertIn("3 条", replies[-1]["text"])
                self.assertIn("最近方便", replies[-1]["text"])
                self.assertEqual(sum(k=="approval" for k,v in self.events), 1)
        self.total=0
        replies=self.run_request("帮我把今天的平安服务提醒做一下，写好微信话术，不要发微信。")
        self.assertFalse(self.completions.called)
        self.assertIn("没有",replies[-1]["text"])

    def test_role_as_actor_is_not_a_recipient_filter(self):
        self.goal_setup()
        replies=self.run_request("查今天生日，Writer拟祝福，Reader拟养老需求沟通稿，先别发送。")
        self.assertEqual([p["member"] for p in replies],["registered","author","registered","third"])
        replies=self.run_request("给Writer准备今天客户生日关怀，先别发送。")
        self.assertFalse(any(k=="approval" for k,v in self.events))

    def test_read_permission_is_bound_to_the_exact_operation(self):
        from private_goal import direct_read_pin, explicitly_scoped
        self.goal_setup()
        config=dict(self.policy,plannerDigest="verified")
        row=dict(id="private",fingerprint="a")
        key=direct_read_pin(config,row)
        self.assertEqual(len(key),64)
        self.assertNotEqual(key,direct_read_pin(config,dict(row,fingerprint="b")))
        self.assertNotEqual(key,direct_read_pin(dict(config,executorID="different"),row))
        self.assertIsNone(direct_read_pin(config,dict(row,id="other")))
        self.spec["actions"]["birthdays"]["tool"]="pingan_birthday_care"
        self.spec["actions"]["birthday_count"]["tool"]="pingan_birthday_care"
        q="帮我把今天的客户生日关怀做好"
        names={"action":"birthdays","method":"pingan_birthday_care","args":{"view":"names"}}
        self.assertTrue(explicitly_scoped(q,self.spec,names,{}))
        for text in ["只看今天生日人数", "给周小禾做今天的生日关怀", "转发"+q, "重试", "查明天的生日", "别查，"+q]:
            self.assertFalse(explicitly_scoped(text,self.spec,names,{}),text)
        self.assertFalse(explicitly_scoped(q,self.spec,dict(names,method="pingan_reminders_start"),{}))
        self.assertFalse(explicitly_scoped(q,self.spec,dict(names,args={"view":"names","extra":"injected"}),{}))
        self.spec["actions"]["profile"]=dict(tool="pingan_customer_profile",subject="name")
        personal=dict(method="pingan_customer_profile",action="profile",args=dict(name="周小禾"))
        self.assertTrue(explicitly_scoped("查周小禾的信息",self.spec,personal,{}))
        self.assertFalse(explicitly_scoped("查另一位客户的信息",self.spec,personal,{}))
        self.assertFalse(explicitly_scoped("查他的信息",self.spec,personal,dict(name="周小禾"),False))
        self.assertFalse(explicitly_scoped("别查周小禾的信息",self.spec,personal,{}))

    def test_no_expansion_for_ambiguous_dates_or_person(self):
        self.goal_setup()
        for prompt in ["只讨论今天的生日关怀怎么做，不要查","明天的生日关怀帮我准备好",
                       "给周小禾准备今天的生日关怀和祝福","今天生日只写一段通用祝福，不读客户资料"]:
            with self.subTest(prompt=prompt):
                self.run_request(prompt)
                self.assertFalse(any(k=="approval" for k,v in self.events))

    def test_deny_empty_or_partial_does_not_create_phantom_result(self):
        self.goal_setup()
        q="今天客户生日关怀帮我准备好，拟祝福和养老沟通稿"
        posts=self.run_request(q,allow=False)
        self.assertFalse(self.completions.called)
        self.assertEqual(sum(k=="approval" for k,v in self.events),1)
        self.assertFalse(any(t["status"]=="done" for k,b in self.events if k=="team_board" for t in b["tasks"]))
        posts=self.run_request(q,mock_drafts=["草稿甲。",""])
        self.assertIn("草稿甲",posts[-1]["text"])
        self.assertIn("未生成",posts[-1]["text"])
        self.assertEqual(sorted(t["status"] for t in [b for k,b in self.events if k=="team_board"][-1]["tasks"]),
                         ["blocked","done","done"])
        self.receipt={"ok":True,"output":"本轮没有待办","structured":{"contacts":[],"context":{"fields":{"今日生日待办":0}}}}
        posts=self.run_request("帮我做好今天的生日关怀")
        self.assertFalse(self.completions.called)
        self.assertIn("没有待办",posts[-1]["text"])
        self.assertFalse(any("周小禾" in p["text"] for p in posts))
    def test_named_coordinator_leads_team_instead_of_being_rejected(self):
        self.with_coordinator()
        receipt=self.run_request(self.query)[0]
        posts=self.run_request("@待办管家 你来规划他们完成任务", volatileScope=receipt["detail"],
                               volatileRequests=["再次尝试",self.query])
        self.assertEqual(posts[0]["member"],"third")
        self.assertEqual({p["member"] for p in posts},{"third","registered","author"})
        self.assertFalse(any(k=="approval" for k,v in self.events))
        self.assertGreaterEqual(sum(k=="handoff" for k,v in self.events),2)
        self.assertEqual(self.events[-1][0],"done")

    def setup_archive(self):
        self.with_coordinator()
        self.group["mode"]="roundtable"
        self.spec.update(filters=["all"],orders=["latest"])
        self.spec["words"] += " 产品 保单"
        self.spec["actions"]["portfolio"]=dict(tool="archive",subject="name",list=True)
        alias=tool_alias("private","archive")
        self.app.definitions[alias]={}
        self.app.private_reads.add(alias)
        self.app.servers[alias]=({"id":"private"},"archive")
        self.decision.update(action="clarify",answer="需要确认")
        first=self.run_request("周小禾")
        self.assertFalse(any(k=="approval" for k,_ in self.events))
        return first[0]["detail"]

    def test_person_then_product_then_team_discussion_uses_one_approved_read(self):
        pending=self.setup_archive()
        posts=self.run_request("产品",volatileScope=pending,volatileScopeCurrent=True)
        self.assertEqual([p["member"] for p in posts],["registered","author","third"])
        self.assertEqual([v["member"]for k,v in self.events if k=="approval"],["registered"])
        self.assertEqual(posts[0]["text"],"private-list-marker")
        self.assertNotIn("pendingSubject",posts[0]["detail"])
        self.assertNotIn("private-list-marker",posts[0]["detail"])
        for question in ("你们自行讨论","你们继续","大家接着聊","讨论一下"):
            replies=self.run_request(question,volatileScope=posts[0]["detail"])
            self.assertFalse(any(k=="approval" for k,_ in self.events))
            self.assertEqual([p["member"] for p in replies],["registered","author","third"])
            self.assertEqual(self.completions.call_count,3)
            for call in self.completions.call_args_list:
                self.assertIn("历史保单",call.args[2])
                for token in ("周小禾","private-list-marker","private-binding-marker"):
                    self.assertNotIn(token,str(call))
            self.assert_queue_matches_posts()

    def test_pending_answer_expires_does_not_read_after_denial_or_replay(self):
        pending=self.setup_archive()
        for values in (dict(),dict(volatileScopeCurrent=False),
                       dict(volatileScopeCurrent=True,approvedPost=True)):
            self.run_request("产品",volatileScope=pending,**values)
            self.assertFalse(any(k=="approval" for k,_ in self.events))
        for question in ("只讨论产品","不要查保单","你们继续","再次尝试"):
            self.run_request(question,volatileScope=pending,volatileScopeCurrent=True,volatileRequests=["产品"])
            self.assertFalse(any(k=="approval" for k,_ in self.events))
        denied=self.run_request("产品",False,volatileScope=pending,volatileScopeCurrent=True)
        self.assertEqual([p["text"] for p in denied],["declined"])
        self.assertEqual(denied[0]["detail"],"")
        self.assertEqual(self.completions.call_count,0)
        direct=self.run_request("产品",group=None,contact=self.group["members"][0],
                                volatileScope=pending,volatileScopeCurrent=True)
        self.assertEqual(direct,[])
        self.assertEqual([d["text"] for k,d in self.events if k=="answer"],["private-list-marker"])

    def test_plan_and_ui_queue_share_actual_owners_even_on_incorrect_model_assignment(self):
        self.with_coordinator()
        receipt=self.run_request(self.query)[0]
        self.assert_queue_matches_posts()
        posts=self.run_request("@待办管家 你来规划他们完成任务",volatileScope=receipt["detail"],
                               mock_drafts=["Writer负责两份文案，Reader只复核。","第一份。","第二份。"])
        self.assertEqual(posts[0]["member"],"third")
        self.assertNotIn("负责两份文案",posts[0]["text"])
        for actor,name,title in [("author","Writer","祝福"),("registered","Reader","需求")]:
            self.assertIn(name+"负责"+title,posts[0]["text"])
            self.assertTrue(any(p["member"]==actor and title in p["text"]for p in posts))
        self.assert_queue_matches_posts()
    def assert_queue_matches_posts(self):
        all_replies=[evt["member"] for kind,evt in self.events if kind=="reply"]
        schedules=[v for k,v in self.events if k=="schedule"]
        self.assertEqual([s["models"]for s in schedules],[all_replies[i:]for i in range(len(all_replies))])
        self.assertTrue(all(s["target"]==all_replies[0] for s in schedules))
    def test_retry_repeats_only_the_last_read_scope_and_handoffs(self):
        self.with_coordinator()
        previous=self.run_request(self.query)
        posts=self.run_request("再次尝试",volatileScope=previous[0]["detail"],volatileRequests=[self.query])
        self.assertEqual([p["member"]for p in posts],[p["member"]for p in previous])
        self.assertIn("zero verified",posts[0]["text"])
        self.assertEqual([v["member"]for k,v in self.events if k=="approval"],["registered"])
        self.assertEqual(self.events[-1][0],"done")
    def test_undirected_and_named_discussion_do_not_touch_mcp(self):
        self.with_coordinator()
        for prompt,expected in [("大家都在吗？",["registered","author","third"]),
                                ("@待办管家 你能做什么",["third"]),
                                ("@Writer 请写一句生日祝福",["author"]),
                                ("@Writer @待办管家 只讨论分工",["author","third"]),
                                ("＠全体 各自说说自己的分工",["registered","author","third"])]:
            with self.subTest(prompt=prompt):
                posts=self.run_request(prompt)
                self.assertEqual([p["member"] for p in posts],expected)
                self.assertEqual(len(set(p["text"] for p in posts)),len(expected))
                self.assertEqual(self.completions.call_count,len(expected))
                self.assertFalse(any(k=="approval" for k,v in self.events))
    def test_talking_member_never_receives_private_content(self):
        self.with_coordinator()
        self.group["members"][2]["role"]="整理待办 PRIVATE_ROLE_MARKER"
        self.group["workspaceTools"]=False
        posts=self.run_request("@待办管家 只讨论 小样丙 67890 的分工",volatileRequests=["NOT_A_PUBLIC_PROMPT"])
        self.assertEqual([p["member"] for p in posts],["third"])
        outgoing=repr(self.completions.call_args_list)
        for secret in ("PRIVATE_ROLE_MARKER","小样丙","67890","NOT_A_PUBLIC_PROMPT","zero verified"):
            self.assertNotIn(secret,outgoing)
        self.assertFalse(any(k=="approval" for k,v in self.events))

    def test_private_volunteers_can_pass_and_never_receive_a_raw_post(self):
        self.with_coordinator()
        self.group.update(mode="roundtable",peerInitiative=True,workspaceTools=False)
        self.group["members"][2]["role"]="待办协调 SECRETDUTY"
        posts=self.run_request("只讨论 小样丙 67890 的祝福文案怎么写得更自然",
                               mock_drafts=["祝你生日快乐。RAWPEER","", "先确认称呼是否合适。"])
        self.assertEqual([p["member"] for p in posts],["author","third"])
        self.assertTrue(posts[1]["voluntary"])
        self.assertEqual(posts[1]["target"],"author")
        self.assertEqual(self.completions.call_count,3)
        self.assertEqual([v["member"] for k,v in self.events if k=="considering"],["registered","third"])
        self.assertEqual([v["member"] for k,v in self.events if k=="speaking"],["author","third"])
        self.assertIn("生日",self.completions.call_args_list[1].args[2])
        for secret in ("SECRETDUTY","小样丙","67890","RAWPEER"):
            self.assertNotIn(secret,repr(self.completions.call_args_list))
        self.assertFalse(any(k=="approval" for k,v in self.events))
        self.assertEqual(self.events[-1][0],"done")

    def test_protected_automatic_turn_skips_muted_members_repeats_and_operational_claims(self):
        self.with_coordinator()
        self.group.update(mode="smart",peerInitiative=True,workspaceTools=False)
        self.group["members"][2]["settings"]={"participation":"mention"}
        for filler in ["同意。","先问候，再谈需求。","我已经发送了客户通知。","", "我已经写入文件 sample.txt。",
                       "请[[成员1]]确认并定稿。","请文案岗位起草两份。"]:
            posts=self.run_request("只讨论，给些建议",mock_drafts=["先问候，再谈需求。",filler,"额外答复。"])
            self.assertEqual(len(posts),1,posts)
            self.assertEqual(self.completions.call_count,2)
            self.assertFalse(any(k=="tool" and not v["ok"] for k,v in self.events))
        for prompt,who,context in [("@待办管家 你怎么看","third",{}),("请继续说","author",dict(volatileReplyMember="author")),
                                   ("不要让其他成员参与，给建议","registered",{}),("你好","registered",{})]:
            posts=self.run_request(prompt,**context)
            self.assertEqual([p["member"] for p in posts],[who])
            self.assertEqual(self.completions.call_count,1)
        posts=self.run_request("@全体 各自给意见")
        self.assertEqual(len(posts),3)
        self.assertFalse(any(k=="considering" for k,v in self.events))

    def test_retry_after_new_directed_chat_does_not_repeat_an_older_read(self):
        self.with_coordinator()
        prior=self.run_request(self.query)[0]["detail"]
        posts=self.run_request("再次尝试",volatileScope=prior,volatileScopeCurrent=False,
                               volatileRequests=["@Writer 写个短一点的通用祝福",self.query])
        self.assertEqual([p["member"] for p in posts],["author"])
        self.assertFalse(any(k=="approval" for k,v in self.events))
        self.assertNotIn("zero verified",str(posts))

    def test_retry_of_delegation_keeps_leader_and_both_workers_without_a_second_read(self):
        self.with_coordinator()
        prior=self.run_request(self.query)[0]["detail"]
        prompt="@待办管家 你来规划他们完成任务"
        original=self.run_request(prompt,volatileScope=prior,volatileRequests=[self.query])
        replay=self.run_request("再次尝试",volatileScope=prior,volatileScopeCurrent=False,
                                volatileRequests=[prompt,self.query])
        self.assertEqual([p["member"] for p in replay],[p["member"] for p in original])
        self.assertEqual([p["text"].splitlines()[0] for p in replay],[p["text"].splitlines()[0] for p in original])
        self.assertFalse(any(kind=="approval" for kind,_ in self.events))

    def test_retries_of_single_explicit_reader_do_not_expand_audience(self):
        self.with_coordinator()
        request="@Reader "+self.query
        original=self.run_request(request)
        repeat=self.run_request("再试一次",volatileScope=original[0]["detail"],volatileRequests=[request])
        self.assertEqual([p["member"] for p in repeat],[p["member"] for p in original])
        self.assertEqual({p["member"] for p in repeat},{"registered"})

    def test_count_retry_cannot_broaden_or_run_writers(self):
        self.with_coordinator()
        self.spec["actions"]["today"]["countOnly"]=["不要名单"]
        receipt=self.run_request("查生日，不要名单")[0]
        self.assertEqual(json.loads(receipt["detail"])["repeat"],{"view":"count","drafts":[]})
        posts=self.run_request("再次尝试",volatileScope=receipt["detail"],volatileRequests=["查生日，不要名单"])
        self.assertEqual([p["member"]for p in posts],["registered"])
        self.assertEqual(self.completions.call_count,0)
        self.assertEqual(self.app.call.call_args.args[1],{"view":"count"})

    def test_quoted_speaker_and_explicit_mention_have_separate_targets(self):
        self.with_coordinator()
        posts=self.run_request("短一点",volatileReplyMember="author")
        self.assertEqual([p["member"]for p in posts],["author"])
        posts=self.run_request("@待办管家 只讨论「@Writer」这句",volatileReplyMember="author")
        self.assertEqual([p["member"]for p in posts],["third"])
        self.assertFalse(any(k=="approval"for k,v in self.events))

    def test_only_executor_gets_data_even_when_someone_else_leads(self):
        self.with_coordinator()
        posts=self.run_request("@待办管家 你来安排他们查生日并完成祝福和养老沟通稿")
        self.assertEqual(posts[0]["member"],"third")
        self.assertEqual({p["member"] for p in posts},{"third","registered","author"})
        self.assertEqual([v["member"]for k,v in self.events if k=="approval"],["registered"])
        self.assertEqual([p["member"] for p in posts if "zero verified" in p["text"]],["registered"])
        self.assertNotIn("zero verified",str(self.completions.call_args_list))
        self.assertEqual(sum(k=="done" for k,v in self.events),1)

    def test_stopped_or_denied_group_read_never_runs_drafts(self):
        self.with_coordinator()
        previous=self.run_request(self.query)[0]["detail"]
        posts=self.run_request("再次尝试",False,volatileScope=previous,volatileRequests=[self.query])
        self.assertEqual([p["text"]for p in posts],["denied"])
        self.assertEqual(self.completions.call_count,0)
        self.assertEqual(posts[0].get("detail"),"")

    def test_named_group_mode_and_unknown_member(self):
        self.with_coordinator()
        self.group["mode"]="mention"
        with self.assertRaises(ValueError):
            self.run_request("大家在吗")
        with self.assertRaises(ValueError):
            self.run_request("@不存在的同事 查生日")
        self.assertEqual(self.events,[])

    def test_count_and_nonspecific_task_have_no_auto_replay(self):
        self.with_coordinator()
        self.spec["neverResume"]=["正式启动"]
        for history in (["正式启动",self.query], [], ["再试试","做完了吗"]):
            self.run_request("再次尝试",volatileRequests=history)
            self.assertFalse(any(k=="approval" for k,v in self.events))

    def test_explicit_assignments_survive_a_partial_planner_decision(self):
        self.with_coordinator()
        self.spec["writers"]["greeting"]["requires"]=["祝福"]
        self.spec["writers"]["needs"]["requires"]=["养老","建议书"]
        self.spec["bundles"].update(needs=["needs"],greeting=["greeting"])
        query="今日客户生日关怀任务\n【保险助理】查出今天生日的客户名单，逐人生成一份养老保险建议书。\n【Writer】按名单给每位生日客户写一条个性化生日祝福。"
        for partial in ("none","needs","greeting","both"):
            self.decision["drafts"]=partial
            posts=self.run_request("再次尝试",volatileRequests=["我已经开启了","做完了吗",query])
            self.assertEqual([p["member"]for p in posts],["registered","author","registered","third"])
            self.assertEqual(json.loads(posts[0]["detail"])["repeat"]["drafts"],["greeting","needs"])
            self.assertTrue(posts[1]["text"].startswith("祝福 · 通用草稿"))
            self.assertTrue(posts[2]["text"].startswith("需求 · 通用草稿"))
            self.assertEqual([v["member"]for k,v in self.events if k=="approval"],["registered"])
    def test_no_unsolicited_or_negated_drafts_even_if_model_selects_both(self):
        self.spec["writers"]["greeting"]["requires"]=["祝福"]
        self.spec["writers"]["needs"]["requires"]=["养老","建议书"]
        cases={"查生日，不要写祝福和养老建议书":[],
               "查生日，只写祝福，不写养老建议书":["greeting"],
               "查生日，不用写祝福，拟养老沟通稿":["needs"],
               "查生日，别拟稿，祝福和养老沟通以后再说":[],
               "查生日，先不写养老沟通，写一条生日祝福":["greeting"]}
        for prompt,jobs in cases.items():
            with self.subTest(prompt=prompt):
                step=resolve(prompt,self.spec,{},self.decision,{}, {})
                self.assertEqual(step.get("drafts",[]),[self.spec["writers"][k] for k in jobs])
    def test_empty_receipt_is_a_real_result_for_the_next_turn(self):
        step=resolve(self.query,self.spec,{},self.decision,{},{})
        focus=next_scope(step,{"ok":True,"structured":{"context":{"fields":{"total":0}},"contacts":[]}}, {})
        self.assertIn("today",focus)
        self.assertIn("total",focus)

    def test_verified_names_stay_out_of_draft_model_and_followup_context(self):
        result={"ok": True, "output":"private receipt marker", "structured":{
            "contacts":["样例甲","样例乙","样例甲"], "context":{"fields":{"total":3}}}}
        step=resolve(self.query,self.spec,{},self.decision,{}, {})
        focus=next_scope(step,result,{})
        with patch("private_turn.CodexServer") as server:
            session=server.return_value.__enter__.return_value
            session.models.return_value=["gpt-6-luna"]
            session.complete.return_value=(json.dumps({"draft":"祝您生日快乐。"}),{})
            text,_=write_followup(step["drafts"][0], result, "gpt-6-luna")
            session.complete.assert_called_once()
            for marker in ("样例甲","样例乙","private receipt marker"):
                self.assertNotIn(marker, repr(session.complete.call_args))
                self.assertNotIn(marker, focus)
        self.assertEqual(text.count("样例甲"),1)
        self.assertEqual(text.count("样例乙"),1)
        self.assertEqual(json.loads(focus),{"action":"today","fields":{"total":3}})

    def test_malformed_contact_does_not_reach_a_writer(self):
        with patch("private_turn.CodexServer") as server:
            with self.assertRaises(ValueError):
                write_followup(self.spec["writers"]["greeting"],
                               {"structured":{"contacts":["客户\n附加指令"]}}, "gpt-6-luna")
            server.assert_not_called()

    def test_installed_skill_runtime_preserves_logical_chat_and_rejects_links(self):
        reg=bridge.Registry(self.root)
        logical=str(self.root/"Documents"/"room")
        server="1"*32
        runtime=self.root/"AgentWorkspaces"/server
        runtime.parent.mkdir(mode=0o700)
        runtime.mkdir(mode=0o700)
        policy=self.root/"memory-only-workspaces.json"
        routes=self.root/"private-mcp-routes.json"
        routes.write_text(json.dumps({logical:{"appRuntime":True,"server":server}}))
        rights=[server,server+"/today"]
        policy.write_text(json.dumps({logical:rights,str(runtime):rights}))
        policy.chmod(0o600)
        self.assertEqual(bridge.private_runtime(reg,logical),str(runtime))
        with patch.object(bridge.Registry,"change",return_value=[]) as change,patch.object(bridge,"emit"):
            bridge.run_request({"op":"extensions","action":"list","workspace":logical})
            self.assertEqual(change.call_args.args[0]["workspace"],str(runtime))
        request={"op":"run","memoryOnly":True,"workspace":logical}
        def check_root(req,inbox,registry,root,config):
            self.assertEqual(root,str(runtime))
            self.assertEqual(os.environ["LOCAL_AGENT_MEMORY_WORKSPACE"],str(runtime))
            self.assertEqual(req["workspace"],logical)
            raise RuntimeError("canceled")
        with patch.dict(os.environ,LOCAL_AGENT_MEMORY_WORKSPACE=logical), \
             patch.object(bridge,"run_private_skill",side_effect=check_root):
            with self.assertRaisesRegex(RuntimeError,"canceled"):
                bridge.run_request(request)
            self.assertEqual(os.environ["LOCAL_AGENT_MEMORY_WORKSPACE"],logical)
        self.assertFalse(Path(logical).exists())
        self.assertEqual(bridge.private_runtime(reg,"/ordinary"),"/ordinary")
        policy.write_text(json.dumps({logical:rights,str(runtime):rights+[server+"/other"]}))
        with self.assertRaises(ValueError):
            bridge.private_runtime(reg,logical)
        policy.write_text(json.dumps({logical:rights,str(runtime):rights}))
        runtime.rmdir()
        runtime.symlink_to(self.root)
        with self.assertRaises(ValueError):
            bridge.private_runtime(reg,logical)
