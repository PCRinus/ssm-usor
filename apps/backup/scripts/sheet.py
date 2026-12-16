import json
import os
import sys
from pathlib import Path

from tests.conftest import SOURCES, rescale
from tests.test_service import authority, fill_row, prepared_sheet, serial_of, sign, validate

folder = Path(sys.argv[1])
if sys.argv[2] == 'sign':
    os.environ['SIGNER_FONT'] = str(folder / 'font.ttf')
    rescale(next(path for path in SOURCES if Path(path).exists()), os.environ['SIGNER_FONT'])
    trainee = authority.issue('Ion Popescu', account_id='dddddddd-0000-4000-8000-000000000001')
    trainer = authority.issue('Ana Specialist', account_id='aaaaaaaa-0000-4000-8000-000000000002')
    original = fill_row(prepared_sheet(), 1)
    first = sign(original, trainee, 'row1_trainee', 1, certify=True)
    signed = sign(first, trainer, 'row1_trainer', 1)
    (folder / 'before.pdf').write_bytes(original)
    (folder / 'first.pdf').write_bytes(first)
    (folder / 'signed.pdf').write_bytes(signed)
    (folder / 'ca.pem').write_text(authority.pem)
    print(json.dumps([serial_of(trainee), serial_of(trainer)]))
else:
    print(json.dumps(validate(sys.stdin.buffer.read(), [(folder / 'ca.pem').read_text()])))
