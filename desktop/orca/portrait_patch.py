"""Bundle local portraits at the shared New/Settings bot picture picker."""
from pathlib import Path
from base64 import b64encode
from hashlib import sha256
import json
import struct

SOURCE = Path(__file__).resolve().parent / 'src' / 'agent-portraits'
ASSETS = 'out/renderer/assets/'
PICKER = ASSETS + 'BotPicturePicker-CjuDoToE.js'
PICKER_SHA = '8a3f01d9ebc9ba428111839c82bd441cd89ac539a7c5ba4be39937ae1c43ce57'


def images(source):
    records = json.loads((source / 'portraits.json').read_text(encoding='utf-8'))
    if [row['id'] for row in records] != ['01', '02', '03', '04', '05', '06']:
        raise ValueError('头像目录缺失或顺序有误')
    result = []
    for row in records:
        file = source / (row['id'] + '.png')
        data = file.read_bytes()
        if (not data.startswith(b'\x89PNG\r\n\x1a\n\0\0\0\rIHDR') or
                len(data) < 45 or len(data) > 2 * 1024 * 1024 or
                struct.unpack_from('>II', data, 16) != (512, 512) or
                sha256(data).hexdigest() != row['sha256']):
            raise ValueError('头像源文件校验失败 ' + file.name)
        result.append(dict(id=row['id'], name=row['name'], role=row['role'],
                           png=b64encode(data).decode('ascii')))
    return 'export default ' + json.dumps(result, ensure_ascii=False, separators=(',', ':')) + ';\n'


def install(read, put, once):
    picker = read(PICKER)
    if sha256(picker.encode()).hexdigest() != PICKER_SHA:
        raise ValueError('头像选择器版本不匹配，请检查原版 Orca 1.4.310')
    # These identifiers are local to the locked picker. H is the same intake as
    # paste/drop, s is undo, z is the open image generator, W/K are React/JSX.
    picker = once(picker, 'children:[Ue,Ke,qe,Ie,Je]',
                  'children:[Ue,Ke,qe,z?null:(0,K.jsx)(StudioPortraits,'
                  '{intake:H,autoSave:s!==void 0}),Ie,Je]')
    picker += ('\nimport { createPortraits } from "./studio-portraits.js";\n'
               'const StudioPortraits = createPortraits(W);\n')
    module = (SOURCE / 'picker.js').read_text(encoding='utf-8')
    stylesheet = ASSETS + 'assistant.css'
    css = read(stylesheet) + '\n' + (SOURCE / 'picker.css').read_text(encoding='utf-8')
    put(ASSETS + 'studio-portrait-images.js', images(SOURCE))
    put(ASSETS + 'studio-portraits.js', module)
    put(stylesheet, css, True)
    put(PICKER, picker)
