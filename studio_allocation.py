"""Exact integer packing for an explicitly approved, unconstrained mixed inventory.

Each counted object consumes one slot. Mixing must be explicitly allowed.
A non-match leaves the original plan alone, including any custom instructions.
"""
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
import re
import unicodedata


@dataclass(frozen=True)
class Allocation:
    items: tuple
    box: str
    unit: str
    capacity: int
    duties: tuple
    bound: str

    @property
    def total(self):
        return sum(count for _,count in self.items)

    @property
    def minimum(self):
        return (self.total+self.capacity-1)//self.capacity


# Only a short standalone inventory followed by three explicit requests.
# Whole clauses must match. Do not silently drop qualifiers, instructions or
# extra constraints, or treat an example in a larger prompt as the inventory.
_BOX = r"(?:抽屉|格|层|盒|箱|筐|袋|篮|柜|桶|包)"
_UNIT = r"[本册支枝张件个块枚条只包卷瓶袋套颗盒台双份罐片根]"
_INTRO = re.compile(r"(?:(?:我(?:想要|打算|想|要|准备)?|请帮我|帮我)?(?:整理|收拾|收纳|打包|分装)"
                    r"(?:(?:家里|店里|教室里|仓库里|办公室里|自己的)的?)?[\u4e00-\u9fff]{0,7}|搬家(?:要)?装箱)")
_ITEM = re.compile(rf"([A-Za-z\u4e00-\u9fff]{{1,10}}?)(?:有|为)?([1-9][0-9]{{0,4}})({_UNIT})")
_CAP = re.compile(rf"每(?:个|一)?({_BOX})(?:最多|至多|不超过|上限)(?:能|可以)?(?:放|装|摆|容纳)?([1-9][0-9]{{0,4}})({_UNIT})")
_EXCLUDE = re.compile(r"不|别|除|各|按|每|要先|先放|排序|指定|只放|只装|分开|分区|优先|混合|至少|最多|最少|至多|不得|"
                      r"以上|以下|大约|约|有余|可能|剩余|合计|一共|总数|总计|总共|共计|另外|预留|多余|任选|示例|例如|只要|限制")
_COUNT = r"(?:计算|算|核算|测算)(?:出|一下|下)?最少(?:需要用|需要|用|要)?几(?:个)?"
_PLACE = r"(?:安排|列出|规划|写出|说明)(?:一下)?每(?:个)?"
_LABEL = r"(?:给|为)每(?:个)?"


def _app_visuals_note():
    # This is the single stock hint appended by the pinned desktop host.
    # It is irrelevant to a plain text calculation. Any additional instructions
    # (even a suffix) fall through to the user's original model path.
    skill = Path(__file__).resolve().parents[1]/"native-chat-visuals/skills/orca-chat-visuals/SKILL.md"
    return ("## Inline visuals\n\nOrca can show a chart, diagram, table, report or mockup inline in this "
            f"chat as an HTML page. When a visual would help, read {skill} first and follow it.")


def _questions(box):
    return (_COUNT+box, _PLACE+box+r"(?:(?:放|装|摆)哪些[\u4e00-\u9fff]{0,5}|的?分配(?:方案|清单|结果)?)",
            _LABEL+box+r"(?:写|做|拟)(?:一个|一张|个|张)?标签")


def parse_plan(text):
    if not isinstance(text,str) or not 1<=len(text)<=512:
        return None
    value=re.sub(r"[ \t]+","",unicodedata.normalize("NFKC",text))
    parts=re.split(r"[,、。;:!?？\n\r]+",value.strip("。!? \t\r\n"))
    if not 7<=len(parts)<=18:
        return None
    if _INTRO.fullmatch(parts[0]):
        if _EXCLUDE.search(parts.pop(0)):
            return None
    if parts[-4] not in ("可以混装","允许混装","可混装","可以混放","允许混放","可混放","可以混合放置","允许混合装箱"):
        return None
    match=_CAP.fullmatch(parts[-5])
    if not match:
        return None
    box,size,unit=match.groups()
    patterns=_questions(box)
    duties=[]
    for i,clause in enumerate(parts[-3:]):
        prefix=r"(?:请)?(?:帮我|替我|给我)?(?:先)?" if not i else r"(?:再|然后|并|最后|还要)?"
        action=re.fullmatch(prefix+"("+patterns[i]+")",clause)
        if not action:
            return None
        if i==1 and "哪些" in clause and _EXCLUDE.search(clause.partition("哪些")[2]):
            return None
        duties.append(action[1])
    items={}
    for i,clause in enumerate(parts[:-5]):
        if not i:
            clause=re.sub(r"^(?:我有|现有|有)","",clause)
        item=_ITEM.fullmatch(clause)
        if not item or item[3]!=unit:
            return None
        name=item[1]
        if (name.casefold() in {s.casefold() for s in items} or _EXCLUDE.search(name) or
                re.search(r"^(?:共|总|另|请|多|少|为|有|需|其余)|[有共近约超至加减为含等]$",name)):
            return None
        items[name]=int(item[2])
    plan=Allocation(tuple(items.items()),box,unit,int(size),tuple(duties),parts[-5])
    if not 2<=len(items)<=12 or plan.minimum>24:
        return None
    return plan


def pack(plan):
    """Fill contiguous slots in input order. The last bin can be partial."""
    rows=[]
    free=0
    for name,count in plan.items:
        while count:
            if not free:
                rows.append([])
                free=plan.capacity
            taken=min(count,free)
            rows[-1].append((name,taken))
            count-=taken
            free-=taken
    return rows


def verify(plan,rows):
    """Check counts by category as well as the capacity and lower bound."""
    if len(rows)!=plan.minimum:
        return False
    actual=Counter()
    for row in rows:
        if not row or any(type(n) is not int or n<=0 for _,n in row):
            return False
        if sum(n for _,n in row)>plan.capacity:
            return False
        for name,count in row:
            actual[name]+=count
    return actual==dict(plan.items)


def _standard_steps(steps,plan):
    # Restrict the fast path to the default three duties. An edited instruction
    # such as "put these first" requires the full, user-approved model path.
    if not isinstance(steps,list) or len(steps)!=3:
        return False
    count,place,label=plan.duties
    # Keep the single editorial change made by InstantPlan.taskLead for
    # colloquial classifiers ("给每盒写个标签" -> "为每盒写一个标签").
    label=re.sub(r"^给(每个?\w{1,2})(拟|写|做)(个|张)标签$",r"为\1\2一\3标签",label)
    limit="，遵守"+plan.bound+"的限制" if len(plan.bound)<=15 else ""
    rules=(
        ("数据分析员",count+"，列出算式和单位，说明结果如何满足限制。"),
        ("分配规划员",place+"，按容量和分类条件列出各处的分配结果，核对总量"+limit+"。"),
        ("标识编辑",label+"，每项用简短文字标清内容，让相邻项容易区分，汇总并交付全部成果。"))
    return all(isinstance(step,dict) and step.get("name")==name and
               step.get("role")==role
               for step,(name,role) in zip(steps,rules))


def allocation_steps(request):
    """Return the actual three step outputs or None. No model, IO or permissions."""
    spec=request.get("delivery") or {}
    intent=request.get("confirmedPlan") or {}
    if (not isinstance(spec,dict) or not isinstance(intent,dict) or intent.get("requirement")!="" or
            spec.get("kind")!="task" or not spec.get("task") or
            spec.get("task")!=request.get("prompt") or not spec.get("collaboration") or
            any(spec.get(k) for k in ("workflow","output","sheetPreview")) or
            any(request.get(k) for k in ("attachments","studioPastes","group","deliverySteps","deliveryResults",
                                         "context","history"))):
        return None
    instructions=request.get("studioInstructions")
    if instructions and (not isinstance(instructions,str) or instructions.strip()!=_app_visuals_note()):
        return None
    plan=parse_plan(spec["task"])
    if not plan or not _standard_steps(intent.get("steps"),plan):
        return None
    rows=pack(plan)
    if not verify(plan,rows):
        raise ValueError("分配未通过数量和容量核对，请检查物品数量和每处上限。")
    unit,box=plan.unit,plan.box
    calculation=" + ".join(str(n) for _,n in plan.items)
    first=(f"{calculation} = {plan.total} {unit}。每{box}最多 {plan.capacity} {unit}，"
           f"最少需要 {plan.minimum} {box}。")
    allocation=[]
    labels=[]
    for i,row in enumerate(rows,1):
        line="、".join(f"{name} {count} {unit}" for name,count in row)
        total=sum(n for _,n in row)
        suffix=f"（共 {total} {unit}）" if len(row)>1 else ""
        allocation.append(f"- 第 {i} {box}　{line}{suffix}")
        labels.append(f"- 第 {i} {box} · "+" / ".join(name for name,_ in row))
    second="\n".join(allocation)
    final=("### 本机核算\n\n"+first+"\n\n### 每"+box+"分配\n\n"+second+
           "\n\n### 标签\n\n"+"\n".join(labels))
    return first,second,final

