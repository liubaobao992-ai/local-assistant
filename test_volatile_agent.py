"""Regression tests for a volatile workspace. No customer files or live MCP calls."""
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock
from desktop import bridge
from hermes_context import ToolContext,model_receipt
from extension_tools import ExtensionTools,tool_alias
from extensions import Registry

class VolatileAgentTest(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root=Path(d.name).resolve()
        self.policy={"server":"fixture","readTool":"query","skill":"sample","groupAddresses":["reader"],
                     "executor":"reader","direct":["reader"]}
        self.reg=Registry(self.root)
        self.key=str(self.root)
        self.alias=tool_alias("fixture","query")
        for filename,payload in [("memory-only-workspaces.json",["fixture","fixture/query"]),
                                 ("private-mcp-routes.json",self.policy)]:
            f=self.root/filename
            f.write_text(json.dumps({self.key:payload})); f.chmod(0o600)
        env=patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=self.key,LOCAL_AGENT_MEMORY_WORKSPACE=self.key)
        env.start()
        self.addCleanup(env.stop)
        self.job={"op":"run","memoryOnly":True,"workspace":self.key,"contact":{"name":"reader"},
                  "prompt":"example-only"}
    def test_no_model_fallback(self):
        with patch.object(bridge,"LocalModel") as llm, self.assertRaises(ValueError):
            bridge.run_request(self.job, iter(()))
        llm.assert_not_called()
    def test_no_remote_or_local_tools_if_unconfigured(self):
        session=ExtensionTools(self.root,Mock(),Mock(),self.reg)
        self.assertEqual(session.servers,{})
        self.assertFalse(session.call("write_file",{"path":"test","content":"abc"})["ok"])
        self.assertFalse((self.root/"test").exists())
        session.close()
    def test_oversized_receipts_are_memory_only(self):
        ctx=ToolContext()
        data=b'x'*65536
        key=ctx.save(data)
        self.assertIsInstance(ctx.spills[key],bytes)
        self.assertTrue(ctx.read(key,0)["text"])
        self.assertFalse((self.root/"cache").exists())
        self.assertNotIn("spill_id",model_receipt({"output":data.decode()},ctx))
    def test_single_question_and_approval(self):
        app=Mock()
        app.skills={"sample":{}}
        app.servers={self.alias:({"id":"fixture"},"query")}
        app.definitions={"load_skill":{},self.alias:{}}
        app.private_reads={self.alias}
        events=[]
        def capture(kind,**kwargs):
            events.append((kind,kwargs))
        def read(request):
            if request=="load_skill":return {"ok":True,"content":"test"}
            self.fail("unexpected")
        def create(root,deny,approve,**kwargs):
            def call(name,args):
                if name=="load_skill":return read(name)
                self.assertEqual(name,self.alias)
                self.assertEqual(args,{"question":"example-only"})
                self.assertTrue(approve("fixture","query",args))
                return {"ok":True,"output":"answer"}
            app.call.side_effect=call
            return app
        def decisions():
            yield json.dumps(dict(op="decision",id=events[-1][1]["id"],allow=True))
        with patch.object(bridge,"ExtensionTools",side_effect=create),patch.object(bridge,"emit",side_effect=capture),patch.object(bridge,"LocalModel") as llm:
            bridge.run_request({**self.job,"history":[{"content":"excluded"}]},decisions())
            llm.assert_not_called()
        self.assertEqual(events[-1],("answer",{"text":"answer"}))
        self.assertEqual(sum(1 for event,_ in events if event=="approval"),1)
        self.assertNotIn("excluded",str(events))

