"""Create office files without macros, formulas, downloads or external links."""
import csv
import io
import json
import re
import zipfile
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from xml.sax.saxutils import escape

from local_tools import MAX_FILE_BYTES, locked_parent, publish_bytes
from materials import cells, restricted
from tool_catalog import function

NS = "http://schemas.openxmlformats.org"
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
SS = NS + "/spreadsheetml/2006/main"
REL = NS + "/officeDocument/2006/relationships"
WORD = NS + "/wordprocessingml/2006/main"
PKG = NS + "/package/2006/relationships"
TEXT = {"type":"string"}
OUTPUT = function("export_result", "生成新文件，绝不覆盖。表格给 path (.xlsx 或 .csv)、headers、rows；文稿给 path (.docx 或 .md)、body。引用资料请加来源文件和位置列。工具返回实际路径。",
                  {"path":TEXT, "body":TEXT, "headers":{"type":"array","items":TEXT},
                   "rows":{"type":"array","items":{"type":"array","items":TEXT}}}, ["path"])
LEDGER = function("export_materials", "无需重复抄录。将本轮附件逐份核对并导出新表格。kind=inventory 导出文件、页数、缺项及摘录，quotes 核对中文报价、税费、到货天数和出处。天数或含税限制只按用户明确要求设置。失败项保留供核对。",
                  {"path":TEXT, "kind":{"type":"string","enum":["inventory","quotes"]},
                   "max_days":{"type":"integer","minimum":0,"maximum":36500}, "tax_included":{"type":"boolean"}},
                  ["path","kind"])


def xml(text):
    return escape(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(text)))


def write_package(parts, types, start):
    s = io.BytesIO()
    with zipfile.ZipFile(s, "w", zipfile.ZIP_DEFLATED) as z:
        overrides = ''.join(f'<Override PartName="/{k}" ContentType="application/vnd.openxmlformats-officedocument.{t}+xml"/>' for k,t in types.items())
        z.writestr("[Content_Types].xml", XML+f'<Types xmlns="{NS}/package/2006/content-types">'
                   f'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                   f'<Default Extension="xml" ContentType="application/xml"/>{overrides}</Types>')
        z.writestr("_rels/.rels", XML+f'<Relationships xmlns="{PKG}"><Relationship Id="rId1" Type="{REL}/officeDocument" Target="{start}"/></Relationships>')
        for name, part in parts.items():
            z.writestr(name, XML+part)
    return s.getvalue()


def word(body):
    paragraphs = []
    for ln in body.splitlines():
        m = re.match(r"^(#{1,3})\s+(.+)", ln)
        content = m[2] if m else ln
        style = f'<w:b/><w:sz w:val="{[0,36,30,26][len(m[1])]}"/>' if m else '<w:sz w:val="23"/>'
        paragraphs.append('<w:p><w:pPr><w:spacing w:after="140" w:line="330" w:lineRule="auto"/></w:pPr>'
                          f'<w:r><w:rPr>{style}</w:rPr><w:t xml:space="preserve">{xml(content)}</w:t></w:r></w:p>')
    name = "word/document.xml"
    return write_package({name:f'<w:document xmlns:w="{WORD}"><w:body>{"".join(paragraphs)}<w:sectPr/></w:body></w:document>'},
                         {name:"wordprocessingml.document.main"}, name)


def spreadsheet(matrix):
    rows = []
    for i, row in enumerate(matrix,1):
        parts = []
        for j, value in enumerate(row,1):
            addr = cells(j)+str(i)
            if i != 1 and re.fullmatch(r"(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?",value):
                parts.append(f'<c r="{addr}" t="n"><v>{value}</v></c>')
            else:
                parts.append(f'<c r="{addr}" t="inlineStr" s="{1 if i==1 else 0}"><is><t xml:space="preserve">{xml(value)}</t></is></c>')
        rows.append(f'<row r="{i}" ht="{26 if i==1 else 21}" customHeight="1">{"".join(parts)}</row>')
    cols = ''
    for i in range(len(matrix[0])):
        width = min(66,max(13,5+max(len(str(row[i]).encode('utf8'))*.78 for row in matrix)))
        cols += f'<col min="{i+1}" max="{i+1}" width="{width:.2f}" customWidth="1"/>'
    wb = f'<workbook xmlns="{SS}" xmlns:r="{REL}"><sheets><sheet name="成果" sheetId="1" r:id="rId1"/></sheets></workbook>'
    rel = f'<Relationships xmlns="{PKG}"><Relationship Id="rId1" Type="{REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{REL}/styles" Target="styles.xml"/></Relationships>'
    sheet = (f'<worksheet xmlns="{SS}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
             f'</sheetView></sheetViews><cols>{cols}</cols><sheetData>{"".join(rows)}</sheetData><autoFilter ref="A1:{cells(len(matrix[0]))}{len(matrix)}"/></worksheet>')
    styles = f'''<styleSheet xmlns="{SS}">
<fonts count="2"><font><sz val="11"/><name val="PingFang SC"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="PingFang SC"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2D3545"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'''
    return write_package({"xl/workbook.xml":wb,"xl/_rels/workbook.xml.rels":rel,"xl/worksheets/sheet1.xml":sheet,"xl/styles.xml":styles},
                         {"xl/workbook.xml":"spreadsheetml.sheet.main","xl/worksheets/sheet1.xml":"spreadsheetml.worksheet","xl/styles.xml":"spreadsheetml.styles"},"xl/workbook.xml")


def render(filename, headers=None, rows=None, body=None):
    ext = Path(filename).suffix.lower()
    if ext in (".md",".docx"):
        if not isinstance(body,str) or not body.strip() or len(body.encode()) > MAX_FILE_BYTES:
            raise ValueError("文稿需要正文，限 2 MiB")
        return word(body) if ext==".docx" else body.encode()
    if ext not in (".xlsx",".csv") or not headers or not rows:
        raise ValueError("表格需要 .xlsx 或 .csv 后缀、标题和数据行")
    if len(headers)>128 or len(rows)>10000 or any(len(row)!=len(headers) for row in rows):
        raise ValueError("每行必须与标题列数一致，最多 128 列、10000 行")
    matrix = [headers] + rows
    if any(len(str(x))>32000 for r in matrix for x in r) or sum(len(str(x)) for r in matrix for x in r)>MAX_FILE_BYTES:
        raise ValueError("表格太长，请拆分后导出")
    if ext == ".xlsx":
        return spreadsheet(matrix)
    o = io.StringIO()
    w = csv.writer(o)
    for row in matrix:
        # Do not turn untrusted supplier/file names into spreadsheet formulas.
        w.writerow(["'"+v if re.match(r"^\s*[=+@\-]", v) else v for v in row])
    return o.getvalue().encode("utf-8-sig")


def export(tools, path, **data):
    dest = tools.path(path)
    if restricted(dest):
        raise ValueError("此目录不可写入")
    payload = render(path, **data)
    if len(payload)>MAX_FILE_BYTES:
        raise ValueError("导出超过 2 MiB，请拆分表格")
    recorder, created = tools.checkpoint_recorder, {}
    with (recorder.locked(write_target=dest) if recorder else nullcontext()), locked_parent(tools.workspace, dest,created=created) as parent:
        with (recorder.record(dest,parent,None,payload,0o600,created) if recorder else nullcontext()):
            n = publish_bytes(parent,dest.name,payload,create=True)
    return dict(path=str(dest.relative_to(tools.workspace)),bytes_written=n,rows=len(data.get("rows") or []))


def inventory(materials):
    return ["文件","读取状态","页数","工作表","重复来源","提示","摘录"], [
        [e["name"], {"ready":"已读","partial":"部分读取","failed":"未读"}[e["state"]],
         str(e.get("pages") or ""), "、".join(e.get("sheets",[])),str(e.get("duplicate","")),
         "、".join(e["notes"]),e.get("preview","")] for e in materials.entries]


FIELDS = {
    "name":r"供应商(?:名称)?|公司名称|报价单位|供货商|厂商",
    "code":r"报价(?:单)?(?:号|编号)|单据编号|单号",
    "price":r"(?:含税)?(?:总价(?:格)?|报价总额|金额合计|合计金额|总金额|价税合计)(?:[（(]元[）)])?",
    "tax":r"税费|税项|是否含税|含税情况",
    "days":r"(?:到货|交货|交付)(?:天数|期|时间)|交期|工期"
}


def quote_fields(rows):
    values, headers = {}, {}
    def put(k, v, loc, row):
        v = v.strip()
        if not v:
            return
        if k in values:
            previous = values[k]
            if previous["value"] != v:
                previous["ambiguous"] = True
            if row.get("review"):
                previous["review"] = True
            return
        values[k] = {"value":v, "location":loc, "rect":row.get("rect"),"review":row.get("review",False)}
    for row in rows:
        label = row["label"]
        for i, s in enumerate(row["text"].splitlines(), 1):
            s = s.strip()
            locus = f"第 {i} 行" if label=="正文" else label
            if re.match(r"^[A-Z]+\d*=",s):
                sheet = label.rpartition("!")[0]
                pairs = s.split("\t")
                # Notes and merged captions below a table often occupy column A alone.
                # They are not a new record. Multiple data records remain ambiguous.
                if len(pairs) < 2:
                    continue
                for pair in pairs:
                    address,_,v = pair.partition("=")
                    col = re.sub(r"\d+$","",address)
                    match = next((k for k,pattern in FIELDS.items() if re.fullmatch(pattern,v.strip())),None)
                    if match:
                        headers[sheet,col] = match, match=="price" and v.strip().startswith("含税")
                    elif (sheet,col) in headers:
                        ref = sheet+"!"+address if sheet else col+''.join(c for c in label if c.isdigit())
                        field, tax_included = headers[sheet,col]
                        put(field,v,ref,row)
                        if tax_included and v.strip():
                            put("tax","含税",ref,row)
                continue
            for k,pattern in FIELDS.items():
                m = re.fullmatch(r"(?:"+pattern+r")(?:\s*[：:=]\s*|\s+)(.+)",s)
                if m:
                    put(k,m[1],locus,row)
                    if k=="price" and s.startswith("含税"):
                        put("tax","含税",locus,row)
            if "code" not in values and re.fullmatch(r"[A-Za-z]{1,12}[-_]\d{2,20}",s):
                put("code",s,locus,row)
    return values


def normalize_price(value):
    """Strip only a currency prefix, suffix and valid thousands separators."""
    matched = re.fullmatch(
        r"[￥¥]?\s*((?:0|[1-9][0-9]{0,11}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,3})(?:\.[0-9]{1,4})?)\s*元?",
        value.strip().replace("，",","))
    return matched[1].replace(",","") if matched else None


def compare(materials, max_days=None, tax_included=False):
    from decimal import Decimal
    fields = [quote_fields(materials.docs[i][1]) if i in materials.docs else {} for i in range(1,len(materials.entries)+1)]
    keys, out, eligible, ambiguous = {}, [], [], False
    conflicts, uncertain = set(), set()
    # Preflight *all* occurrences: A, B, A for one number is a conflict, not a duplicate.
    signatures = {}
    for f in fields:
        code = f.get("code",{}).get("value","").casefold()
        entry = tuple(f.get(k,{}).get("value","") for k in ("name","price","tax","days"))
        if code and signatures.setdefault(code,entry) != entry:
            conflicts.add(code)
    for info,f in zip(materials.entries,fields):
        name,code,price,tax,days = (f.get(k,{}).get("value","") for k in ("name","code","price","tax","days"))
        amount = normalize_price(price)
        duration = re.sub(r"\s*天$","",days)
        status = ""
        identifier = code.casefold()
        prior = keys.get(identifier) if code else None
        if identifier in conflicts:
            status, ambiguous = "同号不同内容，需核对", True
        elif info["state"]=="failed":
            status, ambiguous = "未读取", True
        elif info.get("incomplete") or any(v.get("ambiguous") for v in f.values()):
            status, ambiguous = "内容不完整或多个报价，待核实", True
        elif info.get("duplicate") or prior:
            status = f"重复第 {info.get('duplicate') or prior} 份"
        elif not code or not name or amount is None:
            status, ambiguous = "缺少编号、供应商或明确总价", True
        elif tax_included and tax not in ("含税","是","已含税","含增值税"):
            status = "不含税" if tax in ("不含税","否","未含税") else "税费待核实"
        elif max_days is not None and not re.fullmatch(r"0|[1-9][0-9]{0,4}",duration):
            status, ambiguous = "交期待核实", True
        elif max_days is not None and int(duration)>max_days:
            status = f"超出 {max_days} 天"
        else:
            status = "符合"
            eligible.append((Decimal(amount),len(out)))
        if identifier and not prior:
            keys[identifier] = info["id"]
        if info.get("ocr") and any(v.get("review") for v in f.values()):
            uncertain.add(len(out))
        out.append([info["name"],name,code,amount if amount is not None else price,tax,duration,f.get("price",{}).get("location",""),
                    "请对照原图核实" if info.get("ocr") else "",status])
    best = min((v for v,_ in eligible),default=None)
    uncertain_best = any(price == best and index in uncertain for price,index in eligible)
    for price,index in eligible:
        if price==best:
            if uncertain_best:
                out[index][-1] = "识别值最低，先核对原图"
            else:
                out[index][-1] = "已读中最低，仍有缺项" if ambiguous else "符合且最低"
    return ["文件","供应商","报价号","总价（元）","税费","到货天数","金额出处","识别提示","核对结果"],out


def attach_fields(bundle):
    for entry in bundle.entries:
        if entry["id"] in bundle.docs and not entry["name"].endswith("/"):
            values = quote_fields(bundle.docs[entry["id"]][1])
            if "price" in values:
                entry["fields"] = {key:{**val,"value":val["value"][:128]} for key,val in values.items()}


def _table_sources(bundle):
    """One spreadsheet row per source, without renumbering the attachment ledger."""
    if not bundle.folder_docs:
        return bundle
    ledger = SimpleNamespace(entries=[], docs={})
    seen = {}
    for entry in bundle.entries:
        parent = entry["id"]
        children = bundle.folder_docs.get(parent)
        if not children:
            doc = bundle.docs.get(parent)
            children = [(entry["name"], entry, doc[1] if doc else [], doc[2] if doc else "")]
        for name, meta, rows, text in children:
            index = len(ledger.entries) + 1
            info = dict(meta, id=index, parent=parent, name=entry["name"] + name if meta is not entry else name)
            info.pop("duplicate", None)
            if info.get("digest"):
                prior = seen.setdefault(info["digest"], index)
                if prior != index:
                    info["duplicate"] = prior
            ledger.entries.append(info)
            if rows:
                ledger.docs[index] = (info["name"], rows, text)
    return ledger


def export_materials(tools, path, kind, max_days=None, tax_included=False):
    data = tools.materials
    if kind not in ("inventory","quotes") or not data.docs:
        raise ValueError("请选择本轮已附加的资料")
    data = _table_sources(data)
    headers, rows = (compare(data,max_days,tax_included) if kind=="quotes" else inventory(data))
    result = export(tools,path,headers=headers,rows=rows)
    if kind=="quotes":
        result["results"] = [dict(zip(headers,row)) for row in rows]
        if data is not tools.materials:
            result["source_ids"] = [e["parent"] for e in data.entries]
    return result


def validate_delivery(goal, recorder):
    """Confirm a new Office file in the selected directory, without rewriting a user's edits."""
    if not isinstance(goal,dict) or goal.get("format") not in ("逐份比价","文件清单","表格","文稿"):
        return []
    from checkpoints import _read, _digest
    from materials import extract
    suffix = ".docx" if goal["format"]=="文稿" else ".xlsx"
    folder = Path(goal.get("folder","").strip())
    verified = []
    if recorder is not None and recorder.files:
        with recorder.locked():
            for path, entry in recorder.files.items():
                relative = Path(path)
                if entry["action"]!="created" or relative.suffix.lower()!=suffix or not relative.is_relative_to(folder):
                    continue
                try:
                    target = recorder._target(path)
                    with locked_parent(recorder.workspace,target) as parent:
                        raw = _read(parent,target.name)
                    if _digest(raw)!=entry["sha256_after"] or not raw.startswith(b"PK"):
                        continue
                    # Parsing the exact bytes prevents a renamed text file counting as Office.
                    _, lines, _ = extract(target,raw)
                    if lines:
                        verified.append(path)
                except (OSError, ValueError, RuntimeError, OverflowError):
                    continue
    if not verified:
        where = "工作目录" if str(folder)=="." else "“"+str(folder)+"”"
        raise ValueError(f"未核实{where}中新建且可读的 {suffix} 文件。本轮未确认交付。请先查看执行记录和现有文件，再决定是否重试。")
    return verified


def goal_context(goal):
    """Keep delivery instructions separate from attachments and mention routing."""
    if not goal:
        return ""
    if isinstance(goal,str):
        goal = {"requirement":goal}
    if not isinstance(goal,dict):
        raise ValueError("交付要求格式无效")
    folder = goal.get("folder","").strip()
    if folder and (Path(folder).is_absolute() or ".." in Path(folder).parts or restricted(Path(folder))):
        raise ValueError("请选择工作目录内的输出子目录")
    parts = [s.strip() for s in (goal.get("requirement","")[:500],goal.get("criteria","")[:1200]) if s.strip()]
    kind = goal.get("format")
    if kind in ("表格","文稿"):
        parts.append("使用 export_result 创建新的 "+("XLSX 表格" if kind=="表格" else "DOCX 文稿"))
    if folder:
        parts.append("输出子目录为 "+folder)
    parts.append("交付时对照目标、验收要求和实际工具回执。若已提供来源文件，标明文件和位置。不额外要求与任务无关的资料。禁止覆盖原件或旧成果。")
    return "\n[本轮用户交付要求]\n"+"\n".join(parts)


def local_table(goal,tools,settings):
    """An explicit local ledger uses deterministic field locations, even if the model guesses."""
    from member_access import member_tools
    from datetime import datetime
    if (settings or {}).get("tools","inherit")!="inherit":
        raise ValueError("负责成员没有写入权限，无法生成表格，请到编队检查")
    actor = member_tools(tools, settings)
    if "export_materials" not in actor.definitions or not hasattr(actor,"materials"):
        raise ValueError("没有可整理的附件，或本成员禁止生成附件表格")
    days = goal.get("maxDays")
    if days is not None and (type(days) is not int or not 0<=days<=36500):
        raise ValueError("到货天数须为 0 到 36500 的整数")
    quoted = goal["format"]=="逐份比价"
    folder = goal.get("folder","").strip()
    filename = ("报价核对" if quoted else "文件清单") + datetime.now().strftime("-%Y%m%d-%H%M%S-%f.xlsx")
    args = dict(path=str(Path(folder)/filename),kind="quotes" if quoted else "inventory")
    if quoted:
        args["tax_included"] = goal.get("taxIncluded") is True
        if days is not None:
            args["max_days"] = days
    result = actor.call("export_materials",args)
    if not result["ok"]:
        raise ValueError(result.get("error","新表生成失败"))
    status = f'{result["rows"]} 份文件已登记'
    if quoted:
        rows = result["results"]
        best = [row for row in rows if row["核对结果"]=="符合且最低"]
        pool = [row for row in rows if row["核对结果"].startswith("符合")]
        if best:
            status += f" · {len(pool)} 份符合"
            for row in best[:4]:
                status += " · "+row["供应商"]+" "+row["总价（元）"]+" 元（"+row["金额出处"]+"）"
        else:
            status += " · 目前无法确认最低价，请核实缺项或筛选条件"
        images = [str(i) for i,row in enumerate(rows,1) if row["识别提示"]]
        if images:
            status += " · 请核对第 " + "、".join(images[:4]) + (" 等" if len(images)>4 else "") + " 份原图"
        missing = [str(i) for i,row in enumerate(rows,1) if row["核对结果"] == "未读取"]
        if missing:
            status += " · 未读第 " + "、".join(missing[:6]) + (" 等" if len(missing)>6 else "") + " 份"
    return args,result,status
