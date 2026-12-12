"""python3 -m unittest discover -s tools/import -p 'test_*.py', which src/templates/word-layout.test.ts runs."""

import tempfile
import unittest
import zipfile
from pathlib import Path

from languages import ROMANIAN, THEME_ROMANIAN, romanian_docx, romanian_part


class RunLanguages(unittest.TestCase):
    def test_every_lang_tag_becomes_romanian_alone(self):
        xml = ('<w:pPr><w:rPr><w:lang w:val="it-CH"/></w:rPr></w:pPr>'
               '<w:r><w:rPr><w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="hi-IN"/></w:rPr></w:r>')
        self.assertEqual(
            romanian_part('word/document.xml', xml),
            f'<w:pPr><w:rPr>{ROMANIAN}</w:rPr></w:pPr><w:r><w:rPr>{ROMANIAN}</w:rPr></w:r>')

    def test_drops_east_asia_and_bidi_even_when_val_is_already_romanian(self):
        xml = '<w:rPr><w:lang w:val="ro-RO" w:eastAsia="ro-RO" w:bidi="ar-SA"/></w:rPr>'
        self.assertEqual(romanian_part('word/header1.xml', xml), f'<w:rPr>{ROMANIAN}</w:rPr>')

    def test_leaves_non_word_parts_alone(self):
        xml = '<root><w:lang w:val="en-US"/></root>'
        self.assertEqual(romanian_part('docProps/app.xml', xml), xml)

    def test_names_romanian_as_the_file_language(self):
        xml = '<cp:coreProperties><dc:language>en-US</dc:language></cp:coreProperties>'
        self.assertEqual(romanian_part('docProps/core.xml', xml),
                         '<cp:coreProperties><dc:language>ro-RO</dc:language></cp:coreProperties>')

    def test_runs_again_without_change(self):
        once = romanian_part('word/footer1.xml', '<w:rPr><w:lang w:val="de-DE" w:bidi="ar-SA"/></w:rPr>')
        self.assertEqual(romanian_part('word/footer1.xml', once), once)


class DocumentDefault(unittest.TestCase):
    def test_rewrites_existing_default_language(self):
        xml = ('<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="20"/>'
               '<w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="hi-IN"/></w:rPr>'
               '</w:rPrDefault></w:docDefaults></w:styles>')
        self.assertEqual(
            romanian_part('word/styles.xml', xml),
            f'<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="20"/>{ROMANIAN}</w:rPr>'
            '</w:rPrDefault></w:docDefaults></w:styles>')

    def test_inserts_default_language_in_schema_order_when_absent(self):
        xml = ('<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/>'
               '<w:eastAsianLayout w:id="1"/><w:oMath/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>')
        self.assertEqual(
            romanian_part('word/styles.xml', xml),
            f'<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/>'
            f'{ROMANIAN}<w:eastAsianLayout w:id="1"/><w:oMath/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>')

    def test_inserts_at_end_when_no_later_rpr_children_exist(self):
        xml = ('<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial"/>'
               '<w:sz w:val="20"/></w:rPr></w:rPrDefault></w:docDefaults></w:styles>')
        self.assertEqual(
            romanian_part('word/styles.xml', xml),
            f'<w:styles><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial"/>'
            f'<w:sz w:val="20"/>{ROMANIAN}</w:rPr></w:rPrDefault></w:docDefaults></w:styles>')

    def test_adds_rpr_default_when_missing(self):
        result = romanian_part('word/styles.xml', '<w:styles><w:docDefaults></w:docDefaults></w:styles>')
        self.assertIn(f'<w:docDefaults><w:rPrDefault><w:rPr>{ROMANIAN}</w:rPr></w:rPrDefault>', result)

    def test_fills_empty_doc_defaults_without_adding_another(self):
        result = romanian_part('word/styles.xml', '<w:styles><w:docDefaults/></w:styles>')
        self.assertEqual(result.count('<w:docDefaults>'), 1)
        self.assertIn(f'<w:rPrDefault><w:rPr>{ROMANIAN}</w:rPr></w:rPrDefault>', result)

    def test_adds_doc_defaults_when_missing(self):
        result = romanian_part('word/styles.xml', '<w:styles xmlns:w="urn:w"><w:style/></w:styles>')
        self.assertEqual(
            result,
            f'<w:styles xmlns:w="urn:w"><w:docDefaults><w:rPrDefault><w:rPr>{ROMANIAN}'
            '</w:rPr></w:rPrDefault></w:docDefaults><w:style/></w:styles>')


class Settings(unittest.TestCase):
    def test_rewrites_theme_font_lang(self):
        xml = '<w:settings><w:themeFontLang w:val="en-US" w:eastAsia="" w:bidi=""/></w:settings>'
        self.assertEqual(
            romanian_part('word/settings.xml', xml),
            f'<w:settings>{THEME_ROMANIAN}</w:settings>')

    def test_leaves_settings_without_theme_font_lang_alone(self):
        xml = '<w:settings><w:zoom w:percent="100"/></w:settings>'
        self.assertEqual(romanian_part('word/settings.xml', xml), xml)


class DocxRewriter(unittest.TestCase):
    def test_rewrites_xml_and_preserves_other_entries_order_and_compression(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'sample.docx'
            media = b'\x89PNG\r\n\x1a\nfake-image-bytes'
            with zipfile.ZipFile(path, 'w') as archive:
                archive.writestr('[Content_Types].xml', '<Types/>', compress_type=zipfile.ZIP_DEFLATED)
                archive.writestr('word/media/image1.png', media, compress_type=zipfile.ZIP_STORED)
                archive.writestr('word/styles.xml', '<w:styles><w:docDefaults><w:rPrDefault><w:rPr>'
                                 '<w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="hi-IN"/></w:rPr>'
                                 '</w:rPrDefault></w:docDefaults></w:styles>', compress_type=zipfile.ZIP_DEFLATED)
                archive.writestr('word/document.xml', '<w:document><w:rPr><w:lang w:val="it-IT"/></w:rPr></w:document>',
                                 compress_type=zipfile.ZIP_DEFLATED)

            self.assertTrue(romanian_docx(str(path)))
            with zipfile.ZipFile(path) as archive:
                infos = archive.infolist()
                self.assertEqual(
                    [info.filename for info in infos],
                    ['[Content_Types].xml', 'word/media/image1.png', 'word/styles.xml', 'word/document.xml'])
                self.assertEqual(
                    [info.compress_type for info in infos],
                    [zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED, zipfile.ZIP_DEFLATED])
                self.assertEqual(archive.read('word/media/image1.png'), media)
                self.assertIn(ROMANIAN, archive.read('word/styles.xml').decode('utf8'))
                self.assertIn(ROMANIAN, archive.read('word/document.xml').decode('utf8'))

            after_first = path.read_bytes()
            self.assertFalse(romanian_docx(str(path)))
            self.assertEqual(path.read_bytes(), after_first)


if __name__ == '__main__':
    unittest.main()
