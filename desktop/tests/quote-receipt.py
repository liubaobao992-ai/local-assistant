"""Repeat the native quotation exercise using only the supplied synthetic documents.

Default checks require the built Mac app but do not contact a model. --limits
adds a locked PDF, a long attachment and a final CSV. --qwen runs a real local
group on the quotes. --qwen-office tests direct and group Word/Excel delivery.
No access to the user's conversations, credentials, model choices or desktop.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Timer
from xml.etree import ElementTree as ET
import argparse
import hashlib
import json
import os
import subprocess
import time
import uuid
import zipfile


SAMPLES = Path(__file__).resolve().parents[2] / "docs/examples/报价核对"
QUOTE = ("按报价号去重，在明确含税、10 天内到货的报价中选总价最低的一份。"
         "列出来源、重复、超期和缺项。请简短回答，不修改原件。")


def check_sources():
    files = []
    for row in (SAMPLES / "原件.sha256").read_text().splitlines():
        expected, name = row.split("  ", 1)
        file = SAMPLES / "输入" / name
        assert file.resolve() == file and file.parent == SAMPLES / "输入"
        assert hashlib.sha256(file.read_bytes()).hexdigest() == expected, name
        files.append(file)
    assert len(files) == 10
    return files


def check_export(path):
    # Read OOXML independently of the app's writer and preview.
    with zipfile.ZipFile(path) as z:
        assert z.testzip() is None
        table = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
    rows = table.findall(".//{*}sheetData/{*}row")
    assert len(rows) == 11 and not table.findall(".//{*}f")
    data = {cell.attrib["r"]: "".join(cell.itertext()) for row in rows for cell in row}
    assert [data["A"+str(i)] for i in range(2,12)] == [p.name for p in check_sources()]
    assert [data[f"{k}9"] for k in "BCDEFGI"] == ["星原","PX-6308","11620","含税","5","报价明细!D2","符合且最低"]
    assert data["D10"] == "10200" and data["I10"] == "税费待核实"
    assert data["I3"] == data["I8"] == "超出 10 天"
    assert data["I11"] == "重复第 3 份" and data["F5"] == "8" and "原图" in data["H5"]
    assert sum(data["I"+str(i)].startswith("符合") for i in range(2,12)) == 6


def request(bridge, area, data):
    env = {"PATH":"/usr/bin:/bin:/usr/sbin:/sbin","LANG":"en_US.UTF-8",
           "HOME":str(area),"LOCAL_AGENT_SUPPORT_DIR":str(area/"profile")}
    # macOS uses its per-login temporary directory for Vision.
    if os.environ.get("TMPDIR"):
        env["TMPDIR"] = os.environ["TMPDIR"]
    with subprocess.Popen(["/usr/bin/python3","-I","-B","-u",str(bridge)],cwd=area,
                          stdin=subprocess.PIPE,stdout=subprocess.PIPE,env=env) as worker:
        deadline = Timer(480, worker.kill)
        deadline.start()
        result = []
        try:
            worker.stdin.write(json.dumps(data).encode()+b"\n")
            worker.stdin.flush()
            for raw in worker.stdout:
                event = json.loads(raw)
                if event["kind"] == "approval":
                    worker.stdin.write(json.dumps(dict(op="decision",id=event.get("id"),allow=False)).encode()+b"\n")
                    worker.stdin.flush()
                if event["kind"] in {"reply","answer","done","error","materials","resultInfo","approval","tool","speaking"}:
                    result.append(event)
            assert worker.wait() == 0 and result, [x.get("text","")[:200] for x in result if x["kind"]=="error"]
        finally:
            deadline.cancel()
            if worker.poll() is None:
                worker.kill()
    assert not any(x["kind"] in {"approval","error"} for x in result)
    return result


def limits(bridge, area):
    """Exercise the native reader, including a locked document created by PDFKit."""
    work = area / "limits"
    work.mkdir()
    files = check_sources()
    locked = work / "锁定.pdf"
    source = """
import PDFKit
let input = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
guard let document = PDFDocument(url: input),
      document.write(to: output, withOptions: [.ownerPasswordOption: UUID().uuidString,
                                                .userPasswordOption: UUID().uuidString]),
      PDFDocument(url: output)?.isLocked == true else { exit(1) }
"""
    made = subprocess.run(["/usr/bin/xcrun", "swift", "-", str(files[0]), str(locked)],
                          input=source, text=True, capture_output=True, timeout=120)
    assert made.returncode == 0 and locked.is_file(), made.stderr[-600:]
    long_doc = work / "长文.txt"
    long_doc.write_text("合成资料。" * 406000, encoding="utf-8")
    tail = work / "第13件.csv"
    tail.write_text("供应商,总价\n验收十三,11080", encoding="utf-8")
    inputs = [dict(path=str(f), userSelected=True) for f in files + [locked, long_doc, tail]]
    query = dict(op="materials", workspace=str(work), attachments=inputs)
    docs = request(bridge, area, query)[-1]["materials"]
    assert len(docs) == 13 and all(item["state"] == "ready" for item in docs[:10])
    assert docs[10]["state"] == "failed" and any("加密" in s or "解锁" in s for s in docs[10]["notes"])
    assert docs[11]["state"] == "partial" and docs[11]["incomplete"]
    assert docs[12]["state"] == "ready" and "11080" in docs[12]["preview"]
    start = docs[11]["included"]
    assert 0 < start < 96000
    part = dict(inputs[11], offset=start, digest=docs[11]["digest"])
    resumed = request(bridge, area, dict(query, attachments=[part]))[-1]["materials"][0]
    assert resumed["offset"] == start and resumed["included"] == 96000
    check_sources()
    print(f"PASS encrypted PDF rejected, long text marked partial, resume at {start}, CSV #13 = 11080", flush=True)


def office(bridge, area):
    """Use a new workspace for each run and inspect the OOXML outside the engine."""
    for grouped in (False, True):
        for word in (True, False):
            label = ("group" if grouped else "direct") + ("-docx" if word else "-xlsx")
            work = area / label
            work.mkdir()
            spec = dict(provider="local", tools="inherit", temperature=0,
                        capabilities=dict(mode="background", denied=["run_command","mac_ui","mac_app","web_page"]))
            goal = dict(format="文稿" if word else "表格", folder="验收成果")
            ask = "一份两条安排的文稿" if word else "包含日期和事项两列的表格"
            data = dict(op="run", workspace=str(work), localUrl="http://127.0.0.1:12346/v1", settings=spec,
                        checkpointID=str(uuid.uuid4()), commandPolicy="always", goal=goal,
                        prompt=f"两日工作安排，周一整理资料，周二复核。请按我选择的交付要求生成{ask}，完成后只回复文件名。")
            if grouped:
                members = [dict(id=key, name=name, role=role, settings=spec) for key, name, role in [
                    ("host", "主理人", "负责分工"), ("builder", "资料员", "整理信息和制作表格"),
                    ("reviewer", "评审员", "只检查来源与漏项")]]
                data["group"] = dict(mode="smart", title="桌面验收组", members=members, live=True,
                                     workspaceTools=True, executor="builder", rules=dict(localOnly=True))
                goal["owner"] = "builder"
            events = request(bridge, area, data)
            assert events[-1]["kind"] == ("done" if grouped else "answer"), label
            writes = [e for e in events if e["kind"] == "tool"
                      and e.get("name") in {"write_file","edit_file","export_result"}]
            assert len(writes) == 1 and writes[0].get("ok") and writes[0]["name"] == "export_result", label
            assert any(e["kind"] == "resultInfo" and "已核实" in e.get("text","") for e in events), label
            outputs = [p for p in work.rglob("*") if p.is_file()]
            assert len(outputs) == 1, label
            output = outputs[0]
            assert output.resolve().parent == work / goal["folder"] and not output.is_symlink(), label
            assert output.suffix.lower() == (".docx" if word else ".xlsx"), label
            with zipfile.ZipFile(output) as z:
                assert z.testzip() is None
                root = ET.fromstring(z.read("word/document.xml" if word else "xl/worksheets/sheet1.xml"))
            if word:
                rows = root.findall(".//{*}p")
            else:
                rows = root.findall(".//{*}sheetData/{*}row")
                assert len(rows) == 3 and all(len(r.findall("{*}c")) == 2 for r in rows), label
                assert not root.findall(".//{*}f"), label
            texts = ["".join(r.itertext()).replace("星期", "周") for r in rows]
            for day, action in [("周一", "整理"), ("周二", "复核")]:
                assert any(day in s and action in s for s in texts), (label, day, action)
            print("PASS", label, "one verified file, both days and tasks match", flush=True)


def exercise(bridge, area, use_model):
    work = area / "workspace"
    work.mkdir()
    inputs = [dict(path=str(f),userSelected=True) for f in check_sources()]
    data = dict(workspace=str(work),attachments=inputs)
    start = time.monotonic()
    receipt = request(bridge,area,dict(data,op="materials"))[-1]
    docs = receipt["materials"]
    assert len(docs)==10 and all(d["state"]=="ready" for d in docs)
    assert docs[9]["duplicate"]==3 and docs[7]["fields"]["price"]["location"]=="报价明细!D2"
    assert docs[6]["fields"]["price"]["location"]=="第 2 页"
    assert docs[3]["ocr"] and docs[3]["fields"]["days"]["value"]=="8"
    assert len(docs[3]["fields"]["days"]["rect"])==4
    check_export(SAMPLES / "成果/报价核对.xlsx")
    print(f"PASS 10 native receipts, 6 formats, OCR, page and cell anchors, saved workbook ({time.monotonic()-start:.1f}s)",flush=True)
    if not use_model:
        return
    cfg = dict(provider="local",tools="inherit",temperature=0,maxTokens=4096,
               capabilities=dict(mode="background",denied=["run_command","mac_ui","mac_app","web_page"]))
    members = [dict(id=key,name=name,role=role,settings=cfg) for key,name,role in [
        ("host","主持人","只按文件回执给出最终结论"),("builder","工程师","逐份登记，标注金额出处"),
        ("reviewer","评审员","核对关键数字与例外，避免重复执行")]]
    group = dict(title="本机报价验收",members=members,mode="smart",workspaceTools=True,executor="builder",live=True,
                 rules=dict(localOnly=True,parallelism=1,maxCalls=24))
    for item, entry in zip(inputs, docs):
        item["digest"] = entry["digest"]
    data.update(op="run",prompt=QUOTE,localUrl="http://127.0.0.1:12346/v1",settings=cfg,
                draftExtraction=receipt.get("text"),group=group,commandPolicy="always",checkpointID=str(uuid.uuid4()),
                goal=dict(format="逐份比价",owner="builder",maxDays=10,taxIncluded=True,folder="输出"))
    start = time.monotonic()
    events = request(bridge,area,data)
    proof = next(x for x in events if x["kind"]=="resultInfo")
    assert [d["id"] for d in proof["materials"] if d.get("inspect")] == [2,4,7,9,10]
    assert sum(x.get("name")=="export_materials" and x.get("ok") for x in events if x["kind"]=="tool") == 1
    # Private sessions finish with "answer"; a live group closes only after
    # distinct member replies, including the host's summary, and "done".
    roles = [(x.get("member"),x.get("phase")) for x in events if x["kind"]=="reply"]
    print("Replies", roles, flush=True)
    assert events[-1]["kind"]=="done" and ("builder","reply") in roles and ("reviewer","review") in roles
    answers = [x.get("text","") for x in events if x["kind"]=="reply" and x.get("phase")=="summary" and x.get("member")=="host"]
    assert answers and "11620" in answers[-1].replace(",","").replace("，","") and "星原" in answers[-1], "Missing verified winner in summary"
    outputs = list((work/"输出").glob("*.xlsx"))
    assert len(outputs)==1 and not outputs[0].is_symlink()
    check_export(outputs[0])
    check_sources()
    print(f"PASS real local team, 1 checked workbook, 5 exceptions, 10 unchanged originals ({time.monotonic()-start:.1f}s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app",type=Path,default=Path.home()/"Applications/本地助手.app")
    parser.add_argument("--qwen",action="store_true",help="Also run a live group turn via the local Qwen endpoint")
    parser.add_argument("--limits",action="store_true",help="Also verify 13 mixed files using the macOS Swift toolchain")
    parser.add_argument("--qwen-office",action="store_true",help="Also generate four files via local Qwen")
    args = parser.parse_args()
    if not __debug__:
        raise SystemExit("Run without -O to enable the acceptance checks")
    script = args.app.resolve() / "Contents/Resources/engine/bridge.py"
    if not script.is_file():
        raise SystemExit("Build the Mac app or use --app /path/to/本地助手.app")
    with TemporaryDirectory(prefix="local-agent-quotes-") as folder:
        root = Path(folder).resolve()
        exercise(script,root,args.qwen)
        if args.limits:
            limits(script,root)
        if args.qwen_office:
            office(script,root)
