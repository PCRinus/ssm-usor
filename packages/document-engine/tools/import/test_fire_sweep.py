import shutil
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from fire_tables import fire_tables

FIRE = Path(__file__).resolve().parents[2] / 'templates' / 'fire'


class FireSweep(unittest.TestCase):
    def test_swept_fire_templates_are_byte_identical_on_two_more_passes(self):
        try:
            from import_templates import sweep
        except ModuleNotFoundError as error:
            if error.name != 'uno':
                raise
            self.skipTest('Run in the Gotenberg image for LibreOffice Python bindings')
        sources = sorted(FIRE.glob('*.docx'))
        self.assertTrue(sources)
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'fire'
            target.mkdir()
            for source in sources:
                with self.subTest(template=source.name):
                    copy = target / source.name
                    shutil.copyfile(source, copy)
                    original = copy.read_bytes()
                    sweep(copy)
                    first = copy.read_bytes()
                    sweep(copy)
                    self.assertTrue(first == original, 'The committed template changes on sweep')
                    self.assertTrue(copy.read_bytes() == first, 'The second sweep changes the first')

    def test_signed_register_tables_keep_their_committed_layout(self):
        for number in ('6.1', '6.3'):
            source = next(FIRE.glob(f'{number}_*.docx'))
            with self.subTest(template=source.name), ZipFile(source) as archive:
                document = archive.read('word/document.xml').decode()
                self.assertTrue(fire_tables(document, source.name) == document)
