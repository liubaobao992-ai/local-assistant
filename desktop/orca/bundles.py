"""Refuse to package out-of-date JavaScript alongside editable JSX sources."""
from hashlib import sha256
import json
from pathlib import Path

DIR = Path(__file__).resolve().parent
SRC = DIR / 'src'
MANIFEST = SRC / 'bundles.json'
MODULES = ('assistant.js','shell.js','results.js','welcome.js')


def signatures():
    files = [DIR / 'compile.sh', SRC/'guide.json', SRC/'plan-text-rules.json', SRC/'input-prompts.json',
             *sorted(SRC.glob('*.jsx')), *sorted(SRC.glob('*.js'))]
    return {str(path.relative_to(DIR)): sha256(path.read_bytes()).hexdigest() for path in files}


def verify():
    expected = json.loads(MANIFEST.read_text()) if MANIFEST.is_file() else {}
    actual = signatures()
    changed = sorted(key for key in expected.keys() | actual.keys() if expected.get(key) != actual.get(key))
    if changed:
        raise ValueError('前端源码或产物已变更，请先运行 bash desktop/orca/compile.sh 重新编译。' + '、'.join(changed))


if __name__ == '__main__':
    import sys
    if sys.argv[1:] == ['--write']:
        MANIFEST.write_text(json.dumps(signatures(), indent=2, sort_keys=True) + '\n')
    else:
        verify()
