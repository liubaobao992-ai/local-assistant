"""One process per native workflow test. Serves only loopback synthetic data."""
import http.server
import json
from pathlib import Path
import sys
import time

state = Path(sys.argv[1])
state.mkdir(exist_ok=True)


class Server(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def respond(self, status, raw, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type",mime+"; charset=utf-8")
        self.send_header("Content-Length",str(len(raw)))
        self.send_header("Set-Cookie","local_fixture=1")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path=="/v1/models":
            if (state/"offline").exists():
                self.respond(503,b"{}")
            elif (state/"multiple-models").exists():
                self.respond(200,b'{"data":[{"id":"qwen-test-first"},{"id":"qwen-test-second"}]}')
            else:
                self.respond(200,b'{"data":[{"id":"qwen-workflow-test"}]}')
            return
        if self.headers.get("Cookie"):
            (state/"unexpected-cookie").touch()
        with (state/"pages").open("a") as f:
            f.write(self.path+"\n")
        if self.path=="/redirect":
            self.send_response(302)
            self.send_header("Location","/unexpected-redirect")
            self.end_headers()
            return
        html = ('<html><title>本机测试</title><body><p>合成网页。</p><input id="金额"><input type="password">'
                '<input autocomplete="one-time-code"><img src="/unexpected"><a href="/next">更多</a>'
                '<form action="/unexpected"><button>提交</button></form>'
                '<script>fetch("/unexpected-script")</script></body></html>') if self.path=="/" else "<p>第二页，已验证</p>"
        self.respond(200,html.encode(),"text/html")

    def do_POST(self):
        if self.path!="/v1/chat/completions":
            (state/"unexpected-submit").touch()
            self.respond(400,b"{}")
            return
        inp=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        message=inp["messages"][-1]
        text=message.get("content") or ""
        if not isinstance(text,str):
            text=""
        tools=[item["function"]["name"] for item in inp.get("tools",[])]
        row={"tools":tools,"draftLeaked":"USER_DRAFT_SENTINEL" in json.dumps(inp)}
        if (state/"multiple-models").exists():
            row["model"]=inp.get("model")
        with (state/"calls").open("a") as f:
            f.write(json.dumps(row)+"\n")
        reply={"role":"assistant","content":"本地测试已核对。"}
        if "FIXTURE_LETTER" in text:
            if tools or len(inp["messages"])!=2 or "PRIVATE_HISTORY" in str(inp) or row["draftLeaked"]:
                (state/"unexpected-expert-context").touch()
            letter=json.loads(text) if text.startswith("{") else {}
            if letter.get("本次来信") == "FIXTURE_LETTER_RETURN":
                old=letter.get("双方过去的往来")
                reply["content"]="往来正确" if old==[{"发件人":"小舟","正文":"FIXTURE_LETTER_FIRST","回信":"雨窗共读"}] else "往来错误"
            else:
                deadline=time.monotonic()+12
                while (state/"hold-letter").exists() and time.monotonic()<deadline:
                    time.sleep(0.025)
                reply["content"]="雨窗共读"
        elif "成员自主判断" in inp["messages"][0]["content"]:
            context=json.loads(text)
            if tools or "PRIVATE_HISTORY" in json.dumps(inp) or "USER_DRAFT_SENTINEL" in json.dumps(inp):
                (state/"unexpected-expert-context").touch()
            vote = (dict(action="speak",intent="supervise",text="必须验证多次提交是否只生成一条记录。")
                    if context["本人"]=="评审员" else dict(action="pass"))
            reply["content"]=json.dumps(vote,ensure_ascii=False)
        elif "FIXTURE_PEER" in text and message["role"]=="user" and "ask_agent" in tools:
            args={"agent":"评审员","question":"需要验证什么条件？"}
            reply={"role":"assistant","content":"","tool_calls":[{"type":"function","id":"single",
                   "function":{"name":"ask_agent","arguments":json.dumps(args)}}]}
        elif text=="需要验证什么条件？":
            if tools or len(inp["messages"])!=2 or "PRIVATE_HISTORY" in json.dumps(inp):
                (state/"unexpected-expert-context").touch()
            reply["content"]="验证同一编号只保存一次。"
        elif message["role"]=="tool" and message.get("tool_call_id")=="single":
            reply["content"]="收到建议。" if json.loads(text).get("answer")=="验证同一编号只保存一次。" else "缺少答复。"
        elif "FIXTURE_SQUAD" in text and message["role"] == "user":
            if "consult_expert_squad" in tools:
                args={"goal":"FIXTURE_SQUAD 对比方案","squad":"测试编队","mode":"debate"}
                reply={"role":"assistant","content":"","tool_calls":[{"type":"function","id":"consult",
                       "function":{"name":"consult_expert_squad","arguments":json.dumps(args)}}]}
            elif text.startswith("{"):
                data=json.loads(text)
                if tools or "PRIVATE_HISTORY" in json.dumps(inp):
                    (state/"unexpected-expert-context").touch()
                if data["phase"]=="consensus":
                    deadline=time.monotonic()+12
                    while (state/"hold-consensus").exists() and time.monotonic()<deadline:
                        time.sleep(0.025)
                    reply["content"]="先在隔离环境验证，再逐步推广。"
                else:
                    reply["content"]=data["member"]+" · "+data["phase"]
        elif message["role"]=="tool" and message.get("tool_call_id")=="consult":
            result=json.loads(text)
            reply["content"]="主助手采纳了建议。" if result.get("consensus")=="先在隔离环境验证，再逐步推广。" else "没有共识。"
        if "FIXTURE_PAUSE" in text and "write_file" in tools and message["role"]=="user":
            (state/"pre-tool").touch()
            deadline=time.monotonic()+10
            while not (state/"return-tool").exists() and time.monotonic()<deadline:
                time.sleep(0.025)
            args={"path":"after-resume.txt","content":"resumed"}
            reply={"role":"assistant","content":"","tool_calls":[{"type":"function","id":"test-call",
                   "function":{"name":"write_file","arguments":json.dumps(args)}}]}
        answer={"choices":[{"message":reply,"finish_reason":"tool_calls" if "tool_calls" in reply else "stop"}],
                "usage":{"prompt_tokens":18,"completion_tokens":9}}
        self.respond(200,json.dumps(answer,ensure_ascii=False).encode())


service=http.server.ThreadingHTTPServer(("127.0.0.1",0),Server)
print("http://127.0.0.1:"+str(service.server_port),flush=True)
try:
    service.serve_forever()
finally:
    service.server_close()
