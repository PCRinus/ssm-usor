"""Builds document 14, the list of workplaces with occupational risks and every post's sheet of
risk factors for occupational medicine (ADR 048).

    pnpm --filter @ssm-usor/document-engine build-risk-factor-sheets

Not one of the provider's originals: the sheet follows the model of H.G. 355/2007 annex 3 line by
line, in `risk-factor-sheets.ro.json`, and `src/risk-factor-sheets.ts` fills in its answers. A4
portrait, with the set's box of document details; the first page carries the hand-over block
instead of a cover, as 13 does, and each sheet starts on a page of its own, since it goes to the
occupational-medicine clinic.
"""

import json
import sys

import uno
from com.sun.star.style.ParagraphAdjust import CENTER

sys.path.insert(0, '/work/tools/import')
from build_risk_zones import let_rows_flow  # noqa: E402
from build_ssm_duties import section, set_up_pages  # noqa: E402
from import_templates import (  # noqa: E402
    HANDOVER, TITLE_SIZE, all_paragraphs, build_header, fill_section, insert_handover,
    prop, start_office, sweep, write_paragraph)

MARKER = '@@content@@'
SIGNATURES = '@@signatures@@'
LABEL_END = ': '
# Points: the form is dense, and at two a construction post runs onto a third page.
LINE_BELOW = 1


def sheet_line(line):
    if isinstance(line, str):
        return [{'text': line, 'below': LINE_BELOW}]
    if 'heading' in line:
        return [{'text': line['heading'], 'bold': True, 'above': 4, 'below': LINE_BELOW, 'keep': True}]
    if 'each' in line:
        return section(line['each'], [item for each in line['lines'] for item in sheet_line(each)])
    if 'note' in line:
        return [{'text': line['note'], 'italic': True, 'below': 4}]
    return [line]


def sheet_body(sheet):
    """One post's sheet, without its signatures: the worker's copy repeats it."""
    first, *unit = sheet['unit']
    return [
        {'text': first, 'below': LINE_BELOW, 'pageBefore': True},
        *[{'text': line, 'below': LINE_BELOW} for line in unit],
        {'text': sheet['title'][0], 'bold': True, 'above': 6, 'below': 0, 'keep': True},
        {'text': sheet['title'][1], 'bold': True, 'below': 6, 'keep': True},
        *[item for line in sheet['content'] for item in sheet_line(line)],
        {'text': SIGNATURES, 'below': 0},
    ]


def finish_sheet(document, sheet):
    """The form's own words stand out from the answers: each line's label is bold."""
    labels = {line.split(LABEL_END)[0] + ':' for line in sheet['unit'] + sheet['content']
              + [each for line in sheet['content'] if isinstance(line, dict) for each in line.get('lines', [])]
              if isinstance(line, str) and LABEL_END in line}
    for paragraph, _ in all_paragraphs(document):
        text = paragraph.getString()
        if text in sheet['title']:
            paragraph.ParaAdjust = CENTER
        label = text.split(LABEL_END)[0] + ':' if LABEL_END in text else None
        if label in labels:
            cursor = paragraph.getText().createTextCursorByRange(paragraph.getStart())
            cursor.goRight(len(label), True)
            cursor.CharWeight = 150


def insert_signatures(document, sheet):
    search = document.createSearchDescriptor()
    search.SearchString = SIGNATURES
    found = document.findFirst(search)
    cursor = document.Text.createTextCursorByRange(found.getStart())
    found.setString('')
    table = insert_handover(document, document.Text, cursor, sheet['signatures'])
    # The sweep measures the signing space of a block of two signers without its cells' padding.
    padding = table.TableBorderDistances
    padding.TopDistance = padding.BottomDistance = 0
    padding.IsTopDistanceValid = padding.IsBottomDistanceValid = True
    table.TableBorderDistances = padding


def build(desktop, definition):
    document = desktop.loadComponentFromURL('private:factory/swriter', '_blank', 0, (prop('Hidden', True),))
    build_header(document, definition['header'])
    set_up_pages(document)
    text = document.Text
    cursor = text.createTextCursor()
    write_paragraph(text, cursor, definition['title'], size=TITLE_SIZE, bold=True, adjust=CENTER,
                    below=3, keep=True, first=True)
    write_paragraph(text, cursor, definition['subtitle'], bold=True, adjust=CENTER, below=12, keep=True)
    write_paragraph(text, cursor, MARKER)
    cursor.gotoStartOfParagraph(False)
    sides = tuple((lines,) + default[1:] for lines, default in zip(definition['handover'], HANDOVER))
    insert_handover(document, text, cursor, sides)
    content = [{'text': line} for line in definition['intro']]
    content.append({'table': definition['list']})
    content += section('riskFactorSheets.sheets', sheet_body(definition['sheet']))
    fill_section(document, MARKER, content)
    finish_sheet(document, definition['sheet'])
    insert_signatures(document, definition['sheet'])

    target = f'/work/templates/{definition["file"]}'
    document.storeToURL(uno.systemPathToFileUrl(target), (prop('FilterName', 'MS Word 2007 XML'),))
    document.close(True)
    sweep(target)
    let_rows_flow(target, '{{#riskFactorSheets.sheets}}')
    print(definition['file'])


def main():
    with open('/work/tools/import/risk-factor-sheets.ro.json', encoding='utf8') as file:
        definition = json.load(file)
    process, desktop = start_office()
    try:
        build(desktop, definition)
    finally:
        try:
            desktop.terminate()
        except Exception:  # noqa: BLE001 - the office may already be gone
            pass
        process.wait(timeout=30)


if __name__ == '__main__':
    main()
