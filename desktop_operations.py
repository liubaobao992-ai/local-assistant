"""Local, explicitly user-initiated inspections and edits. Not exposed to models."""
from pathlib import Path
import csv
import difflib
import io
import re
import uuid
import zipfile

from checkpoints import CheckpointRecorder, _current, _digest, _expected, _read
from deliverables import xml
from materials import extract, request_path, snapshot, restricted
from local_tools import MAX_FILE_BYTES, locked_parent, publish_bytes


def review_change(workspace, key, path):
    rec = CheckpointRecorder(workspace, key)
    with rec.locked():
        row = rec.files.get(path)
        if not row:
            raise ValueError("不在本轮改动内")
        target = rec._target(path)
        before = rec._backup(row)
        try:
            with locked_parent(rec.workspace, target) as fd:
                current = _current(fd, target.name)
                after = _read(fd, target.name) if current and current[0] else None
        except FileNotFoundError:
            current = after = None
        diff = ""
        if after is not None or before is not None:
            try:
                a = (before or b"").decode("utf-8").splitlines(keepends=True)
                b = (after or b"").decode("utf-8").splitlines(keepends=True)
                if len(a)+len(b) < 12000:
                    diff = "".join(difflib.unified_diff(a, b, fromfile="改动前", tofile="当前文件"))[:20000]
                else:
                    diff = "文件较长，请对照原文件检查。"
            except UnicodeError:
                diff = "二进制或 Office 文件。请使用预览查看当前版本。"
        return dict(path=path, changed=current != _expected(row), missing=current is None, diff=diff,
                    confirmation=_digest(repr(current).encode()) if not current or current[0] else "")


def evidence(file, expected, page, query):
    raw = snapshot(file)
    digest = _digest(raw)
    if expected and expected != digest:
        return {"changed": True, "digest": digest, "rows": [], "pages": 0}
    meta, lines, text = extract(file, raw,structured=True)
    if len(lines) == 1 and lines[0]["label"] == "正文":
        lines = [{"text": x, "label": f"第 {i} 行"} for i,x in enumerate(text.splitlines(), 1)]
    if query:
        folded = query.casefold()
        lines = [line for line in lines if folded in (line["text"]+" "+line["label"]).casefold()]
    if type(page) is not int or page < 0:
        raise ValueError("页码无效")
    rows = []
    for row in lines[page*80:(page+1)*80]:
        shown = row["text"]
        if len(shown) > 4000:
            shown = shown[:4000] + "…（请在原件中查看完整内容）"
        if "cells" in row:
            # Cap the preview transport independently of the full extraction.
            row = {**row,"cells":{k:v[:4000] for k,v in list(row["cells"].items())[:256]}}
        rows.append({**row,"text":shown})
    return dict(changed=False,digest=digest,rows=rows,pages=(len(lines)+79)//80,notes=meta["notes"])


def revised_bytes(raw, file, location, original, new):
    """Only alter one selected text range / value, never flatten the rest of a document."""
    if not original or not isinstance(new,str) or not original.strip() or original == new or len(new)>64000:
        raise ValueError("请选择要替换的原文，并输入不同的内容")
    suffix = file.suffix.lower()
    if suffix in (".txt", ".md", ".json", ".py", ".swift", ".html", ".css", ".js", ".ts", ".xml", ".yaml"):
        text = raw.decode("utf-8")
        if text.count(original) != 1:
            raise ValueError("原文已变化或不唯一，请多选一段上下文")
        return text.replace(original,new,1).encode("utf-8")
    if suffix in (".csv",".xlsx"):
        ref = re.fullmatch(r"([A-Z]{1,3})([1-9][0-9]{0,6})",location.upper().strip())
        if not ref:
            raise ValueError("请选择单元格，例如 D2")
        if suffix == ".csv":
            index = 0
            for ch in ref[1]:
                index = index*26+ord(ch)-64
            rows = list(csv.reader(io.StringIO(raw.decode("utf-8-sig"),newline="")))
            i,j = int(ref[2])-1,index-1
            if i>=len(rows) or j>=len(rows[i]) or rows[i][j]!=original:
                raise ValueError("单元格原值已变化或位置不匹配")
            rows[i][j] = "'"+new if re.match(r"^\s*[+=@-]",new) else new
            buf = io.StringIO()
            csv.writer(buf).writerows(rows)
            return buf.getvalue().encode("utf-8-sig")
    if suffix not in (".docx", ".xlsx"):
        raise ValueError("此格式暂不支持局部另存，请在原应用中编辑副本")
    output = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(raw)) as src, zipfile.ZipFile(output,"w") as dest:
        if len(src.namelist())>150 or sum(x.file_size for x in src.infolist())>16*1024**2:
            raise ValueError("文件过大，请使用原应用另存")
        target = "xl/worksheets/sheet1.xml" if suffix==".xlsx" else "word/document.xml"
        if target not in src.namelist() or src.namelist().count(target)!=1:
            raise ValueError("未找到可编辑的正文")
        if suffix==".xlsx" and sum(n.startswith("xl/worksheets/sheet") for n in src.namelist()) != 1:
            raise ValueError("请选择本机导出的单工作表文件")
        for item in src.infolist():
            data = src.read(item)
            if item.filename==target:
                text = data.decode("utf8")
                if suffix==".docx":
                    matches = [m for m in re.finditer(r"<w:t(?: [^<>]*)?>([^<>]*)</w:t>",text) if xml(original) in m[1]]
                    if len(matches)!=1 or matches[0][1].count(xml(original))!=1:
                        raise ValueError("请在同一段中选择唯一的原文")
                    hit = matches[0]
                    text = text[:hit.start(1)] + hit[1].replace(xml(original),xml(new),1) + text[hit.end(1):]
                else:
                    hits = list(re.finditer(r'<c r="'+ref[0]+r'"[^>]*>(.*?)</c>',text,re.S))
                    if len(hits)!=1 or "<f" in hits[0][1] or not re.fullmatch(
                            r"(?:<v>"+re.escape(xml(original))+r"</v>|<is><t[^>]*>"+re.escape(xml(original))+r"</t></is>)",hits[0][1]):
                        raise ValueError("仅可修改本机生成表格的普通单元格，请核对原值")
                    hit = hits[0]
                    if re.fullmatch(r"(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?", new) and ref[2]!="1":
                        cell = f'<c r="{ref[0]}" t="n"><v>{new}</v></c>'
                    else:
                        style = 1 if ref[2]=="1" else 0
                        cell = f'<c r="{ref[0]}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{xml(new)}</t></is></c>'
                    text = text[:hit.start()] + cell + text[hit.end():]
                data = text.encode("utf8")
            dest.writestr(item,data)
    return output.getvalue()


def save_edition(root, request):
    relative = request["path"]
    file = root/relative
    if not relative or Path(relative).is_absolute() or ".." in Path(relative).parts or file.resolve()!=file or restricted(file):
        raise ValueError("请在原工作目录内选择成果")
    with locked_parent(root,file) as fd:
        raw = _read(fd,file.name)
        if _digest(raw)!=request.get("digest"):
            raise ValueError("文件已发生变化，请重新打开预览后再编辑")
        payload = revised_bytes(raw,file,request.get("location",""),request["original"],request["new"])
        if len(payload)>MAX_FILE_BYTES:
            raise ValueError("修订后超过 2 MiB，请在原应用另存")
        if _digest(_read(fd,file.name))!=_digest(raw):
            raise ValueError("编辑期间原文件发生了变化")
        name = f"{file.stem[:48]}-修订-{uuid.uuid4().hex[:8]}{file.suffix}"
        publish_bytes(fd,name,payload,mode=0o600,create=True)
        return {"path":str(file.with_name(name).relative_to(root)),"action":"revision","bytes":len(payload)}


def local_operation(request):
    workspace = Path(request["workspace"]).expanduser().resolve(strict=True)
    if request["op"]=="reviewChange":
        return review_change(workspace,request["id"],request["path"])
    if request["op"]=="evidence":
        file = request_path(request["item"],workspace)
        return evidence(file,request["item"].get("digest"),request.get("page",0),request.get("query","").strip()[:256])
    if request["op"]=="saveEdition":
        return save_edition(workspace,request)
    raise ValueError("无法识别的操作")
