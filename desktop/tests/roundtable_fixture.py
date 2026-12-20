"""Loopback model for the native roundtable test. Only HTTP inference is simulated."""

from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import signal


def call(key, name, **args):
    return {"id": key, "type": "function",
            "function": {"name": name, "arguments": json.dumps(args, ensure_ascii=False)}}


def address(item, status, note):
    return call(status, "address_blackboard_item", id=item, status=status, note=note)


ROUNDS = [
    ("先把输入上限定为 40，输入框旁显示提示。", []),
    ("需要明确是否包含上限。初稿的上限也偏低，请核对边界。", [
        call("requirement", "propose_requirement", to="工程师", title="标明是否包含上限", reason="消除边界歧义"),
        call("issue", "raise_issue", to="工程师", issue="初稿上限偏低", suggestion="核对输入规范")]),
    ("请设计师确认输入规范。", [
        call("help", "ask_peer_help", to="设计师", question="规范的上限是多少？")]),
    ("规范允许输入 42，包含端点。", [address("H1", "answered", "上限 42，包含端点")]),
    ("已把方案调整为上限 42，提示中明确包含端点。", [
        address("R1", "fulfilled", "提示注明包含端点"),
        address("I1", "improved", "已将上限从 40 调整为 42")]),
    ("复核通过，数值与端点说明均符合规范。", [address("I1", "verified", "数值与端点说明符合规范")]),
    ("最终方案允许输入至 42，包含端点。", []),
]


class Model(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, payload, stream=False):
        body = json.dumps(payload, ensure_ascii=False).encode()
        if stream:
            body = b"data: " + body + b"\n\ndata: [DONE]\n\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream" if stream else "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        assert self.path == "/v1/models"
        self.respond({"data": [{"id": "qwen-roundtable-test"}]})

    def do_POST(self):
        assert self.path == "/v1/chat/completions"
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        messages = request["messages"]
        offered = {t["function"]["name"] for t in request.get("tools", [])}
        if "成员自主判断" in messages[0]["content"]:
            assert not offered
            context = json.loads(messages[-1]["content"])
            vote = (dict(action="speak", intent="supervise", text="核对输入范围是否包含上限")
                    if context["本人"] == "评审员" and len(context["最近发言"]) == 1 else dict(action="pass"))
            reply, tokens = {"content": json.dumps(vote, ensure_ascii=False)}, 1
        elif "圆桌选人" in messages[0]["content"]:
            assert not offered
            route = (dict(action="speak", speaker="评审员", intent="supervise", target="工程师", focus="核对边界")
                     if self.server.first_vote else dict(action="converge"))
            self.server.first_vote = not self.server.first_vote
            reply, tokens = {"content": json.dumps(route, ensure_ascii=False)}, 1
        else:
            envelope = next(m["content"] for m in messages if m["role"] == "user")
            context = json.loads(envelope)["参考记录"]
            index = len(context["本轮已发表的消息"])
            text, calls = ROUNDS[index]
            results = {m["tool_call_id"]: json.loads(m["content"]) for m in messages if m["role"] == "tool"}
            if calls and not results:
                assert all(c["function"]["name"] in offered for c in calls)
                reply = {"tool_calls": calls}
            else:
                assert all(results[c["id"]]["ok"] for c in calls)
                if index == len(ROUNDS) - 1:
                    assert not offered and "verified" in str(context["团队协作黑板"])
                reply = {"content": text}
            tokens = (index + 1) * 10
        streaming = request.get("stream", False)
        choice = {"delta" if streaming else "message": {"role": "assistant", **reply},
                  "finish_reason": "tool_calls" if "tool_calls" in reply else "stop"}
        self.respond({"choices": [choice], "usage": {"prompt_tokens": tokens, "completion_tokens": 2}}, streaming)


if __name__ == "__main__":
    signal.alarm(60)
    with HTTPServer(("127.0.0.1", 0), Model) as service:
        service.first_vote = True
        print(f"http://127.0.0.1:{service.server_port}/v1", flush=True)
        service.serve_forever()
