"""Builds the cover pages of a client's documentation (ADR 005).

    pnpm --filter @ssm-usor/document-engine build-covers [number or type key ...]

The provider's covers are text boxes on an empty page, with the provider's name pushed into
place in the header by nine empty lines. LibreOffice cannot even read the boxes as text, and
every cover is the same page with another title, so they are not imported: they are built here
to the house style, with the wording corrected, from one definition per documentation set:
`covers.ro.json` into `templates/`, `covers.fire.ro.json` into `templates/fire/` (ADR 016).
"""

import json
import re
import sys
import zipfile

import uno
from com.sun.star.style import LineSpacing
from com.sun.star.style.LineSpacingMode import FIX, PROP as PROPORTIONAL
from com.sun.star.style.ParagraphAdjust import CENTER, LEFT
from com.sun.star.table import BorderLine2
from com.sun.star.text.ControlCharacter import LINE_BREAK, PARAGRAPH_BREAK

sys.path.insert(0, '/work/tools/import')
from import_templates import (  # noqa: E402
    FONT, MARGINS, POINT, ROMANIAN, add_branding, prop, start_office, sweep)

BODY = 10.0
TITLE = 16.0
CLIENT = 14.0
# The least room above the hand-over block, on the cover whose title and contents reach lowest.
HANDOVER_GAP = 36
FIRE_TITLE_ABOVE = 149
FIRE_TITLE_LINE = 18.4
FIRE_CONTENTS_HEIGHT = 209.6
DEFINITIONS = ('covers.ro.json', 'covers.fire.ro.json')
REPRESENTATIVE = {
    'name': '{{provider.representativeName}}',
    'role': '{{provider.representativeRole}} al {{provider.legalName}}',
}


def paragraph(text, cursor, content, *, size=BODY, bold=False, italic=False, adjust=CENTER,
              above=0, below=6, keep=False, first=False):
    if not first:
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
    cursor.CharFontName = FONT
    cursor.CharFontNameAsian = FONT
    cursor.CharFontNameComplex = FONT
    cursor.CharHeight = size
    cursor.CharWeight = 150 if bold else 100
    cursor.CharPosture = 2 if italic else 0
    cursor.CharLocale = ROMANIAN
    cursor.ParaAdjust = adjust
    cursor.ParaTopMargin = round(above * POINT)
    cursor.ParaBottomMargin = round(below * POINT)
    cursor.ParaLeftMargin = 0
    cursor.ParaFirstLineIndent = 0
    cursor.ParaKeepTogether = keep
    cursor.ParaLineSpacing = LineSpacing(PROPORTIONAL, 100)
    text.insertString(cursor, content, False)


def tops(document):
    """Where each paragraph of the body starts, in 1/100 mm from the top of the text, by its text."""
    view = document.getCurrentController().getViewCursor()
    found = []
    elements = document.Text.createEnumeration()
    while elements.hasMoreElements():
        element = elements.nextElement()
        if element.supportsService('com.sun.star.text.Paragraph'):
            view.gotoRange(element.getStart(), False)
            found.append((element.getString(), view.getPosition().Y))
    return found


def borderless_table(document, text, cursor, rows, columns):
    table = document.createInstance('com.sun.star.text.TextTable')
    table.initialize(rows, columns)
    text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
    text.insertTextContent(cursor, table, False)
    table.Split = False
    none = BorderLine2()
    border = table.TableBorder2
    for side in ('TopLine', 'BottomLine', 'LeftLine', 'RightLine', 'HorizontalLine', 'VerticalLine'):
        setattr(border, side, none)
    table.TableBorder2 = border
    return table


def cover_contents(text, cursor, cover, *, fire=False, placing=None):
    items = cover.get('items', [])
    intro = cover.get('intro')
    subtitle_gap = 3 if fire else 6
    paragraph(text, cursor, cover['subtitle'], below=subtitle_gap, keep=True, first=fire)
    paragraph(text, cursor, '{{client.legalName}}', size=CLIENT, bold=True,
              below=(6 if fire else 18) if items or (fire and intro) else 0)
    conditions_before = []
    for index, item in enumerate(items, start=1):
        # An item for a document only some clients have sits inside a condition of the merge
        # data, its tags alone in their paragraphs so the merge leaves no empty line behind.
        condition = item.get('when') if isinstance(item, dict) and (fire or placing) else None
        if condition:
            paragraph(text, cursor, f'{{{{#{condition}}}}}', adjust=LEFT, below=0)
        number = str(index)
        if conditions_before:
            # Without the item before it, an item takes its number, so the list has no gap.
            if len(conditions_before) > 1:
                raise ValueError(f'{cover["typeKey"]}: item {index} follows more than one condition')
            before = conditions_before[0]
            number = (f'{{{{#{before}}}}}{index}{{{{/{before}}}}}'
                      f'{{{{^{before}}}}}{index - 1}{{{{/{before}}}}}')
        # A tab after the number, so a long item's lines run under its text and not under the number.
        paragraph(text, cursor, f'{number}.\t{item["text"] if isinstance(item, dict) else item}',
                  adjust=LEFT, below=2 if fire else 3)
        cursor.gotoStartOfParagraph(False)
        cursor.ParaLeftMargin = 1270
        cursor.ParaFirstLineIndent = -635
        cursor.gotoEndOfParagraph(False)
        if condition:
            paragraph(text, cursor, f'{{{{/{condition}}}}}', adjust=LEFT, below=0)
            conditions_before.append(condition)

    if intro:
        paragraph(text, cursor, intro['lead'], adjust=LEFT, above=2 if fire else 12, below=2,
                  keep=True)
        for index, line in enumerate(intro['items'], start=1):
            label = re.match(r'\S+\)', line).group(0)
            below = 0 if fire and intro.get('closing') and index == len(intro['items']) else 2
            paragraph(text, cursor, label + '\t' + line[len(label):].lstrip(), adjust=LEFT, below=below)
            cursor.gotoStartOfParagraph(False)
            cursor.ParaLeftMargin = 1270
            cursor.ParaFirstLineIndent = -635
            cursor.goRight(len(label), True)
            cursor.CharWeight = 150
            cursor.gotoEndOfParagraph(False)
        if intro.get('closing'):
            paragraph(text, cursor, intro['closing'], adjust=LEFT, above=6, below=0)

    if placing:
        for index, height in placing['items'].items():
            condition = items[index - 1]['when']
            paragraph(text, cursor, f'{{{{^{condition}}}}}', adjust=LEFT, below=0)
            paragraph(text, cursor, '', size=1, adjust=LEFT, below=0)
            cursor.ParaLineSpacing = LineSpacing(FIX, height)
            paragraph(text, cursor, f'{{{{/{condition}}}}}', adjust=LEFT, below=0)


def compose(desktop, definition, cover, placing=None):
    document = desktop.loadComponentFromURL('private:factory/swriter', '_blank', 0, (prop('Hidden', True),))
    styles = document.StyleFamilies.getByName('PageStyles')
    for name in styles.getElementNames():
        style = styles.getByName(name)
        for margin, value in MARGINS.items():
            setattr(style, margin, value)
    text = document.Text
    cursor = text.createTextCursor()
    fire = definition.get('folder') == 'fire'

    paragraph(text, cursor, '{{provider.legalName}}', bold=True, below=0, first=True)
    if cover.get('motto'):
        first, *continued = definition['motto'].split('\n')
        paragraph(text, cursor, first, italic=True, above=90, below=0)
        for line in continued:
            text.insertControlCharacter(cursor, LINE_BREAK, False)
            text.insertString(cursor, line, False)
    title_above = 36 if cover.get('motto') else FIRE_TITLE_ABOVE if fire else 120
    title_gap = 4 if fire else 12
    paragraph(text, cursor, cover['title'], size=TITLE, bold=True,
              above=title_above, below=title_gap, keep=True)
    if fire:
        # A minimum height leaves the spare space after the complete list and lets wrapped
        # names use it before the hand-over block has to move.
        contents = borderless_table(document, text, cursor, 1, 1)
        row = contents.Rows.getByIndex(0)
        row.IsAutoHeight = False
        row.Height = round((FIRE_CONTENTS_HEIGHT - (cover['title'].count('\n') - 1) * FIRE_TITLE_LINE) * POINT)
        cell = contents.getCellByName('A1')
        cell.LeftBorderDistance = cell.RightBorderDistance = 0
        cell.TopBorderDistance = 0
        # The cover with an introduction outgrows the row, so its hand-over block keeps a gap
        # above it and sits lower than on the other covers rather than crowding the text.
        cell.BottomBorderDistance = round((6 if cover.get('intro') else 2) * POINT)
        cover_contents(cell, cell.createTextCursor(), cover, fire=True)
        cursor.gotoEnd(False)
    else:
        cover_contents(text, cursor, cover, placing=placing)

    handover = definition['handover']
    paragraph(text, cursor, handover['heading'], bold=True, above=0, below=6, keep=True, first=fire)
    cursor.ParaTopMargin = placing['above'] if placing else 0

    table = borderless_table(document, text, cursor, 2, 2)
    signer = cover.get('signer') or handover.get('signer') or REPRESENTATIVE
    sides = (
        ('A', handover['client'], '{{client.representativeName}}',
         '{{client.representativeRole}} al {{client.legalName}}'),
        ('B', handover['provider'], signer['name'], signer['role']),
    )
    for column, lines, name, role in sides:
        cell = table.getCellByName(f'{column}1')
        cell_cursor = cell.createTextCursor()
        for index, line in enumerate(lines):
            paragraph(cell, cell_cursor, line, below=0, first=index == 0)
        paragraph(cell, cell_cursor, name, bold=True, above=42, below=0)
        paragraph(cell, cell_cursor, role, below=0)
        # A row of its own, so the two dates line up when one side's name or role wraps.
        cell = table.getCellByName(f'{column}2')
        paragraph(cell, cell.createTextCursor(), handover['date'], above=12, below=0, first=True)

    # The paragraph after the table, which a text document always ends with.
    tail = text.createTextCursor()
    tail.gotoEnd(False)
    tail.CharHeight = 1.0
    tail.ParaTopMargin = 0
    tail.ParaBottomMargin = 0
    return document


def measure(desktop, definition, cover):
    """How far down the hand-over heading starts with no space of its own above it, and the height each
    conditional item takes, both in 1/100 mm."""
    document = compose(desktop, definition, cover)
    found = tops(document)
    document.close(True)
    heading = next(top for said, top in found if said == definition['handover']['heading'])
    items = {}
    for index, item in enumerate(cover.get('items', []), start=1):
        if isinstance(item, dict) and item.get('when'):
            position = next(at for at, (said, _) in enumerate(found) if said.startswith(f'{index}.\t'))
            items[index] = found[position + 1][1] - found[position][1]
    return heading, items


def build(desktop, definition, cover, placing):
    document = compose(desktop, definition, cover, placing)
    styles = document.StyleFamilies.getByName('PageStyles')
    for name in styles.getElementNames():
        add_branding(styles.getByName(name))
    folder = '/'.join(filter(None, ('/work/templates', definition.get('folder'))))
    target = f'{folder}/{cover["number"]}_{cover["typeKey"]}.docx'
    document.storeToURL(uno.systemPathToFileUrl(target), (prop('FilterName', 'MS Word 2007 XML'),))
    document.close(True)
    if definition.get('folder') == 'fire':
        # UNO exports an explicit row height as exact, which can hide text when that row grows.
        with zipfile.ZipFile(target) as archive:
            parts = [(part, archive.read(part)) for part in archive.infolist()]
        with zipfile.ZipFile(target, 'w') as archive:
            for part, data in parts:
                if part.filename == 'word/document.xml':
                    data = data.replace(b'w:hRule="exact"', b'w:hRule="atLeast"', 1)
                archive.writestr(part, data)
    sweep(target, arial=True)
    print(f'{cover["number"]}_{cover["typeKey"]}')


# The occupational safety covers were finished by hand after their last build (titles broken by
# sense, one height for the title and the hand-over block): building them again would undo that.
FINISHED_BY_HAND = 'covers.ro.json'


def main():
    # build_covers.py [--overwrite-finished] [number or type key ...]: only the covers named.
    overwrite = '--overwrite-finished' in sys.argv[1:]
    names = [name for name in sys.argv[1:] if name != '--overwrite-finished']
    if not overwrite:
        with open(f'/work/tools/import/{FINISHED_BY_HAND}', encoding='utf8') as file:
            finished = [f'{cover["number"]}_{cover["typeKey"]}' for cover in json.load(file)['covers']
                        if cover['number'] in names or cover['typeKey'] in names]
        if finished:
            sys.exit(f'Refusing to rebuild {", ".join(finished)}: the occupational safety covers are finished by '
                     'hand (docs/document-engine.md, "Covers"). Edit them in place, build only the fire-safety '
                     'covers by name, or pass --overwrite-finished to start over from the definition.')
    process, desktop = start_office()
    try:
        for definition_file in DEFINITIONS:
            if definition_file == FINISHED_BY_HAND and not overwrite:
                continue
            with open(f'/work/tools/import/{definition_file}', encoding='utf8') as file:
                definition = json.load(file)
            selected = [cover for cover in definition['covers']
                        if not names or cover['number'] in names or cover['typeKey'] in names]
            if definition.get('folder') == 'fire':
                for cover in selected:
                    build(desktop, definition, cover, None)
                continue
            # Every cover of a set is measured, also when only some are built: the lowest of
            # them decides where the hand-over block sits on all the covers of that set.
            measured = {cover['typeKey']: measure(desktop, definition, cover) for cover in definition['covers']}
            line = max(heading for heading, _ in measured.values()) + round(HANDOVER_GAP * POINT)
            for cover in selected:
                heading, items = measured[cover['typeKey']]
                build(desktop, definition, cover, {'above': line - heading, 'items': items})
    finally:
        try:
            desktop.terminate()
        except Exception:  # noqa: BLE001 - the office may already be gone
            pass
        process.wait(timeout=30)


if __name__ == '__main__':
    main()
