"""Portable result text and the single-approval file boundary. Uses an isolated project."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4
from zipfile import ZipFile

import studio_delivery as studio


class StudioResults(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.project = Path(root.name).resolve() / "project"
        self.project.mkdir()
        isolated = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.project.parent / "support"))
        isolated.start()
        self.addCleanup(isolated.stop)

    def run_delivery(self, prompt, content, approve=False):
        request = dict(prompt=prompt, workspace=str(self.project), checkpointID=str(uuid4()),
                       settings=dict(provider="local", tools="off"), studioScope="export",
                       localOnly=True, allowCloud=False, delivery=studio.delivery_intent(prompt))
        events = []

        def decisions():
            self.assertEqual(events[-1]["kind"], "approval")
            self.assertEqual(events[-1]["name"], "nativeExport")
            self.assertEqual(events[-2]["kind"], "deliveryPreview")
            self.assertFalse(list(self.project.iterdir()))
            yield json.dumps(dict(id=events[-1]["id"], op="decision", allow=approve))

        with patch.object(studio, "LocalModel") as model:
            model.return_value.chat.return_value = dict(content=content)
            studio.execute(request, decisions(), lambda kind, **kw: events.append(dict(kind=kind, **kw)),
                           lambda *_: None)
            self.assertEqual(model.return_value.chat.call_count, 1)
            self.assertEqual(model.return_value.chat.call_args.kwargs["schemas"], [])
        self.assertEqual(events[-1]["kind"], "answer")
        return events

    def test_long_sheet_preview_is_bounded_and_file_has_all_rows(self):
        content = json.dumps(dict(headers=["资料", "内容"], rows=[
            [f"item_{i}", "有 | 分隔符和 [链接](./路径) " + "全文" * 140] for i in range(80)
        ]))
        events = self.run_delivery("/表格 整理项目数据", content, approve=True)
        result = events[-1]["text"]
        preview, = (event["text"] for event in events if event["kind"] == "deliveryPreview")
        self.assertEqual(result.count(preview), 1)
        self.assertIn("共 80 行、2 列", preview)
        self.assertNotIn("item_79", preview)
        self.assertLess(len(preview), 14500)
        path, = self.project.glob("*.xlsx")
        self.assertIn(f"[{path.name}](./{path.name})", result)
        with ZipFile(path) as doc:
            self.assertIn("item_79", doc.read("xl/worksheets/sheet1.xml").decode())

    def test_preview_does_not_acquire_write_permission(self):
        events = self.run_delivery("/表格 只预览，不生成文件", '{"headers":["项目"],"rows":[["甲"]]}')
        self.assertFalse(any(event["kind"] in ("approval","checkpoint") for event in events))
        self.assertIn("| 甲 |", events[-1]["text"])
        self.assertFalse(list(self.project.iterdir()))

    def test_doc_keeps_full_text_upon_refusal(self):
        body = "## 交接记录\n\n" + "原文内容\n" * 600 + "结束"
        events = self.run_delivery("/文稿 整理交接记录", body)
        self.assertEqual(events[-1]["text"].count(body), 1)
        self.assertNotIn("回读校验", events[-1]["text"])
        self.assertFalse(list(self.project.iterdir()))

    def test_word_command_keeps_its_format_when_the_source_is_a_spreadsheet(self):
        events = self.run_delivery("/文稿 把 Excel 表格写成报告", "核对结果", approve=True)
        path, = self.project.glob("*.docx")
        self.assertIn(f"[{path.name}](./{path.name})", events[-1]["text"])
        with ZipFile(path) as doc:
            self.assertIn("核对结果", doc.read("word/document.xml").decode())
