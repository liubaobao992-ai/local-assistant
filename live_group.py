"""One turn's cooperative control channel and provider stream decoders."""

import json
import threading
import time

from agent import AgentError
from dialogue import PublicText
from hermes_context import context_overflow


class Redirect(Exception):
    """Unwind a superseded proposal without submitting it to a tool."""

    def __init__(self, notes):
        self.notes = notes


class GroupControl:
    def __init__(self, emit):
        self.emit = emit
        self.budget = None
        self.condition = threading.Condition()
        self.paused = False
        self.stopped = False
        self.pending = []
        self.seen = set()
        self.reset_stream()

    def receive(self, message):
        action = message.get("action")
        with self.condition:
            if action == "stop":
                self.stopped = True
                self.paused = False
            elif action in ("pause", "resume"):
                self.paused = action == "pause"
            elif action in ("steer", "summary"):
                key, body = message.get("id"), message.get("text")
                if not (isinstance(key, str) and key and isinstance(body, str) and body.strip()) or key in self.seen:
                    return
                self.seen.add(key)
                self.pending.append(message)
                if action == "summary":
                    self.paused = False
            self.condition.notify_all()

    def checkpoint(self):
        with self.condition:
            if self.budget:
                self.budget.time_left()
            if self.paused and not self.stopped:
                self.emit("paused")
                while self.paused and not self.stopped:
                    self.condition.wait(self.budget.time_left() if self.budget else None)
                if not self.stopped:
                    self.emit("resumed")
            if self.stopped:
                raise AgentError("用户已停止本轮讨论。")
            if self.pending:
                pending, self.pending = self.pending, []
                self.reset_stream()
                raise Redirect(pending)

    def reset_stream(self):
        self.buffer, self.last_sent = "", 0

    def flush(self):
        if self.buffer:
            self.emit("delta", text=self.buffer)
            self.buffer = ""

    def delta(self, piece):
        self.checkpoint()
        if not piece:
            return
        self.buffer += piece
        now = time.monotonic()
        if now - self.last_sent >= .05:
            self.emit("delta", text=self.buffer)
            self.last_sent, self.buffer = now, ""


def _events(rows):
    for raw in rows:
        line = raw.decode("utf-8").strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if data == "[DONE]":
            break
        if data:
            yield json.loads(data)


def read_chat_stream(rows, on_delta, checkpoint=None):
    text, calls, usage, finish = [], {}, {}, None
    public = PublicText()
    received_content = False

    def push(piece):
        if piece:
            text.append(piece)
            if on_delta:
                on_delta(piece)
    # Qwen gateways can return a separate reasoning_content field. Never forward it.
    for event in _events(rows):
        if checkpoint:
            checkpoint()
        if event.get("error"):
            if context_overflow(event["error"]):
                raise AgentError("context_length_exceeded")
            raise AgentError("模型流式回复失败，未执行未完成的工具请求。")
        if event.get("usage"):
            usage = event["usage"]
        for choice in event.get("choices", []):
            if choice.get("index", 0) != 0:
                continue
            delta = choice.get("delta") or {}
            received_content |= bool(delta.get("content") or delta.get("reasoning_content") or delta.get("reasoning"))
            push(public.feed(delta.get("content") or ""))
            for item in delta.get("tool_calls") or []:
                index = item.get("index")
                if not isinstance(index, int):
                    # Some gateways omit `index` and send each complete call with its
                    # own id; never concatenate distinct calls into one slot.
                    index = max(calls) if calls else 0
                    if item.get("id") and calls.get(index, {}).get("id") not in (None, item["id"]):
                        index += 1
                slot = calls.setdefault(index, {"type":"function", "function":{"name":"", "arguments":""}})
                if item.get("id"):
                    slot["id"] = item["id"]
                for key in ("name", "arguments"):
                    slot["function"][key] += (item.get("function") or {}).get(key) or ""
            finish = choice.get("finish_reason") or finish
    if finish not in ("tool_calls", "stop", "length"):
        raise AgentError("模型回复中断，未提交不完整的工具请求。")
    push(public.finish())
    message = {"role":"assistant", "content":"".join(text)}
    if received_content and not text and not calls:
        message["_thinking_only"] = True
    if calls:
        message["tool_calls"] = [calls[k] for k in sorted(calls)]
    return {"choices":[{"message":message, "finish_reason":finish}], "usage":usage}


def read_response_stream(rows, on_delta, checkpoint=None):
    public = PublicText()
    for event in _events(rows):
        if checkpoint:
            checkpoint()
        kind = event.get("type")
        if kind == "response.output_text.delta":
            piece = public.feed(event.get("delta") or "")
            if on_delta and piece:
                on_delta(piece)
        elif kind == "response.completed":
            tail = public.finish()
            if on_delta and tail:
                on_delta(tail)
            return event["response"]
        elif kind in ("response.failed", "response.incomplete", "error"):
            if context_overflow(event):
                raise AgentError("context_length_exceeded")
            break
    raise AgentError("OpenAI 回复未完成，未执行这一步操作。")
