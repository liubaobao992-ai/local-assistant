"""One isolated, text-only question. Never instantiate an agent or read a chat."""
import json
import os
from contextlib import nullcontext
from pathlib import Path
import sys


def answer(question, local_model):
    if not isinstance(question, str) or not question.strip() or len(question) > 6000:
        raise ValueError()
    # Use the same fixed loopback discovery as the main chat. LocalModel blocks
    # environment proxies and HTTP redirects. Avoid server-side cloud aliases.
    model = local_model(desktop=True)
    if any(tag in model.model.lower() for tag in ('cloud', 'remote')):
        raise ValueError()
    model.max_tokens = 2048
    model.effort = 'low'
    reply = model.chat([
        {'role': 'system', 'content': (
            '只根据这条临时问题作简短回答。没有聊天记录、文件、联网或操作权限。'
            '不要调用工具、假装执行操作或输出思考过程。默认使用中文。'
        )},
        {'role': 'user', 'content': question}
    ], schemas=[])
    content = reply.get('content')
    if (reply.get('tool_calls') or reply.get('function_call') or
            not isinstance(content, str) or not content.strip() or len(content) > 32000):
        raise ValueError()
    return content.strip()


def catalog(local_model):
    """Probe the same loopback /models endpoints as chat, without sending a prompt."""
    model = local_model(desktop=True)
    return {'service':model.engine_label[:60], 'count':len(model.models), 'automatic':model.model[:252]}


if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    probe = sys.argv[1:] == ['--catalog']
    try:
        route=nullcontext()
        if not probe and os.environ.get('STUDIO_MEMORY_SCOPE'):
            from studio_memory import worker_route
            route=worker_route('auto')
        with route:
            from agent import LocalModel
            result = catalog(LocalModel) if probe else answer(json.load(sys.stdin)['question'], LocalModel)
    except Exception:
        # Local service errors can include prompt text. Never forward or log them.
        result = None
    print(json.dumps({'catalog' if probe else 'answer': result}, ensure_ascii=False))
