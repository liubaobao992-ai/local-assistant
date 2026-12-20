"""Distinguish user-supplied progress from an assistant's completion claim."""
import unittest
from unittest.mock import Mock,patch
from pathlib import Path
from agent import LocalModel
from group_chat import discuss

from execution_evidence import ExecutionEvidenceTracker, claims_unverified_execution, _requested
from dialogue import turn_policy


class ReportEvidence(unittest.TestCase):
    example="请整理一份简短周报并核实数字。原记录：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。下周收集余下反馈。不要生成文件。"

    def test_prior_work_is_not_a_new_write_request(self):
        tracker=ExecutionEvidenceTracker()
        for prior in ("已修复 3 个问题","已经修复三项","已更新 3 项","修复了三个问题","已完成修复三项"):
            task=self.example.replace("已修复 3 个问题",prior)
            answer="本周进展：内部试用 12 人，8 人给出建议，"+prior+"。下周收集余下反馈。"
            self.assertNotIn('write',_requested(task))
            self.assertEqual(answer,tracker.honest_answer(task,answer))
            self.assertFalse(tracker.can_correct(task,answer,{"write_file"}))
        self.assertFalse(tracker.unverified_completion)

    def test_file_and_execution_claims_remain_guarded(self):
        tracker=ExecutionEvidenceTracker()
        for answer in ("我已生成周报.docx","已写入文件","已修改代码","我已删除目录","已执行命令","测试全部通过"):
            self.assertTrue(claims_unverified_execution(self.example,answer,tracker),answer)
        for task in ("请修复此问题","已修复三项，请修改代码","已更新了第一版，现在保存为文件","上周已完成修复，请更新文档",
                     "请修改完成后通知我","保存成功后告诉我","请修复完毕后汇报"):
            self.assertIn('write',_requested(task),task)
            self.assertTrue(claims_unverified_execution(task,'已完成',tracker))
            self.assertTrue(claims_unverified_execution(task,'已修改',tracker))

    def test_report_with_no_export_keeps_the_pasted_accomplishment(self):
        tracker=ExecutionEvidenceTracker()
        original="请核对数字，整理一份简短周报。只发周报正文，不附核对说明，不生成文件。\n本周记录：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。\n下周计划：向尚未提交建议的试用者收集反馈。"
        self.assertEqual(turn_policy(original).effort,"low")
        answer="内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。"
        for phrase in ("不生成文件","不用生成文件","不需要另存文件","暂不导出","先不写入文件","不创建文件"):
            q=original.replace("不生成文件",phrase)
            self.assertNotIn("write",_requested(q),phrase)
            self.assertEqual(tracker.honest_answer(q,answer),answer,phrase)
            self.assertTrue(claims_unverified_execution(q,"已生成文件周报.docx",tracker),phrase)
        for q in ("暂不生成文件，请修改代码","先不导出同时新建文档","不得不修改文件","不能不修改代码","写入报告文件"):
            self.assertIn("write",_requested(q),q)
            self.assertTrue(claims_unverified_execution(q,"已完成",tracker),q)

    def test_short_report_does_not_spend_the_deep_reasoning_budget(self):
        self.assertEqual(turn_policy(self.example).effort,"low")
        for text in (self.example+"请深入分析问题的根因",self.example+"以下是完整材料"+"字"*840,
                     "整理简短周报并导出，原文：已经修复 3 个问题", "请修改文件并运行测试，简短汇报"):
            self.assertEqual(turn_policy(text).effort,"high",text)

    def test_studio_discussion_automatically_forwards_to_host_without_extra_calls(self):
        payloads=[]
        def request(path,payload=None):
            if path=="models":return {"data":[{"id":"qwen-test"}]}
            payloads.append(payload)
            return {"choices":[{"message":{"role":"assistant","content":"12 人试用，8 人建议，已修复 3 个问题。"}}]}
        group={"studioChat":True,"mode":"discussion","workspaceTools":False,"executor":"check",
               "members":[{"id":key,"name":name,"role":role,"settings":{"provider":"local","tools":"off"}}
                          for key,name,role in [("host","编辑","汇总周报"),("check","审校","核对数字")]]}
        roles=[]
        def speak(kind,member,phase,text):
            if kind=="reply":roles.append((member["name"],phase))
        with patch.object(LocalModel,"request",side_effect=request):
            discuss(LocalModel(),Mock(workspace=Path("/tmp")),group,self.example,[],speak,Mock())
        self.assertEqual(roles,[("审校","reply"),("编辑","summary")])
        self.assertEqual(len(payloads),2)
        for payload in payloads:
            self.assertNotIn("tools",payload)
            self.assertFalse(payload["chat_template_kwargs"]["enable_thinking"])
            self.assertNotIn("点击输入框",payload["messages"][0]["content"])
            self.assertNotIn("write_file",payload["messages"][0]["content"])
            self.assertIn("原始记录",payload["messages"][0]["content"])
        self.assertIn("核对数字",payloads[0]["messages"][0]["content"])
        self.assertIn("汇总周报",payloads[1]["messages"][0]["content"])

    def test_fixed_team_and_approved_plan_share_timing_guidance_only_for_agendas(self):
        from group_chat import studio_discussion_prompt
        from studio_delivery import _confirmed_prompt
        member={"name":"编辑","role":"核对内容"}
        plan={"requirement":"","steps":[member]}
        for task,active in [
            ("排流程。社区书店周六下午三点到四点办旧书交换。",True),
            ("拟日程，１５：００～１６：００。",True),
            ("活动安排 15:00–16:00。",True),
            ("给周六下午三点的活动写邀请。",False),
            ("排流程，15:00至16:00，另有提前签到。",False),
            ("日程：9:00到10:00，14:00到15:00。",False),
            ("排流程，下午两点到四点，活动结束后再加一个聚餐。",False)]:
            req={"delivery":{"task":task},"confirmedPlan":plan}
            for phase in ("reply","summary"):
                text=studio_discussion_prompt(member,{},phase,task)
                self.assertEqual("签到也排在时段内" in text,active,task)
                self.assertNotIn(task,text)
                text=_confirmed_prompt(req,member["name"],member["role"],phase=="summary")
                self.assertEqual("签到也排在时段内" in text,active,task)

    def test_permission_and_workflow_requests_are_independent(self):
        tracker=ExecutionEvidenceTracker()
        self.assertTrue(claims_unverified_execution("已修复旧版本。请运行测试", "全部通过",tracker))
        self.assertTrue(claims_unverified_execution("修复本次失败并执行测试", "已修复。已运行单测",tracker))
        self.assertTrue(claims_unverified_execution("请更新持久记忆","已更新持久记忆",tracker))
        tracker.record("write_file",{"path":"output.txt"},{"ok":True})
        self.assertFalse(claims_unverified_execution("修改文件","已修改文件",tracker))
