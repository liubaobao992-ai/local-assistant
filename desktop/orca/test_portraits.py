"""Run beside portrait_patch.py with python3 -B -m unittest -v test_portraits."""
import base64
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import portrait_patch as p


class PortraitPackagingTests(unittest.TestCase):
    def test_all_pngs_roundtrip(self):
        module = p.images(p.SOURCE)
        rows = json.loads(module.split('export default ',1)[1].strip()[:-1])
        self.assertEqual(len(rows), 6)
        self.assertEqual(len({row['role'] for row in rows}), 6)
        for row in rows:
            self.assertEqual(base64.b64decode(row['png'], validate=True),
                             (p.SOURCE / (row['id'] + '.png')).read_bytes())

    def test_corrupt_png_stops_build(self):
        with tempfile.TemporaryDirectory() as d:
            dest = Path(d) / 'portraits'
            shutil.copytree(p.SOURCE, dest)
            file = dest / '02.png'
            file.write_bytes(file.read_bytes()[:-2])
            with self.assertRaisesRegex(ValueError,'02.png'):
                p.images(dest)

    def test_duplicate_id_stops_build(self):
        with tempfile.TemporaryDirectory() as d:
            dest = Path(d)
            rows = json.loads((p.SOURCE / 'portraits.json').read_text())
            rows[1] = rows[0]
            (dest / 'portraits.json').write_text(json.dumps(rows))
            with self.assertRaisesRegex(ValueError,'目录'):
                p.images(dest)

    def test_other_picker_version_writes_nothing(self):
        calls = []
        with self.assertRaisesRegex(ValueError,'版本'):
            p.install(lambda path:'future-picker', lambda *args:calls.append(args), str.replace)
        self.assertFalse(calls)

    def test_no_unrelated_asset_writes(self):
        picker = 'children:[Ue,Ke,qe,Ie,Je]'
        before = {p.PICKER:picker, p.ASSETS+'assistant.css':'/* base */'}
        out = {}
        def put(file, data, loose=False):
            out[file] = data
        with patch.object(p, 'PICKER_SHA', p.sha256(picker.encode()).hexdigest()):
            p.install(before.__getitem__, put, str.replace)
        self.assertEqual(set(out), set(before)|{p.ASSETS+'studio-portraits.js',
                                                p.ASSETS+'studio-portrait-images.js'})
        self.assertTrue(out[p.ASSETS+'assistant.css'].startswith('/* base */\n'))
        self.assertIn('z?null:', out[p.PICKER])
        self.assertIn('intake:H,autoSave:s!==void 0', out[p.PICKER])
        self.assertIn('}),Ie,Je]', out[p.PICKER])


if __name__ == '__main__':
    unittest.main()
