"""Hardware admission is local and happens before a model turn, never as replay."""
import unittest, sys, json, os, tempfile, threading, socket
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'src'))
import studio_memory as m
G=1<<30
BIG=dict(id="local/Pack", meta={"is_moe":True}, state="unloaded",loaded=False,bytes_on_disk=50*G,bytes_total=82*G,bytes_resident=0)

def reading(ram=96, free=18, pressure=1, files=4, wired=22):
    return dict(physical=ram*G,free=free*G,pressure=pressure,file_cache=files*G,wired=wired*G)

class Admission(unittest.TestCase):
    def test_launch_revalidates_the_same_listener_and_samples_pressure_only_once(self):
        for pids,pressure in [([41,41],1),([41,42],1),([41,41],4)]:
            with self.subTest(pids=pids,pressure=pressure), \
                 patch.object(m,'listener',side_effect=pids) as bound, \
                 patch.object(m.subprocess,'check_output',return_value=b'/test/sushi') as ps, \
                 patch.object(m,'catalog',return_value=[BIG]) as catalog, \
                 patch.object(m,'installation',return_value=('binary','models',BIG['id'])) as check, \
                 patch.object(m,'hardware',return_value=reading(pressure=pressure)) as sample, \
                 patch.object(m,'run') as launch, patch('builtins.print') as publish:
                if pids[0]!=pids[1]:
                    with self.assertRaises(ValueError):
                        m.automatic()
                    launch.assert_not_called()
                    sample.assert_not_called()
                else:
                    m.automatic()
                    sample.assert_called_once()
                    if pressure==4:
                        self.assertEqual(json.loads(publish.call_args.args[0]),{'hold':'pressure'})
                        launch.assert_not_called()
                    else:
                        launch.assert_called_once_with('binary','models',BIG['id'],m.advice(BIG,reading())['budget'])
                ps.assert_called_once()
                catalog.assert_called_once_with(12346)
                check.assert_called_once()
                self.assertEqual(bound.call_count,2)

    def test_loaded_default_has_priority_no_extra_worker_even_if_memory_is_tight(self):
        for mark in [dict(loaded=True,state='ready'),dict(state='loading'),dict(bytes_resident=4*G)]:
            self.assertEqual(m.advice({**BIG,**mark},reading(free=2))['route'],'native')
    def test_small_models_and_unknown_metadata_never_guess_a_second_model(self):
        for row in [{**BIG,'bytes_total':4*G,'bytes_on_disk':3*G},{'id':BIG['id']},
                    {**BIG,'bytes_total':'82 GB','bytes_on_disk':None}]:
            self.assertEqual(m.advice(row,reading())['route'],'native')
        self.assertEqual(m.advice(BIG,reading(ram=192,free=130))['route'],'native')
    def test_automatic_budget_tracks_hardware_and_pressure(self):
        plans=[m.advice(BIG,reading(free=f)) for f in (11,18,49)]
        self.assertTrue(all(p['route']=='compact' for p in plans))
        self.assertTrue(7<=plans[0]['budget']<plans[1]['budget']<=plans[2]['budget']<=24)
        self.assertLessEqual(m.advice(BIG,reading(ram=16,free=11,wired=2))['budget'],9)
        self.assertEqual(m.advice(BIG,reading(free=2,files=1))['route'],'pressure')
        self.assertEqual(m.advice(BIG,reading(pressure=4))['route'],'pressure')
        self.assertLess(m.advice(BIG,reading(pressure=2))['budget'],plans[1]['budget'])
        self.assertEqual(m.advice(BIG,reading(ram=8,free=4,wired=2))['route'],'pressure')
    def test_normal_file_cache_can_replace_unused_ram_but_not_when_under_pressure(self):
        # A file-heavy Mac has almost no completely unused RAM after a cold model.
        mac=reading(free=3,files=18,wired=28)
        self.assertEqual(m.advice(BIG,mac)['route'],'compact')
        self.assertLessEqual(m.advice(BIG,mac)['budget'],10)
        self.assertEqual(m.advice(BIG,{**mac,'pressure':2})['route'],'pressure')
        self.assertEqual(m.advice(BIG,{**mac,'pressure':4})['route'],'pressure')
        self.assertEqual(m.advice(BIG,{**mac,'wired':91*G})['route'],'pressure')
        self.assertEqual(m.advice(BIG,reading(ram=12,free=3,files=6,wired=2))['route'],'pressure')

    def test_pressure_sample_uses_real_page_size_no_double_counting(self):
        sample="Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free: 655360.\nPages inactive: 3000000.\nFile-backed pages: 65536.\nPages wired down: 131072.\n"
        mem=m.read_pages(sample,24*G,1)
        self.assertEqual(mem,reading(ram=24,free=10,files=1,wired=2))
        with self.assertRaises(ValueError):m.read_pages("Pages free: ??",24*G,1)
    def test_native_explicit_overrides_do_not_open_any_auto_channel(self):
        with patch.dict(os.environ,{'STUDIO_MEMORY_DIR':'/tmp','STUDIO_SUSHI_PORT':'12347'},clear=True),patch.object(m.socket,'socket') as fn:
            with m.auto_environment('/tmp',str(uuid4()),'local/Pack') as transport:self.assertEqual(transport,{})
            fn.assert_not_called()
    def test_chat_only_local_socket_bound_to_same_model_and_lifetime(self):
        for answer,expect in [({},'native'),({'port':21000,'key':'a'*64},'good'),({'hold':'pressure'},'err'),({'key':'bad'},'err')]:
            with tempfile.TemporaryDirectory(dir='/tmp') as folder,patch.dict(os.environ,dict(STUDIO_MEMORY_DIR=folder),clear=True):
                session=str(uuid4())
                with socket.socket(socket.AF_UNIX) as server:
                    server.bind(folder+'/automatic')
                    server.listen(1)
                    server.settimeout(4)
                    received={}
                    def send():
                        conn,_=server.accept()
                        with conn:
                            conn.settimeout(3)
                            received.update(json.loads(conn.recv(1024)))
                            conn.sendall(json.dumps(answer).encode()+b'\n')
                            conn.recv(1)
                    t=threading.Thread(target=send)
                    t.start()
                    def attempt():
                        with m.auto_environment('/tmp',session,'local/Pack') as env:
                            self.assertEqual(env,m.checked(answer) if expect=='good' else {})
                            if expect=='good': self.assertTrue(t.is_alive())
                    if expect=='err':
                        with self.assertRaises(ValueError):attempt()
                    else:attempt()
                    t.join(4)
                    self.assertFalse(t.is_alive())
                    self.assertEqual(received,{'scope':m.channel('/tmp',session).name,'model':'local/Pack'})
