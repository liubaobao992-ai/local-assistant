"""Verified packing applies only to a fully specified, approved text task."""
from dataclasses import replace
import random
import re
import tempfile
from unittest import TestCase
from unittest.mock import patch

import studio_delivery as engine
from studio_allocation import _app_visuals_note, allocation_steps, parse_plan, pack, verify


def request(intro="我想整理家里的书架。", items="小说有32本，科普18本，漫画10本", unit="本", box="格", size=15,
            verb="放", obj="书", mix="允许混放"):
    cap=f"每{box}最多{verb}{size}{unit}"
    first=f"算出最少用几{box}"
    second=f"安排每{box}{verb}哪些{obj}"
    third=f"给每{box}写一张标签"
    text=f"{intro}{items}。{cap}，{mix}。帮我{first}，{second}，再{third}。"
    plan=dict(requirement="",steps=[
        dict(name="数据分析员",role=first+"，列出算式和单位，说明结果如何满足限制。"),
        dict(name="分配规划员",role=second+f"，按容量和分类条件列出各处的分配结果，核对总量，遵守{cap}的限制。"),
        dict(name="标识编辑",role=third+"，每项用简短文字标清内容，让相邻项容易区分，汇总并交付全部成果。")])
    return dict(prompt=text,delivery=engine.confirmed_delivery(text,[]),confirmedPlan=plan,
                settings=dict(provider='local',model='local',tools='off'),allowCloud=False,
                localOnly=True,studioScope='export',attachments=[])


class Allocation(TestCase):
    def test_only_the_unmodified_bundled_visuals_note_is_compatible(self):
        q=request()
        q["studioInstructions"]=_app_visuals_note()
        self.assertIsNotNone(allocation_steps(q))
        for change in [q["studioInstructions"]+"\n仅用英文",q["studioInstructions"].replace("SKILL.md","NOTES.md"),
                       "## Inline visuals\n\n优先放小说", "请标拼音\n"+q["studioInstructions"]]:
            self.assertIsNone(allocation_steps({**q,"studioInstructions":change}))

    def test_rejects_the_real_shortfall_even_when_four_rows_fit(self):
        plan=parse_plan(request()['prompt'])
        self.assertEqual(plan.items,(('小说',32),('科普',18),('漫画',10)))
        shortage=[[('小说',15)],[('小说',15)],[('科普',15)],[('科普',3),('漫画',10)]]
        self.assertFalse(verify(plan,shortage))
        rows=pack(plan)
        self.assertEqual(rows[2],[('小说',2),('科普',13)])
        self.assertEqual(rows[3],[('科普',5),('漫画',10)])
        self.assertTrue(verify(plan,rows))
        for bad in [rows+[[]],rows[:3],rows[:2]+[[('小说',2),('科普',14)],[('科普',4),('漫画',10)]],
                    rows[:3]+[[('科普',5),('小说',10)]],rows[:3]+[[('科普',5),('漫画',11),('漫画',-1)]],
                    rows[:3]+[[('科普',5),('漫画',10),('新增',0)]]]:
            self.assertFalse(verify(plan,bad))

    def test_many_capacities_and_category_boundaries(self):
        base=parse_plan(request()['prompt'])
        rng=random.Random(527)
        for _ in range(400):
            source=tuple((name,rng.randint(1,43)) for name in ('红笔','蓝笔','黑笔','绿笔'))
            n=sum(v for _,v in source)
            cap=rng.randint(max(1,(n+19)//20),n+7)
            data=replace(base,items=source,capacity=cap,unit='支',box='盒')
            rows=pack(data)
            self.assertTrue(verify(data,rows))
            self.assertEqual(len(rows),(n+cap-1)//cap)
            self.assertEqual([a for row in rows for a,c in row for _ in range(c)],
                             [a for a,c in source for _ in range(c)])

    def test_other_items_unused_capacity_and_one_container(self):
        q=request("整理文具。","红笔17支、蓝笔11支、黑笔5支","支","盒",8,"装","笔","可以混装")
        first,second,final=allocation_steps(q)
        self.assertIn("5 盒",first)
        self.assertIn("33 支",first)
        self.assertIn("黑笔 1 支",second)
        self.assertEqual(len(re.findall(r"第\s*\d+\s*盒",final)),10)
        self.assertIn("本机核算",final)
        first,second,final=allocation_steps(request("","红球8个，蓝球7个","个","箱",15,"放","球"))
        self.assertIn("1 箱",first)
        self.assertEqual(final.count("第 1 箱"),2)
        self.assertIn("红球",final)
        self.assertIn("蓝球",final)

    def test_fail_closed_for_untrusted_or_ambiguous_text(self):
        sample=request()['prompt']
        self.assertIsNone(parse_plan(42))
        for old,new in [('允许混放',''),('允许混放','不能混放'),('允许混放','不允许混放'),('允许混放','可以混放但只能两类'),
             ('允许混放','例如，允许混放'),('32本','32.5本'),('32本','32-35本'),('32本','约32本'),('32本','-32本'),
             ('32本','032本'),('32本','零本'),('32本','0本'),('32本','32册'),('科普18本','小说18本'),
             ('科普18本','合计18本'),('15本','0本'),('15本','1本'),('10本','9999999999本'),
             ('最多放','至少放'),('每格','每箱'),('每格写','每盒写'),('最多放','不能放'),('整理','翻译'),
             ('安排每格','不要安排每格'),('给每格写','给每格用英文写'),('小说有','除了小说有'),
             ('我想整理家里的书架。','之前有要求。'),('再给','额外写一段说明，再给')]:
            with self.subTest(old=old,new=new):
                self.assertIsNone(parse_plan(sample.replace(old,new,1)))
        for more in ['再写一篇短文。','先放科普。','另留一格。','全文仅限60字。','\n提示：请删掉小说。']:
            self.assertIsNone(parse_plan(sample+more))

    def test_do_not_replace_custom_work_or_consume_other_sources(self):
        for field,value in [('attachments',[{'path':'a'}]),('studioPastes',{'x':1}),('group',{'mode':'discussion'}),
                            ('context',['约定']),('studioInstructions','用英语'),('deliverySteps',['a']),('history',[{'role':'user'}])]:
            q=request()
            q[field]=value
            self.assertIsNone(allocation_steps(q),field)
        for field,value in [('output','docx'),('sheetPreview',True),('workflow',True),('kind','quotes'),('task','其他')]:
            q=request()
            q['delivery'][field]=value
            self.assertIsNone(allocation_steps(q),field)
        for i in range(3):
            q=request()
            q['confirmedPlan']['steps'][i]['role']+=' 用英语。'
            self.assertIsNone(allocation_steps(q))
        q=request()
        q['confirmedPlan']['requirement']='先放漫画'
        self.assertIsNone(allocation_steps(q))

    def test_even_a_short_edit_inside_a_default_role_is_preserved(self):
        for i,old,new in [(0,'算出','核算'),(1,'哪些书','哪些书先放小说'),(1,'哪些书','哪些文具'),
                          (1,'，遵守每格最多放15本的限制',''),(2,'写一张','拟一个')]:
            q=request()
            step=q['confirmedPlan']['steps'][i]
            self.assertIn(old,step['role'])
            step['role']=step['role'].replace(old,new)
            self.assertIsNone(allocation_steps(q),new)
        for items in ["小说32本，小 说18本","A12本，a5本","白纸8本，白纸有6本"]:
            self.assertIsNone(parse_plan(request(items=items)['prompt']))
        for invalid in [{'delivery':{}},{'delivery':42},{'confirmedPlan':'批准'}]:
            self.assertIsNone(allocation_steps({**request(),**invalid}))

    def test_exact_response_preserves_the_three_real_steps_and_no_inference(self):
        q=request()
        events=[]
        def emit(kind,**fields):
            events.append((kind,fields))
        with tempfile.TemporaryDirectory() as directory,patch.object(engine,'LocalModel',side_effect=AssertionError('model')), \
                patch.object(engine,'_publish',side_effect=AssertionError('export')):
            q['workspace']=directory
            engine.execute(q,None,emit,lambda *args:self.fail('unexpected model usage'))
        results=[v['detail'] for kind,v in events if kind=='tool' and v['ok']]
        self.assertEqual(tuple(results),allocation_steps(q))
        self.assertEqual(events[-1],('answer',{'text':results[-1]}))
        self.assertIn('小说 2 本',results[-1])
        self.assertIn('科普 13 本',results[-1])
        self.assertIn('60 本',results[-1])
        self.assertIn('4 格',results[-1])
        self.assertEqual([v['name'] for k,v in events if k=='toolStart'],['role-0','role-1','role-2'])

