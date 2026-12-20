"""Offline example MCP server included with the desktop app."""

from datetime import datetime
import json
import sys
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def handle(method, params):
    if method == "initialize":
        return {"protocolVersion": "2025-11-25", "capabilities": {"tools": {}},
                "serverInfo": {"name": "local-clock", "version": "1.0"}}
    if method == "tools/list":
        return {"tools": [{"name": "current_time", "description": "查询当前日期、星期和时间。可传入 IANA 时区。",
                           "inputSchema": {"type": "object", "properties": {
                               "timezone": {"type": "string", "description": "例如 Asia/Shanghai，省略时使用本机时区"}},
                                           "additionalProperties": False}}]}
    if method == "tools/call" and params.get("name") == "current_time":
        zone = params.get("arguments", {}).get("timezone")
        try:
            now = datetime.now(ZoneInfo(zone)) if zone else datetime.now().astimezone()
        except (TypeError, ValueError, ZoneInfoNotFoundError):
            return {"isError": True, "content": [{"type": "text", "text": "无法识别该时区，请使用 IANA 名称。"}]}
        date = now.isoformat(timespec="seconds")
        day = "一二三四五六日"[now.weekday()]
        return {"content": [{"type": "text", "text": f"{date} 星期{day}（{zone or now.tzname()}）"}]}
    if method == "ping":
        return {}
    raise ValueError("Method not found")


if __name__ == "__main__":
    for line in sys.stdin:
        msg = json.loads(line)
        if "id" not in msg:
            continue
        try:
            body = {"result": handle(msg["method"], msg.get("params", {}))}
        except ValueError as error:
            body = {"error": {"code": -32601, "message": str(error)}}
        print(json.dumps({"jsonrpc": "2.0", "id": msg["id"], **body}, ensure_ascii=False), flush=True)
