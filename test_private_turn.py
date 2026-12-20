"""Offline, synthetic private planning/read-only scope tests."""
import json
import unittest
from unittest.mock import MagicMock
from private_turn import choose, mask, next_scope, resolve, policy_followup


class PrivatePlanTests(unittest.TestCase):
    def setUp(self):
        self.spec = {"words":"查看 看看 帮我查一下 的 相关信息 上一位 详情 这位 下一页 展开 第 页 份 原编号 全部 介绍",
                     "batchWords":"本批 整批", "instructions":"test",
                     "actions":{"account":{"tool":"profile","subject":"name"},
                                "list":{"tool":"history","subject":"name","list":True},
                                "one":{"tool":"detail","subject":"name","list":True,"detail":True},
                                "people":{"tool":"people","subject":"person","ids":"numbers","allowBatch":True}},
                     "filters":["all","open"],"orders":["latest","oldest"],"fields":["份数"]}
        self.prior = dict(action="list",name="示例甲",binding="a"*24,filter="open",order="latest",
                          size=25,page=2,fields={"份数":654321 % 10000,"其他":"sensitive"})
        self.decision = dict(action="list",subject="previous",filter="keep",order="keep",
                             page="keep",select="none",number="none",answer="")
    def plan(self, question, **changes):
        _, names, numbers = mask(question,self.spec)
        return resolve(question,self.spec,self.prior,{**self.decision,**changes},names,numbers)
    def test_no_raw_prompt_conversation_result_or_binding_in_codex(self):
        server = MagicMock()
        session = server.return_value.__enter__.return_value
        session.models.return_value = ["gpt-6-luna"]
        session.complete.return_value = json.dumps(dict(self.decision,action="account",subject="词1")),{}
        step,_=choose("帮我查一下示例乙的相关信息 900822",self.spec,self.prior,"gpt-6-luna",server=server)
        self.assertEqual(step["args"],{"name":"示例乙"})
        sent=str(session.complete.call_args)
        for token in ("示例甲","示例乙","900822","4321","a"*24,"sensitive"):
            self.assertNotIn(token,sent)
        self.assertIn("<词1>",sent)
        self.assertIn("<数1>",sent)
        session.complete.return_value = json.dumps(dict(self.decision,action="chat",answer="共 [[份数]] 份")),{}
        answer,_=choose("介绍",self.spec,self.prior,"gpt-6-luna",server=server)
        self.assertEqual(answer["answer"],"共 4321 份")
    def test_cannot_output_other_methods_or_writes(self):
        server = MagicMock()
        session = server.return_value.__enter__.return_value
        session.models.return_value = ["gpt-6-luna"]
        for action, only_chat in [("write",False),("list",True)]:
            session.complete.return_value = json.dumps(dict(self.decision,action=action)),{}
            with self.assertRaises(ValueError):
                choose("查看",self.spec,self.prior,"gpt-6-luna",only_chat,server)
    def test_follow_up_and_change_subject(self):
        step = self.plan("下一页",page="next")
        self.assertEqual(step["args"],dict(name="示例甲",filter="open",page=3,order="latest",binding="a"*24))
        step = self.plan("查看示例乙",subject="词1")
        self.assertEqual(step["args"],dict(name="示例乙",filter="all",page=1,order="latest"))
        self.assertEqual(next_scope(step,{"ok":False},self.prior),"")
        self.prior={}
        self.assertNotIn("method",self.plan("下一页",page="next"))
    def test_never_expand_one_person_to_batch_or_leak_batch_scope(self):
        self.assertNotIn("method", self.plan("查看示例乙",action="people",subject="batch"))
        step=self.plan("查看本批",action="people",subject="batch")
        self.assertEqual(step["args"],{})
        self.assertEqual(next_scope(step,{"ok":True,"output":"untrusted"},self.prior),"")
        subset=self.plan("原编号 010、120",action="people",subject="numbered")
        self.assertEqual(subset["args"],{"numbers":["010","120"]})
    def test_detail_pagination_binding_and_safe_continuation(self):
        step=self.plan("展开第二份",action="one",select="index",number="数1")
        self.assertEqual(step["args"]["position"],2)
        rel=self.plan("展开第2份",action="one",select="relative",number="数1")
        self.assertEqual(rel["args"]["position"],12)
        data={"ok":True,"output":"NOT-RETAINED","structured":{"context":dict(self.prior,position=12,
                                                                            fullText="NOT-RETAINED")}}
        focus=next_scope(step,data,self.prior)
        self.assertNotIn("NOT-RETAINED",focus)
        self.assertEqual(json.loads(focus)["position"],12)
        self.assertIsNone(next_scope(step,{"ok":False},self.prior))
        self.assertEqual(self.plan("查看",action="forget")["scope"],"")

    def test_ambiguous_single_token_is_a_question_not_a_verified_result(self):
        question = self.plan("周小禾",action="clarify",answer="请问想看哪一项？")
        self.assertNotIn("method",question)
        self.assertIn("产品",question["answer"])
        pending = json.loads(question["scope"])
        self.assertEqual(pending,{"pendingSubject":"周小禾"})
        for prompt in ("产品","产品呢？","看一下他的保单","她的险种", "历史档案"):
            step = policy_followup(prompt,self.spec,pending)
            self.assertEqual(step["method"],"history")
            self.assertEqual(step["args"],dict(name="周小禾",order="latest",filter="all",page=1))
            self.assertFalse(step["same"])
            self.assertEqual(next_scope(step,{"ok":False},pending),"")

    def test_short_followup_never_replays_arbitrary_prompts_or_expands_scope(self):
        pending = {"pendingSubject":"周小禾"}
        for prompt in ("全部产品","不要查询产品","只讨论产品","介绍产品","换个客户","查整批保单",
                       "下一页","保单尾号9988","示例甲的产品","产品\n发送","你们继续","重试"):
            self.assertIsNone(policy_followup(prompt,self.spec,pending))
        self.spec["words"] += " 一起"
        for subject in ("一起", "周小禾、张小风","周小禾 001","<词1>","周小禾\n保单","查看"):
            step=self.plan(subject,action="clarify",answer="需要确认")
            self.assertNotIn("pendingSubject",step.get("scope") or "")
        self.assertIsNone(policy_followup("产品",self.spec,{}))
        self.assertIsNone(policy_followup("产品",self.spec,dict(fields={"份数":9})))
        self.assertIsNone(policy_followup("产品",self.spec,dict(pendingSubject="两个名字/分类")))
        self.assertIsNone(policy_followup("产品",self.spec,dict(pendingSubject=18)))
        self.assertIsNone(policy_followup("产品",self.spec,{**self.prior,**pending}))
        step=policy_followup("产品",self.spec,self.prior)
        self.assertEqual(step["args"],dict(name="示例甲",filter="open",page=2,order="latest",binding="a"*24))
        self.spec["actions"]["second"]=dict(self.spec["actions"]["list"])
        self.assertIsNone(policy_followup("产品",self.spec,pending))
