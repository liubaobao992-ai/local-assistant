"""Exercise the real private message / evidence loop without running a model."""
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from agent import LocalModel
from desktop import bridge


class StudioText(unittest.TestCase):
    query="只用三十个字，向小朋友解释为什么海水有潮汐。"
    def invoke(self,question,answer="月球吸引海水，海面就像呼吸一样涨落。",**overrides):
        packets=[]
        events=[]
        def request(model,path,payload=None):
            if path=="models":
                return {"data":[{"id":"qwen-fixture"}]}
            packets.append(payload)
            if model.on_delta:
                for part in (answer[:4],answer[4:]):
                    model.on_delta(part)
            return {"choices":[{"message":{"role":"assistant","content":answer}}]}
        with tempfile.TemporaryDirectory() as directory, \
             patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(Path(directory)/"support")), \
             patch.object(LocalModel,"request",new=request), \
             patch.object(bridge,"threading",Event=threading.Event), \
             patch.object(bridge,"emit",lambda kind,**fields:events.append((kind,fields))):
            spec=dict(op="run",workspace=directory,localOnly=True,allowCloud=False,commandPolicy="strict",
                      studioInstructions="",history=[],context=[],prompt=question,
                      settings=dict(provider="local",model="qwen-fixture",tools="off",maxTokens=4096))
            spec.update(overrides)
            bridge.run_request(spec)
        return packets,events

    def test_small_chat_is_streamed_without_a_tool_handbook(self):
        requests,events=self.invoke(self.query)
        self.assertEqual(len(requests),1)
        payload=requests[0]
        self.assertLess(len(payload["messages"][0]["content"]),240)
        self.assertNotIn("tools",payload)
        self.assertTrue(payload["stream"])
        self.assertFalse(payload["chat_template_kwargs"]["enable_thinking"])
        self.assertEqual(payload["messages"][-1]["content"],self.query)
        self.assertEqual("".join(e["text"] for k,e in events if k=="delta"),
                         next(e["text"] for k,e in events if k=="answer"))

    def test_user_rules_notes_and_history_are_still_applied(self):
        past=[{"role":"user","content":"我有两套相机。"},{"role":"assistant","content":"想拍什么？"}]
        requests,_=self.invoke("想拍夜空",studioInstructions="每次用简体中文作答。",context=["相机需带三脚架"],history=past)
        payload=requests[0]
        self.assertEqual(payload["messages"][1:3],past)
        for text in ("简体中文","相机需带三脚架"):self.assertIn(text,payload["messages"][0]["content"])
        self.assertNotIn("tools",payload)

    def test_no_unsolicited_effects_displayed_or_granted(self):
        packets,events=self.invoke("请把全文导出为文件。",answer="我已生成文件并已保存到桌面。")
        self.assertNotIn("tools",packets[0])
        sent="".join(e["text"] for k,e in events if k=="delta")
        self.assertNotIn("我已生成文件",sent)
        self.assertFalse(any(k in ("approval","tool","toolStart") for k,e in events))

    def test_explicit_reasoning_and_read_scope_are_unchanged(self):
        req,_=self.invoke("请深入分析不同星系的旋转速度，核对关键假设和论据。")
        self.assertTrue(req[0]["chat_template_kwargs"]["enable_thinking"])
        req,_=self.invoke("列出当前目录",settings={"tools":"readOnly","provider":"local"})
        self.assertIn("tools",req[0])
        self.assertIn("read_file",[entry["function"]["name"] for entry in req[0]["tools"]])
        self.assertIn("write_file",req[0]["messages"][0]["content"])

    def test_no_replay_if_worker_timed_out_before_first_word(self):
        from agent import AgentError
        from unittest.mock import Mock
        for streaming in (True,False):
            model=object.__new__(LocalModel)
            model.base_url='http://127.0.0.1:12346/v1'
            model.no_replay=True
            model.http=Mock()
            model.http.open.side_effect=TimeoutError("timed out")
            with self.assertRaisesRegex(AgentError,"没有自动重发"):
                model.request("chat/completions",{"stream":streaming})
            self.assertEqual(model.http.open.call_count,1)
