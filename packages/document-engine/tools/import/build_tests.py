"""Builds the bodies of the three knowledge tests (ADR 024) from `tests.ro.json`.

    pnpm --filter @ssm-usor/document-engine build-tests

The questions are the organization's question bank, merged in as `questions`, so a test's body
is the same for every test but its title and the heading of its key: the title and the line
saying that a question may have several correct answers, the questions, the table for the name,
the date, the two signatures and the result, the empty answer sheet, then on a new page, under a
framed heading (`specimen`), the same questions again and the key in the options' own labels
(`keyLabels`). Each file keeps its own package, the box of document details in its header and
the branding footer included, and loses the pictures its original body held. In the fire tests
the specimen is a separate section with its own running header.
"""

import json
import os
import re
import sys
import zipfile

sys.path.insert(0, os.path.dirname(__file__))
from build_sheets import ALL, TEMPLATES, cell, escape, row, rpr  # noqa: E402
from decision_pages import HEADER_RELATIONSHIP, HEADER_TYPE, SECTION  # noqa: E402
from fire_tables import fire_tables_part  # noqa: E402
from signatures import fire_signing_space  # noqa: E402
from table_style import HEADER_FILL, draws_house_tables, house_tables_part  # noqa: E402
from word_layout import lays_out_as_word_2013, word_2013_part  # noqa: E402

SPEC = os.path.join(os.path.dirname(__file__), 'tests.ro.json')
TEXT_WIDTH = 11906 - 1417 - 1134
# Tier 0 of the import's list tiers (LIST_TIERS, in 1/100 mm), the letter hanging from it.
OPTION_INDENT = 720
OPTION_HANG = 360
# 15 mm, room for a hand signature; fire_signing_space then raises the fire tests' to 851.
HAND_SIGNATURE_ROW = 850


def run(text, *, size=10, bold=False, italic=False, tab=False):
    lead = '<w:tab/>' if tab else ''
    return f'<w:r>{rpr(size, bold, italic)}{lead}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'


def paragraph(runs, *, size=10, bold=False, italic=False, align='left', before=0, after=0,
              keep=False, page=False, left=0, hanging=0, style='Normal'):
    props = (
        f'<w:pStyle w:val="{style}"/>'
        f'<w:keepNext w:val="{"true" if keep else "false"}"/>'
        f'<w:pageBreakBefore w:val="{"true" if page else "false"}"/>'
        '<w:widowControl/><w:bidi w:val="0"/>'
        f'<w:spacing w:before="{before}" w:after="{after}"/>'
        f'<w:ind w:hanging="{hanging}" w:left="{left}"/>'
        f'<w:jc w:val="{align}"/>{rpr(size, bold, italic)}'
    )
    return f'<w:p><w:pPr>{props}</w:pPr>{"".join(runs)}</w:p>'


def text(content, **options):
    size = options.get('size', 10)
    return paragraph([run(content, size=size, bold=options.get('bold', False),
                          italic=options.get('italic', False))], **options)


def tag(name):
    """A loop tag alone in its paragraph, which the merge removes with it."""
    return paragraph([run(name)])


# Where a loop's closing tag stands right above a table, merged tags leave no room behind: a
# paragraph at 1 pt asks for the 12 pt above the table.
def spacer(before):
    return (
        '<w:p><w:pPr><w:pStyle w:val="Normal"/><w:keepNext w:val="true"/><w:widowControl/>'
        f'<w:spacing w:before="{before}" w:after="0" w:line="20" w:lineRule="exact"/>'
        '<w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/><w:lang w:val="ro-RO"/></w:rPr></w:pPr></w:p>'
    )


def option(last):
    # Kept with the next option, the last one with nothing: a question and its options never part
    # at a page break, and the test is not one chain of kept paragraphs from start to end.
    return paragraph(
        [run('{{letter}})', bold=True), run('{{text}}', tab=True)],
        before=0, after=120 if last else 40, keep=not last, left=OPTION_INDENT, hanging=OPTION_HANG,
    )


def questions():
    return ''.join([
        tag('{{#questions}}'),
        text('{{number}}. {{text}}', bold=True, before=120, after=40, keep=True),
        tag('{{#options}}'),
        tag('{{^$last}}'),
        option(False),
        tag('{{/$last}}'),
        tag('{{#$last}}'),
        option(True),
        tag('{{/$last}}'),
        tag('{{/options}}'),
        tag('{{/questions}}'),
    ])


def table(widths, rows, margin=55):
    grid = ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths)
    return (
        '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:jc w:val="left"/>'
        '<w:tblInd w:w="0" w:type="dxa"/><w:tblLayout w:type="fixed"/>'
        f'<w:tblCellMar><w:top w:w="{margin}" w:type="dxa"/><w:left w:w="55" w:type="dxa"/>'
        f'<w:bottom w:w="{margin}" w:type="dxa"/><w:right w:w="55" w:type="dxa"/></w:tblCellMar>'
        f'</w:tblPr><w:tblGrid>{grid}</w:tblGrid>{"".join(rows)}</w:tbl>'
    )


def cell_text(content, *, bold=False, align='left', keep=False):
    return text(content, bold=bold, align=align, keep=keep, style='TableContents')


def identity(spec):
    wide = (TEXT_WIDTH - 2059) // 3
    widths = [wide, wide, TEXT_WIDTH - 2059 - 2 * wide, 2059]
    rows = []
    for first, second in spec['identity']:
        rows.append(row([
            cell(widths[0], [cell_text(first, bold=True, keep=True)], borders=ALL, valign='center'),
            cell(widths[1], [cell_text('')], borders=ALL, valign='center'),
            cell(widths[2], [cell_text(second, bold=True, keep=True)], borders=ALL, valign='center'),
            cell(widths[3], [cell_text('')], borders=ALL, valign='center'),
        ], height=HAND_SIGNATURE_ROW if first.startswith('Semnătura') else None))
    label, value = spec['result']
    rows.append(row([
        cell(widths[0], [cell_text(label, bold=True, keep=True)], borders=ALL, valign='center'),
        cell(sum(widths[1:]), [cell_text(value)], borders=ALL, span=3, valign='center'),
    ]))
    return table(widths, rows, margin=220)


def numbered(heading, value):
    """A row per question under a heading row repeated on every page: its number and `value`."""
    widths = [4251, TEXT_WIDTH - 4251]
    head = row([
        cell(width, [cell_text(title, bold=True, align='center', keep=True)], borders=ALL, valign='center')
        for width, title in zip(widths, heading)
    ], header=True)
    body = row([
        cell(widths[0], [cell_text('{{#questions}}{{number}}', align='center', keep=True)], borders=ALL,
             valign='center'),
        cell(widths[1], [cell_text(f'{value}{{{{/questions}}}}', align='center')], borders=ALL,
             valign='center'),
    ])
    return table(widths, [head, body], margin=80)


def specimen(label, *, page):
    heading = text(label, page=page, size=12, bold=True, align='center', after=240, keep=True)
    side = '<w:{0} w:val="single" w:sz="8" w:space="4" w:color="000000"/>'
    framed = ('<w:widowControl/><w:pBdr>' + ''.join(side.format(edge) for edge in ('top', 'left', 'bottom', 'right'))
              + f'</w:pBdr><w:shd w:val="clear" w:color="auto" w:fill="{HEADER_FILL}"/>')
    return heading.replace('<w:widowControl/>', framed, 1)


def body(spec, test, examinee_section=''):
    title = dict(size=12, bold=True, align='center', keep=True)
    several = dict(italic=True, align='center', keep=True)
    directions = spec['fireSeveral'] if examinee_section else spec['several']
    closing = (
        '<w:p><w:pPr><w:pStyle w:val="Normal"/><w:spacing w:before="0" w:after="0" w:line="20" '
        'w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/><w:lang w:val="ro-RO"/>'
        '</w:rPr></w:pPr></w:p>'
    )
    return ''.join([
        text(test['title'], **title),
        text(directions, **several),
        questions(),
        spacer(240),
        identity(spec),
        text('', after=120, keep=True),
        numbered(spec['answers'], ''),
        closing.replace('</w:pPr>', examinee_section + '</w:pPr>') if examinee_section else '',
        specimen(spec['specimen'], page=not examinee_section),
        text(test['title'], **title),
        text(directions, **several),
        questions(),
        text(test['keyTitle'], bold=True, align='center', before=240, after=120, keep=True),
        numbered(spec['key'], '{{keyLabels}}'),
        closing,
    ])


def examiner_section(section, parts, label):
    part = 'header4.xml'
    identifier = 'rIdExaminerHeader'
    references = r'(<w:headerReference w:type="\w+" r:id=")([^"]+)(" */>)'
    original_id = re.search(r'w:type="default" r:id="([^"]+)"', section)[1]
    rels_name = 'word/_rels/document.xml.rels'
    rels = parts[rels_name].decode('utf-8')
    original_part = re.search(rf'Id="{original_id}" [^>]*Target="([^"]+)"', rels)[1]
    header = parts[f'word/{original_part}'].decode('utf-8')
    parts[f'word/{part}'] = header.replace('>Denumire document:<', f'>{escape(label)}<', 1).encode('utf-8')
    if f'Id="{identifier}"' not in rels:
        parts[rels_name] = rels.replace(
            '</Relationships>',
            f'<Relationship Id="{identifier}" Type="{HEADER_RELATIONSHIP}" Target="{part}"/></Relationships>',
        ).encode('utf-8')
        types = parts['[Content_Types].xml'].decode('utf-8')
        parts['[Content_Types].xml'] = types.replace(
            '</Types>', f'<Override PartName="/word/{part}" ContentType="{HEADER_TYPE}"/></Types>',
        ).encode('utf-8')
    return re.sub(references, rf'\g<1>{identifier}\g<3>', section)


def write(spec, test):
    target = os.path.join(TEMPLATES, test['file'])
    with zipfile.ZipFile(target) as source:
        parts = {item: source.read(item) for item in source.namelist()}
    original = parts['word/document.xml'].decode('utf-8')
    opening = original[:original.index('<w:body>')]
    section = SECTION.search(original).group(0)
    fire = test['file'].startswith('fire/')
    examinee_section = section if fire else ''
    if fire:
        section = examiner_section(section, parts, spec['fireExaminerHeader'])
    document = f'{opening}<w:body>{body(spec, test, examinee_section)}{section}</w:body></w:document>'
    rels = re.sub(
        r'<Relationship [^>]*relationships/image"[^>]*/>', '',
        parts['word/_rels/document.xml.rels'].decode('utf-8'),
    )
    types = re.sub(
        r'<Override PartName="/word/media/[^"]*"[^>]*/>', '', parts['[Content_Types].xml'].decode('utf-8'),
    )
    house = draws_house_tables(document)
    tables_part = fire_tables_part if fire else house_tables_part
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as out:
        for item, data in parts.items():
            if item.startswith('word/media/'):
                continue
            if item == 'word/document.xml':
                data = document.encode('utf-8')
            elif item == 'word/_rels/document.xml.rels':
                data = rels.encode('utf-8')
            elif item == '[Content_Types].xml':
                data = types.encode('utf-8')
            if lays_out_as_word_2013(target) and item.endswith('.xml'):
                xml = word_2013_part(item, data.decode('utf-8'))
                data = tables_part(item, xml, house, os.path.basename(target) if fire else None).encode('utf-8')
            if fire and item == 'word/document.xml':
                data = fire_signing_space(data.decode('utf-8')).encode('utf-8')
            info = zipfile.ZipInfo(item, date_time=(2026, 10, 20, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            out.writestr(info, data)
    print(f'wrote templates/{test["file"]}')


if __name__ == '__main__':
    with open(SPEC, encoding='utf-8') as file:
        spec = json.load(file)
    for test in spec['tests']:
        if not sys.argv[1:] or test['file'] in sys.argv[1:]:
            write(spec, test)
