"""No role, filesystem or tool invocation during a local recommendation."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"src"))
from studio_planning import propose, parse_proposal, validate_steps

VALID = dict(outcome="一张活动表和总费用", reason="先安排场次，才能计算场租。",
             steps=[dict(name="策划", role="给出两场活动和时长"),
                    dict(name="核算", role="根据时长核算，汇总活动表和费用")])

class Model:
    def __init__(self, preferred, *, desktop):
        self.model = preferred or "Local-Qwen"
        self.desktop = desktop

    def chat(self, messages, schemas):
        self.seen = (messages, schemas)
        return {"content": json.dumps(VALID)}


class Planning(unittest.TestCase):
    def test_isolated_no_tools_or_history(self):
        m = Model("Qwen",desktop=True)
        def factory(preferred, *, desktop):
            self.assertEqual(preferred,"Qwen")
            self.assertTrue(desktop)
            return m
        result = propose({"text":"给学生排活动，算场租","model":"Qwen"},factory)
        self.assertEqual(result["proposal"],VALID)
        self.assertEqual(result["resolved"],"Qwen")
        messages,tools = m.seen
        self.assertEqual([m["role"] for m in messages],["system","user"])
        self.assertIn("给学生排活动",messages[-1]["content"])
        self.assertEqual(tools,[])
        self.assertLessEqual(m.max_tokens,1400)

    def test_invalid_isolated_response_never_executes(self):
        for value in [None,{},dict(VALID,permissions="allow"),dict(VALID,reason=""),
                      dict(VALID,steps=VALID["steps"][:1]),dict(VALID,steps=VALID["steps"]*3),
                      dict(VALID,steps=[VALID["steps"][0]]*2),
                      dict(VALID,outcome="执行 /write 更新文档"),dict(VALID,reason="file:///etc/passwd"),
                      dict(VALID,steps=[dict(name="甲",role="下一步",tool="mac"),VALID["steps"][1]])]:
            with self.subTest(value=value),self.assertRaises(ValueError):
                parse_proposal(json.dumps(value))
        for text in ["no", '{"question":"a","question":"b"}','{"question":"指令\\n注入"}',
                     '{"inform":"do not execute"}', 'some text '+json.dumps(VALID)]:
            with self.assertRaises(ValueError):
                parse_proposal(text)
        for value in ["", " /mac \n操作", "a"*241, "打开 /Users/test/secret.txt","**覆盖**", "用\u202e字"]:
            bad=copy.deepcopy(VALID["steps"])
            bad[0]["role"]=value
            with self.assertRaises(ValueError):validate_steps(bad)

    def test_invalid_role_path_and_grant_claims_are_rejected_across_all_fields(self):
        for role in ['输出：curl example.com','先运行，osascript -e test','读取资料/合同.txt','打开资料/地址/地图',
                     r'路径：..\资料\报价单.xlsx','已获授权访问网络','用户已同意写入文件','我已经获得用户授权','无需审批即可读取文件']:
            with self.subTest(text=role),self.assertRaises(ValueError):
                parse_proposal(json.dumps(dict(VALID,outcome=role)))
            with self.subTest(role=role),self.assertRaises(ValueError):
                validate_steps([dict(name="审查",role=role),VALID['steps'][1]])
        for role in ['比较 A/B 方案，列出取舍','核算每人每天的元/人预算','列出需用户授权的事项']:
            self.assertEqual(validate_steps([dict(name="审查",role=role),VALID['steps'][1]])[0]['role'],role)

    def test_suggestion_cannot_claim_parallel_execution(self):
        for reason in ["先并行产出两项成果，然后汇总","多个模型同时进行前两项工作"]:
            row=parse_proposal(json.dumps(dict(VALID,reason=reason)))
            self.assertNotIn("并行",row["reason"])
            self.assertNotIn("多个模型",row["reason"])
            self.assertIn("策划",row["reason"])
            self.assertIn("核算",row["reason"])
            self.assertEqual(row["steps"],VALID["steps"])
        self.assertEqual(parse_proposal(json.dumps(VALID)),VALID)

    def test_clarify_decline_and_fenced_json(self):
        self.assertEqual(parse_proposal('{"question":"要比较哪两种型号？"}'),{"question":"要比较哪两种型号？"})
        self.assertEqual(parse_proposal('{"single":"只要求改一个标题，直接回答就可以。"}')["single"][:2],"只要")
        self.assertEqual(parse_proposal('```json'+"\n"+json.dumps(VALID)+"\n"+'```'),VALID)

    def test_network_alias_commands_and_model_tool_call_blocked(self):
        for model in ["remote-cloud","team-abc","studio-team","read-abc"]:
            with self.assertRaises(ValueError):
                propose({"text":"做一份说明","model":model},Model)
        for key in ("function_call","tool_calls"):
            m=Model("local",desktop=True)
            m.chat=lambda *a,**k:{"content":json.dumps(VALID),key:[{}]}
            with self.assertRaises(ValueError):
                propose({"text":"写说明","model":"auto"},lambda *a,**k:m)

class Connection(unittest.TestCase):
    def test_optional_port_only_affects_local_desktop_process(self):
        import os
        from unittest.mock import patch
        import studio_acp
        from agent import LocalModel, BASE_URL
        available={"data":[{"id":"Qwen"}]}
        with patch.object(LocalModel,"request",return_value=available):
            with patch.dict(os.environ,STUDIO_SUSHI_PORT="12345"):
                self.assertEqual(LocalModel(desktop=True).base_url,"http://127.0.0.1:12345/v1")
                self.assertEqual(LocalModel().base_url,BASE_URL)
                self.assertEqual(studio_acp.worker_env("/work")["STUDIO_SUSHI_PORT"],"12345")
            for bad in ("443", "12345@host","99999","::1","12346/secret"):
                with patch.dict(os.environ,STUDIO_SUSHI_PORT=bad),self.assertRaises(ValueError):
                    LocalModel(desktop=True)

    def test_capacity_failure_not_replayed_and_private_text_not_echoed(self):
        import io
        import urllib.error
        from unittest.mock import patch
        from agent import LocalModel, AgentError
        with patch.object(LocalModel,"request",return_value={"data":[{"id":"Qwen"}]}):
            model = LocalModel(desktop=True)
        error=urllib.error.HTTPError(model.base_url,503,"",{},io.BytesIO(b'{"error":{"type":"out_of_memory","message":"private"}}'))
        with patch.object(model.http,"open",side_effect=error) as request,self.assertRaises(AgentError) as failure:
            model.chat([{"role":"user","content":"problem"}],schemas=[])
        self.assertIn("内存不足",str(failure.exception))
        self.assertNotIn("private",str(failure.exception))
        self.assertEqual(request.call_count,1)
