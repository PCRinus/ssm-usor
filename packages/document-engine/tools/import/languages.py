"""Romanian everywhere in a template's saved XML, without an office.

The originals kept leftover language tags from other locales on paragraph end marks, runs and
styles, and LibreOffice writes en-US with zh-CN and hi-IN defaults into `word/styles.xml`. The
in-app editor copies a paragraph mark's run properties onto text typed there, so typed text would
carry the leftover locale. Every `w:lang` in every `word/*.xml` part becomes `ro-RO` alone, the
document default names `ro-RO`, and any `w:themeFontLang` in `word/settings.xml` and the file's
`dc:language` name `ro-RO`.
Safe to run again.
"""

import os
import re
import sys
import zipfile

from table_style import R_PR_ORDER, put

LANGUAGE = 'ro-RO'
ROMANIAN = f'<w:lang w:val="{LANGUAGE}"/>'
THEME_ROMANIAN = f'<w:themeFontLang w:val="{LANGUAGE}"/>'
LANG = re.compile(r'<w:lang\b[^>]*?(?:/>|>\s*</w:lang>)')
CORE_LANG = re.compile(r'(<dc:language>)[^<]*(</dc:language>)')
THEME_LANG = re.compile(r'<w:themeFontLang\b[^>]*?(?:/>|>\s*</w:themeFontLang>)')
DEFAULT_RUN = re.compile(r'(<w:rPrDefault>\s*<w:rPr>)(.*?)(</w:rPr>)', re.S)
DEFAULT_RUN_EMPTY = re.compile(r'<w:rPrDefault>\s*(?:<w:rPr/>)?\s*</w:rPrDefault>|<w:rPrDefault/>')


def runs_in_romanian(xml):
    return LANG.sub(ROMANIAN, xml)


def default_language_romanian(styles):
    """Whatever a run does not name falls back to the document default, so it names Romanian."""
    def fill(match):
        properties = match.group(2)
        if LANG.search(properties):
            return match.group(0)
        return f'{match.group(1)}{put(properties, "lang", ROMANIAN, R_PR_ORDER)}{match.group(3)}'
    styles = styles.replace('<w:docDefaults/>', '<w:docDefaults></w:docDefaults>')
    styles = DEFAULT_RUN_EMPTY.sub(f'<w:rPrDefault><w:rPr>{ROMANIAN}</w:rPr></w:rPrDefault>', styles)
    if '<w:rPrDefault>' not in styles:
        defaults = f'<w:rPrDefault><w:rPr>{ROMANIAN}</w:rPr></w:rPrDefault>'
        if '<w:docDefaults>' in styles:
            styles = styles.replace('<w:docDefaults>', f'<w:docDefaults>{defaults}', 1)
        else:
            styles = re.sub(r'(<w:styles\b[^>]*>)', rf'\1<w:docDefaults>{defaults}</w:docDefaults>', styles, count=1)
    return DEFAULT_RUN.sub(fill, styles, 1)


def theme_language_romanian(settings):
    return THEME_LANG.sub(THEME_ROMANIAN, settings)


def romanian_part(name, xml):
    """The part named `name` with Romanian as its only language, or as it was if it is not Word XML."""
    if name == 'docProps/core.xml':
        return CORE_LANG.sub(rf'\g<1>{LANGUAGE}\g<2>', xml)
    if not (name.startswith('word/') and name.endswith('.xml')):
        return xml
    xml = runs_in_romanian(xml)
    if name == 'word/styles.xml':
        return default_language_romanian(xml)
    if name == 'word/settings.xml':
        return theme_language_romanian(xml)
    return xml


def romanian_docx(path):
    """Rewrites only the XML parts whose language changes, keeping every other zip entry
    byte-identical with its order, name and compression. Returns whether the file changed."""
    with zipfile.ZipFile(path) as archive:
        entries = [(item, archive.read(item.filename)) for item in archive.infolist()]
    updated = []
    changed = False
    for item, data in entries:
        if item.filename == 'docProps/core.xml' or (item.filename.startswith('word/') and item.filename.endswith('.xml')):
            xml = data.decode('utf8')
            rewritten = romanian_part(item.filename, xml)
            if rewritten != xml:
                data = rewritten.encode('utf8')
                changed = True
        updated.append((item, data))
    if not changed:
        return False
    temporary = f'{path}.{os.getpid()}.tmp'
    try:
        with zipfile.ZipFile(temporary, 'w') as archive:
            for item, data in updated:
                archive.writestr(item, data, compress_type=item.compress_type)
        os.replace(temporary, path)
    except Exception:
        if os.path.exists(temporary):
            os.unlink(temporary)
        raise
    return True


def main(paths):
    if not paths:
        sys.exit('Usage: python3 tools/import/languages.py <docx>...')
    for path in paths:
        changed = romanian_docx(path)
        print(f'{path}: {"updated" if changed else "unchanged"}')


if __name__ == '__main__':
    main(sys.argv[1:])
