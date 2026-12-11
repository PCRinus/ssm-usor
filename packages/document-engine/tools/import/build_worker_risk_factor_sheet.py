"""Builds the workers' copies of their posts' sheets of document 14, with the exam request of
H.G. 355/2007 annex 2 (ADR 048).

    pnpm --filter @ssm-usor/document-engine build-worker-risk-factor-sheet

The sheet is document 14's own, so a copy says what the issued document says; the request's words
are the model's, under `copy` in `risk-factor-sheets.ro.json`. A per-employee document: no box of
document details, and no number in the binder. One file holds a copy for each of several workers.
"""

import json
import re
import sys
import zipfile

import uno
from com.sun.star.style.ParagraphAdjust import CENTER

sys.path.insert(0, '/work/tools/import')
from build_duties_acknowledgement import set_up_pages  # noqa: E402
from build_risk_factor_sheets import finish_sheet, insert_signatures, sheet_body  # noqa: E402
from build_signing import EMPHASIS  # noqa: E402
from build_ssm_duties import section  # noqa: E402
from import_templates import (  # noqa: E402
    all_paragraphs, fill_section, prop, start_office, sweep, write_paragraph)

MARKER = '@@content@@'


def request_body(request):
    first, *title = request['title']
    return section('request', [
        {'text': first, 'bold': True, 'below': 0, 'pageBefore': True, 'keep': True},
        *[{'text': line, 'bold': True, 'below': 18, 'keep': True} for line in title],
        *[{'text': line, 'below': 4} for line in request['employer']],
        {'text': request['requests'], 'above': 6, 'below': 6, 'keep': True},
        *section('examLines', [{'text': request['exams'], 'below': 4}]),
        {'text': request['law'], 'above': 6},
        *[{'text': line, 'below': 4} for line in request['worker']],
        {'text': request['closing'], 'above': 6, 'below': 12},
        {'text': request['date'], 'below': 12, 'keep': True},
        {'text': request['signature'], 'below': 0, 'keep': True},
        # The set's signature of one signer, which the sweep gives its signing space.
        {'text': '{{client.legalName}}', 'below': 0, 'keep': True},
        {'text': '{{client.representativeRole}}', 'below': 0, 'keep': True},
        {'text': '{{client.representativeName}}', 'bold': True, 'below': 12},
        {'text': request['basis'], 'italic': True, 'below': 0},
    ])


def finish_request(document, request):
    for paragraph, _ in all_paragraphs(document):
        text = paragraph.getString()
        if text in request['title'] or text == request['exams']:
            paragraph.ParaAdjust = CENTER
        if EMPHASIS not in text:
            continue
        pieces = text.split(EMPHASIS)
        paragraph.setString(''.join(pieces))
        cursor = paragraph.getText().createTextCursorByRange(paragraph.getStart())
        for index, piece in enumerate(pieces):
            cursor.goRight(len(piece), True)
            if index % 2:
                cursor.CharWeight = 150
            cursor.collapseToEnd()


def break_before_copies(path):
    """Moves the break LibreOffice wrote beside the loop's tag to the copy's first paragraph: beside
    the tag it is printed for the first copy too, after a blank page."""
    with zipfile.ZipFile(path) as archive:
        entries = [(item, archive.read(item.filename)) for item in archive.infolist()]
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        for item, data in entries:
            if item.filename == 'word/document.xml':
                xml, moved = re.subn(
                    r'(\{\{#copies\}\}</w:t></w:r>)<w:r><w:br w:type="page"/></w:r>(</w:p><w:p>.*?<w:keepNext [^>]*/>)',
                    r'\1\2<w:pageBreakBefore/>', data.decode('utf8'), count=1, flags=re.S)
                assert moved == 1
                data = xml.encode('utf8')
            archive.writestr(item, data)


def build(desktop, definition):
    copy = definition['copy']
    document = desktop.loadComponentFromURL('private:factory/swriter', '_blank', 0, (prop('Hidden', True),))
    set_up_pages(document)
    write_paragraph(document.Text, document.Text.createTextCursor(), MARKER, first=True)
    fill_section(document, MARKER, section('copies', [
        *sheet_body(definition['sheet']),
        {'text': copy['basis'], 'italic': True, 'below': 0},
        *request_body(copy['request']),
    ]))
    finish_sheet(document, definition['sheet'])
    insert_signatures(document, definition['sheet'])
    finish_request(document, copy['request'])

    target = f'/work/templates/{copy["file"]}'
    document.storeToURL(uno.systemPathToFileUrl(target), (prop('FilterName', 'MS Word 2007 XML'),))
    document.close(True)
    sweep(target)
    break_before_copies(target)
    print(copy['file'])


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
