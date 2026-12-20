"""Low-memory chat uses the installed local model and an ephemeral connection."""
import json
import os
from pathlib import Path
import socket
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from uuid import uuid4

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"src"))
import studio_memory as m

class CompactSession(unittest.TestCase):
    def test_installation_is_strictly_bound_to_the_local_sushi_service(self):
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp)
            binary=home/'.sushi/runtime/v1.8.1/sushi'
            binary.parent.mkdir(parents=True)
            binary.write_text('')
            binary.chmod(0o700)
            model=home/'.sushi/models/local/Tiny'
            model.mkdir(parents=True)
            (model/'config.json').write_text('{}')
            row=dict(id='local/Tiny',meta=dict(is_moe=True))
            self.assertEqual(m.installation(home,binary,[row]),(binary,model.parent.parent,'local/Tiny'))
            for exe,rows in [(binary,[]),(binary,[row,row]),(binary,[dict(row,id='../Tiny')]),
                    (binary,[dict(row,id='local/Other')]),(binary,[dict(row,meta={})]),(home/'random', [row])]:
                with self.subTest(exe=exe,rows=rows),self.assertRaises(ValueError):
                    m.installation(home,exe,rows)
            (model/'config.json').unlink()
            (model/'config.json').symlink_to(binary)
            with self.assertRaises(ValueError):m.installation(home,binary,[row])

    def test_no_running_service_or_an_explicit_port_prevents_automatic_redirection(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(m.chat_environment(Path('/tmp'),str(uuid4())),{})
        with patch.dict(os.environ,dict(STUDIO_MEMORY_DIR='/invalid',STUDIO_SUSHI_PORT='15644'),clear=True):
            self.assertEqual(m.chat_environment(Path('/tmp'),str(uuid4())),{})

    def test_ephemeral_ipc_scoped_to_profile_and_conversation(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp, patch.dict(os.environ,dict(STUDIO_MEMORY_DIR=tmp),clear=True):
            base,chat=Path('/tmp/聊天'),str(uuid4())
            path=m.channel(base,chat)
            self.assertNotEqual(path,m.channel(base,str(uuid4())))
            self.assertNotEqual(path,m.channel(Path('/tmp/其他'),chat))
            self.assertEqual(m.chat_environment(base,chat),{})
            with socket.socket(socket.AF_UNIX) as listener:
                listener.bind(str(path))
                listener.listen(1)
                listener.settimeout(2)
                def reply():
                    conn,_=listener.accept()
                    with conn:
                        conn.sendall(json.dumps(dict(port=40345,key="b"*64)).encode())
                thread=threading.Thread(target=reply)
                thread.start()
                self.assertEqual(m.chat_environment(base,chat),dict(STUDIO_SUSHI_PORT='40345',STUDIO_SUSHI_SESSION='b'*64))
                thread.join()
                self.assertEqual(m.chat_environment(base,str(uuid4())),{})
            with self.assertRaises(ValueError):m.chat_environment(base,chat)

    def test_fail_closed_on_broken_or_invalid_channel(self):
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp,patch.dict(os.environ,dict(STUDIO_MEMORY_DIR=tmp),clear=True):
            chat=str(uuid4())
            m.channel(Path('/tmp'),chat).write_text('{}')
            with self.assertRaises(ValueError):m.chat_environment(Path('/tmp'),chat)
        for data in [None,{},dict(port=443,key='b'*64),dict(port=50000,key='short'),dict(port=True,key='a'*64),
                     dict(port=50000,key='a'*64,url='outside')]:
            with self.subTest(fields=type(data)),self.assertRaises(ValueError):m.checked(data)
class CompactBudget(unittest.TestCase):
    def test_ephemeral_budget_leaves_headroom_and_never_increases_the_configured_ceiling(self):
        for free,expected in [(6,7),(13,11),(16,14),(22,16),(60,16)]:
            report='Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:    '+str(free*65536)+'.\nPages inactive: 43210.\n'
            with patch.object(m.subprocess,'check_output',return_value=report) as read:
                self.assertEqual(m.compact_budget(),str(expected))
                self.assertEqual(read.call_args.args[0],['/usr/bin/vm_stat'])
        for report in ('','Pages free: 14567.','(page size of 4096 bytes)\nPages free:    unknown.'):
            with patch.object(m.subprocess,'check_output',return_value=report):
                self.assertEqual(m.compact_budget(),'10')
        with patch.object(m.subprocess,'check_output',side_effect=OSError):
            self.assertEqual(m.compact_budget(),'10')
