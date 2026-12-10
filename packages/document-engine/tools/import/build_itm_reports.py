"""Builds the templates of the semi-annual report to the ITM (ADR 051).

    pnpm --filter @ssm-usor/document-engine build-itm-reports

The standard format is anexa nr. 10 of H.G. 1425/2006 to the letter, as a Word template of the
engine in `templates/other/`: the wording of footnote *2) as H.G. 955/2010 gave it, the controls
column numbered 16 rather than a second 15, and a semester line under the title. Written as plain
OOXML in a package of its own, A4 landscape, Arial, without the set's header or footer: the report
goes to the ITM's records and carries no branding.

The Timiș format is an .xlsx drawn from the ITM's Excel model: its cell positions, labels and
fonts as the model has them, the spellings included, since the ITM asks for its file unchanged.
Written as plain SpreadsheetML into `src/itm-report-templates.ts`, base64, so the API needs no
file and no registry entry for it. Its placeholders are `{{name}}` in inline strings; the client
row is the row of `{{row.…}}` cells, which the API writes once per client.
"""

import base64
import io
import os
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SHEET = 'MODEL RAPORT'
STAMP = (2026, 12, 10, 0, 0, 0)

# The model's widths in 1/256 of a character, columns A–R as report columns 0–17. Da, Nu and
# Observații are a little wider than the model's, whose labels LibreOffice cut off. Cauza
# evenimentului takes width from Activitatea and Beneficiarul, so that a FIAM cause's longest
# words („necorespunzătoare”) fit on a line instead of breaking.
WIDTHS = [1024, 4800, 5600, 1233, 1210, 1210, 1300, 1300, 1163, 1163, 1140, 1024, 977, 3911, 5073, 1652, 3118, 2400]
COLUMNS = [chr(ord('A') + index) for index in range(18)]

FONTS = [
    ('Times New Roman', 9, False),
    ('Times New Roman', 9, True),
    ('Times New Roman', 8, False),
]

THIN = 1
# A comma before the decimals wherever the file is opened or converted, as the ITM reads it.
ROMANIAN_NUMBER = 164
# (font, border, horizontal, vertical, wrap, rotation, number format)
STYLES = {
    'plain': (0, 0, None, None, False, 0, 0),
    'header': (0, 0, 'left', 'center', False, 0, 0),
    'title': (1, 0, 'center', 'center', False, 0, 0),
    'head': (0, THIN, 'center', 'center', True, 0, 0),
    'head_turned': (0, THIN, 'center', 'center', True, 90, 0),
    'number': (1, THIN, 'center', 'center', False, 0, 0),
    'row_text': (2, THIN, 'left', 'top', True, 0, 0),
    'row_count': (2, THIN, 'center', 'top', False, 0, ROMANIAN_NUMBER),
    'row_code': (2, THIN, 'center', 'top', False, 0, 49),
    'total_label': (1, THIN, 'center', 'center', False, 0, 0),
    'total': (1, THIN, 'center', 'center', False, 0, ROMANIAN_NUMBER),
    'blank_border': (0, THIN, None, None, False, 0, 0),
    'signature': (0, 0, 'left', 'center', False, 0, 0),
    'signature_centred': (0, 0, 'center', 'center', False, 0, 0),
}
STYLE_INDEX = {name: index for index, name in enumerate(STYLES)}

HEAD_ROWS = (12, 13, 14)
NUMBERS_ROW = 15
CLIENT_ROW = 16
TOTAL_ROW = 17
SIGNATURE_LABELS_ROW = 19
SIGNATURE_NAMES_ROW = 21

ROW_CELLS = [
    ('number', 'row_count'), ('activities', 'row_text'), ('beneficiary', 'row_text'),
    ('caen', 'row_code'), ('employees', 'row_count'), ('participants', 'row_count'),
    ('eventsYes', 'row_count'), ('eventsNo', 'row_count'), ('minorAccidents', 'row_count'),
    ('workAccidents', 'row_count'), ('commuteAccidents', 'row_count'),
    ('dangerousIncidents', 'row_count'), ('occupationalDiseases', 'row_count'),
    ('cause', 'row_text'), ('people', 'row_text'), ('hours', 'row_count'),
    ('controls', 'row_text'), ('remarks', 'row_text'),
]


def escape(text):
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def text_cell(reference, text, style):
    return (f'<c r="{reference}" s="{STYLE_INDEX[style]}" t="inlineStr"><is><t xml:space="preserve">'
            f'{escape(text)}</t></is></c>')


def number_cell(reference, value, style):
    return f'<c r="{reference}" s="{STYLE_INDEX[style]}"><v>{value}</v></c>'


def formula_cell(reference, formula, style):
    return f'<c r="{reference}" s="{STYLE_INDEX[style]}"><f>{formula}</f><v>0</v></c>'


def empty_cell(reference, style):
    return f'<c r="{reference}" s="{STYLE_INDEX[style]}"/>'


def sheet_xml():
    rows = {}
    merges = []

    def put(row, column, cell):
        rows.setdefault(row, {})[column] = cell

    def text(row, column, value, style='header', through=None):
        put(row, column, text_cell(f'{column}{row}', value, style))
        if through:
            merges.append(f'{column}{row}:{through}')

    text(1, 'A', 'ANEXA 10 la normele metodologice', through='R1')
    text(2, 'A', 'Denumirea: {{serviceName}}', through='N2')
    text(2, 'O', 'Nr {{reportNumber}} /{{reportDate}} *1)', through='R2')
    text(3, 'A', 'Loc. {{locality}}, {{address}}, județ {{county}}', through='R3')
    text(4, 'A', 'Codul poştal: {{postalCode}} , Telefon: {{phone}}……Fax: {{fax}}……Adresă de email: {{email}}',
         through='R4')
    text(5, 'A', 'Cod unic de înregistrare: {{cui}}', through='R5')
    text(6, 'A', 'Nr. inregistrare în Registrul comerţului: {{tradeRegisterNumber}} din data {{tradeRegisterDate}}',
         through='R6')
    text(7, 'A', 'Certificat de abilitare nr. {{certificateNumber}} din {{certificateDate}}', through='R7')
    text(9, 'A', 'RAPORT DE ACTIVITATE SEMESTRIAL', 'title', through='R9')
    text(10, 'A', 'Semestrul {{semesterNumber}} /{{year}}', through='R10')

    first, middle, last = HEAD_ROWS
    for row in HEAD_ROWS:
        for column in COLUMNS:
            put(row, column, empty_cell(f'{column}{row}', 'head'))

    def head(column, value, through=None, row=first, style='head'):
        text(row, column, value, style, through)

    head('A', 'Nr.\ncrt.', f'A{last}')
    head('B', 'Activitatea \ndesfăşurată\n*2)', f'B{last}')
    head('C', 'Beneficiarul', f'C{last}')
    head('D', 'Date referitoare la beneficiar', f'N{first}')
    head('O', 'Date referitoare la furnizor', f'P{first}')
    head('Q', 'Informatii referitoare la controale ale inspectorilor de muncă', f'Q{last}')
    head('R', 'Observaţii', f'R{last}')
    head('D', 'A', f'D{last}', middle)
    head('E', 'B', f'E{last}', middle)
    head('F', 'C', f'F{last}', middle)
    head('G', 'Daca s-au inregistrat evenimente', f'H{middle}', middle)
    head('I', 'Tipul evenimentelor', f'N{middle}', middle)
    head('O', 'Persoana care a efectuat activitatea', f'O{last}', middle)
    head('P', 'Timp alocat', f'P{last}', middle)
    head('G', 'Da', row=last)
    head('H', 'Nu', row=last)
    for column, label in zip('IJKLMN', ['Accidente uşoare', 'Accidente de muncă', 'Accidente de traseu sau de circulaţie',
                                        'Incidente periculoase', 'Îmbolnăviri profesionale', 'Cauza evenimentului']):
        head(column, label, row=last, style='head_turned')

    for index, column in enumerate(COLUMNS):
        put(NUMBERS_ROW, column, number_cell(f'{column}{NUMBERS_ROW}', index, 'number'))

    for column, (name, style) in zip(COLUMNS, ROW_CELLS):
        put(CLIENT_ROW, column, text_cell(f'{column}{CLIENT_ROW}', f'{{{{row.{name}}}}}', style))

    for column in COLUMNS:
        put(TOTAL_ROW, column, empty_cell(f'{column}{TOTAL_ROW}', 'blank_border'))
    text(TOTAL_ROW, 'C', 'TOTAL', 'total_label')
    for column in 'GHIJKLM':
        put(TOTAL_ROW, column, formula_cell(f'{column}{TOTAL_ROW}', f'SUM({column}{CLIENT_ROW}:{column}{CLIENT_ROW})', 'total'))
    text(TOTAL_ROW, 'O', '{{totals.people}}', 'total')
    put(TOTAL_ROW, 'P', formula_cell(f'P{TOTAL_ROW}', f'SUM(P{CLIENT_ROW}:P{CLIENT_ROW})', 'total'))

    text(SIGNATURE_LABELS_ROW, 'B', 'Titularul certificatului *3)', 'signature')
    text(SIGNATURE_LABELS_ROW, 'P', 'Conducătorul serviciului extern', 'signature_centred', f'R{SIGNATURE_LABELS_ROW}')
    text(SIGNATURE_NAMES_ROW, 'C', '{{legalRepresentative}}', 'signature')
    text(SIGNATURE_NAMES_ROW, 'P', '{{headOfServiceName}}', 'signature_centred', f'R{SIGNATURE_NAMES_ROW}')

    heights = {first: 255, middle: 1095, last: 1710}
    row_xml = []
    for number in sorted(rows):
        height = f' ht="{heights[number] / 20:g}" customHeight="1"' if number in heights else ''
        cells = ''.join(rows[number][column] for column in COLUMNS if column in rows[number])
        row_xml.append(f'<row r="{number}"{height}>{cells}</row>')
    columns = ''.join(
        f'<col min="{index + 1}" max="{index + 1}" width="{width / 256:.4g}" customWidth="1"/>'
        for index, width in enumerate(WIDTHS)
    )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
        f'<dimension ref="A1:R{SIGNATURE_NAMES_ROW}"/>'
        '<sheetViews><sheetView workbookViewId="0" zoomScale="100"/></sheetViews>'
        '<sheetFormatPr defaultRowHeight="12"/>'
        f'<cols>{columns}</cols>'
        f'<sheetData>{"".join(row_xml)}</sheetData>'
        f'<mergeCells count="{len(merges)}">{"".join(f"<mergeCell ref=\"{ref}\"/>" for ref in merges)}</mergeCells>'
        '<printOptions horizontalCentered="1"/>'
        '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>'
        '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
        '</worksheet>'
    )


def styles_xml():
    fonts = ''.join(
        f'<font>{"<b/>" if bold else ""}<sz val="{size}"/><name val="{name}"/><family val="1"/><charset val="238"/></font>'
        for name, size, bold in FONTS
    )
    side = '<{0} style="thin"><color indexed="64"/></{0}>'
    borders = (
        '<border><left/><right/><top/><bottom/><diagonal/></border>'
        f'<border>{"".join(side.format(name) for name in ("left", "right", "top", "bottom"))}<diagonal/></border>'
    )
    xfs = []
    for font, border, horizontal, vertical, wrap, rotation, number_format in STYLES.values():
        alignment = ''.join([
            f' horizontal="{horizontal}"' if horizontal else '',
            f' vertical="{vertical}"' if vertical else '',
            ' wrapText="1"' if wrap else '',
            f' textRotation="{rotation}"' if rotation else '',
        ])
        xfs.append(
            f'<xf numFmtId="{number_format}" fontId="{font}" fillId="0" borderId="{border}" xfId="0"'
            f'{" applyNumberFormat=\"1\"" if number_format else ""} applyFont="1"'
            f'{" applyBorder=\"1\"" if border else ""}'
            + (f' applyAlignment="1"><alignment{alignment}/></xf>' if alignment else '/>')
        )
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f'<numFmts count="1"><numFmt numFmtId="{ROMANIAN_NUMBER}" formatCode="[$-418]General"/></numFmts>'
        f'<fonts count="{len(FONTS)}">{fonts}</fonts>'
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        f'<borders count="2">{borders}</borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        f'<cellXfs count="{len(xfs)}">{"".join(xfs)}</cellXfs>'
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        '</styleSheet>'
    )


def workbook_xml():
    quoted = f"'{SHEET}'"
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<bookViews><workbookView/></bookViews>'
        f'<sheets><sheet name="{SHEET}" sheetId="1" r:id="rId1"/></sheets>'
        '<definedNames>'
        f'<definedName name="_xlnm.Print_Area" localSheetId="0">{quoted}!$A$1:$R${SIGNATURE_NAMES_ROW}</definedName>'
        f'<definedName name="_xlnm.Print_Titles" localSheetId="0">{quoted}!${HEAD_ROWS[0]}:${NUMBERS_ROW}</definedName>'
        '</definedNames>'
        # A sheet edited by hand adds up again when it is opened.
        '<calcPr calcId="191029" fullCalcOnLoad="1"/>'
        '</workbook>'
    )


CONTENT_TYPES = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    '<Default Extension="xml" ContentType="application/xml"/>'
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
    '</Types>'
)
ROOT_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
    '</Relationships>'
)
WORKBOOK_RELS = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    '</Relationships>'
)
CORE = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    '<dc:title>Raport de activitate semestrial</dc:title>'
    '</cp:coreProperties>'
)
APP = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"/>'
)


def timis_workbook():
    parts = {
        '[Content_Types].xml': CONTENT_TYPES,
        '_rels/.rels': ROOT_RELS,
        'docProps/core.xml': CORE,
        'docProps/app.xml': APP,
        'xl/workbook.xml': workbook_xml(),
        'xl/_rels/workbook.xml.rels': WORKBOOK_RELS,
        'xl/styles.xml': styles_xml(),
        'xl/worksheets/sheet1.xml': sheet_xml(),
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as out:
        for name, xml in parts.items():
            info = zipfile.ZipInfo(name, date_time=STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            out.writestr(info, xml.encode('utf-8'))
    return buffer.getvalue()


def write_module(workbooks):
    path = os.path.join(ROOT, 'src', 'itm-report-templates.ts')
    with open(path, 'w', encoding='utf8') as file:
        file.write('// Written by tools/import/build_itm_reports.py.\n\n')
        file.write("export type ItmWorkbookFormat = 'timis';\n\n")
        file.write('const encoded: Record<ItmWorkbookFormat, string> = {\n')
        for name, data in workbooks.items():
            text = base64.b64encode(data).decode('ascii')
            lines = [text[index:index + 100] for index in range(0, len(text), 100)]
            file.write(f'  {name}:\n')
            file.write('\n'.join(f"    '{line}'{' +' if index < len(lines) - 1 else ','}" for index, line in enumerate(lines)))
            file.write('\n')
        file.write('};\n\nexport function itmWorkbookTemplate(format: ItmWorkbookFormat): Uint8Array {\n')
        file.write('  return Uint8Array.from(atob(encoded[format]), (char) => char.charCodeAt(0));\n}\n')
    print(os.path.relpath(path, ROOT))


WORD_MAIN = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
RELATIONSHIPS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PAGE_WIDTH, PAGE_HEIGHT, MARGIN = 16838, 11906, 720
TEXT_WIDTH = PAGE_WIDTH - 2 * MARGIN
# Report columns 0–17; Observații takes what is left of the line.
WORD_WIDTHS = [420, 1800, 1650, 560, 560, 560, 500, 500, 740, 740, 760, 760, 800, 1200, 1100, 640, 1100]
WORD_WIDTHS.append(TEXT_WIDTH - sum(WORD_WIDTHS))
WORD_LINE = '<w:{side} w:val="single" w:sz="4" w:space="0" w:color="000000"/>'
TABLE_SIZE = 8


def w_run(text, size=10, bold=False):
    return (
        '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
        + ('<w:b/><w:bCs/>' if bold else '')
        + f'<w:sz w:val="{size * 2}"/><w:szCs w:val="{size * 2}"/><w:lang w:val="ro-RO"/></w:rPr>'
        f'<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'
    )


def w_paragraph(content='', *, align='left', before=0, after=0, keep=False, tabs=(), size=10):
    """`content` is text, or runs already written."""
    runs = content if content.startswith('<w:r>') or not content else w_run(content, size)
    stops = ''.join(f'<w:tab w:val="{kind}" w:pos="{position}"/>' for kind, position in tabs)
    return (
        '<w:p><w:pPr>'
        + ('<w:keepNext/>' if keep else '')
        + (f'<w:tabs>{stops}</w:tabs>' if stops else '')
        + f'<w:spacing w:before="{before}" w:after="{after}"/><w:jc w:val="{align}"/>'
        f'<w:rPr><w:sz w:val="{size * 2}"/><w:szCs w:val="{size * 2}"/><w:lang w:val="ro-RO"/></w:rPr>'
        f'</w:pPr>{runs}</w:p>'
    )


def w_tab():
    return '<w:r><w:tab/></w:r>'


def w_cell(width, text='', *, span=1, merge=None, bold=False, align='center', valign='center', turned=False,
           borders=True):
    lines = text.split('\n')
    paragraphs = ''.join(w_paragraph(w_run(line, TABLE_SIZE, bold) if line else '', align=align, size=TABLE_SIZE)
                         for line in lines)
    sides = ''.join(WORD_LINE.format(side=side) for side in ('top', 'left', 'bottom', 'right')) if borders else ''
    return (
        f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>'
        + (f'<w:gridSpan w:val="{span}"/>' if span > 1 else '')
        + (f'<w:vMerge w:val="{merge}"/>' if merge else '')
        + f'<w:tcBorders>{sides}</w:tcBorders>'
        + ('<w:textDirection w:val="btLr"/>' if turned else '')
        + f'<w:vAlign w:val="{valign}"/></w:tcPr>{paragraphs}</w:tc>'
    )


def w_row(cells, *, head=False, height=None):
    properties = '<w:cantSplit/>' + ('<w:tblHeader/>' if head else '')
    if height:
        properties += f'<w:trHeight w:val="{height}" w:hRule="atLeast"/>'
    return f'<w:tr><w:trPr>{properties}</w:trPr>{"".join(cells)}</w:tr>'


def w_table(widths, rows, *, borders=True):
    grid = ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths)
    return (
        f'<w:tbl><w:tblPr><w:tblW w:w="{sum(widths)}" w:type="dxa"/><w:jc w:val="center"/>'
        '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="28" w:type="dxa"/>'
        '<w:left w:w="40" w:type="dxa"/><w:bottom w:w="28" w:type="dxa"/><w:right w:w="40" w:type="dxa"/>'
        f'</w:tblCellMar></w:tblPr><w:tblGrid>{grid}</w:tblGrid>{"".join(rows)}</w:tbl>'
    )


def report_table():
    w = WORD_WIDTHS

    def span(start, end):
        return sum(w[start:end + 1])

    first = [
        w_cell(w[0], 'Nr.\ncrt.', merge='restart'),
        w_cell(w[1], 'Activitatea desfășurată*2)', merge='restart'),
        w_cell(w[2], 'Beneficiarul', merge='restart'),
        w_cell(span(3, 13), 'Date referitoare la beneficiar', span=11),
        w_cell(span(14, 15), 'Date referitoare la furnizor', span=2),
        w_cell(w[16], 'Informații referitoare la controale ale inspectorilor de muncă', merge='restart'),
        w_cell(w[17], 'Observații', merge='restart'),
    ]
    second = [
        w_cell(w[0], merge='continue'), w_cell(w[1], merge='continue'), w_cell(w[2], merge='continue'),
        w_cell(w[3], 'A', merge='restart'), w_cell(w[4], 'B', merge='restart'), w_cell(w[5], 'C', merge='restart'),
        w_cell(span(6, 7), 'Dacă s-au înregistrat evenimente', span=2),
        w_cell(span(8, 13), 'Tipul evenimentelor', span=6),
        w_cell(w[14], 'Persoana care a efectuat activitatea', merge='restart'),
        w_cell(w[15], 'Timp alocat', merge='restart'),
        w_cell(w[16], merge='continue'), w_cell(w[17], merge='continue'),
    ]
    third = (
        [w_cell(w[index], merge='continue') for index in range(6)]
        + [w_cell(w[6], 'DA'), w_cell(w[7], 'NU')]
        + [w_cell(w[8 + index], label, turned=True) for index, label in enumerate([
            'Accidente ușoare', 'Accidente de muncă', 'Accidente de traseu sau de circulație',
            'Incidente periculoase', 'Îmbolnăviri profesionale'])]
        + [w_cell(w[13], 'Cauza evenimentului')]
        + [w_cell(w[index], merge='continue') for index in range(14, 18)]
    )
    numbers = [w_cell(w[index], str(index), bold=True) for index in range(18)]
    fields = ['number', 'activities', 'beneficiary', 'caen', 'employees', 'participants', 'yesMark', 'noMark',
              'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases',
              'cause', 'people', 'hours', 'controls', 'remarks']
    left = {'activities', 'beneficiary', 'cause', 'people', 'controls', 'remarks'}
    client = []
    for index, field in enumerate(fields):
        text = f'{{{{{field}}}}}'
        if index == 0:
            text = '{{#rows}}' + text
        if index == len(fields) - 1:
            text += '{{/rows}}'
        client.append(w_cell(w[index], text, align='left' if field in left else 'center', valign='top'))
    totals = (
        [w_cell(span(0, 7), 'TOTAL:', span=8, bold=True, align='left')]
        + [w_cell(w[8 + index], f'{{{{totals.{field}}}}}', bold=True) for index, field in enumerate([
            'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases'])]
        + [w_cell(w[13])]
        + [w_cell(w[14], '{{totals.people}}', bold=True), w_cell(w[15], '{{totals.hours}}', bold=True)]
        + [w_cell(w[16]), w_cell(w[17])]
    )
    return w_table(w, [
        w_row(first, head=True),
        w_row(second, head=True, height=300),
        w_row(third, head=True, height=1900),
        w_row(numbers, head=True),
        w_row(client),
        w_row(totals),
    ])


def signatures():
    # Tabs rather than a table of two cells: LibreOffice keeps paragraphs with the next one, but
    # not a table, and the signatures would stay behind when the legend under them moves on.
    stops = [('center', TEXT_WIDTH // 4), ('center', TEXT_WIDTH * 3 // 4)]

    def line(left, right, before=0):
        return w_paragraph(w_tab() + w_run(left) + w_tab() + w_run(right), before=before, keep=True, tabs=stops)

    return (
        line('Titularul certificatului*3)', 'Conducătorul serviciului extern', before=240)
        + line('', 'de prevenire și protecție*4)')
        + line('{{header.legalRepresentative}}', '{{header.headOfServiceName}}', before=600)
    )


def report_body():
    header = [
        w_paragraph('ANEXA nr. 10', align='right'),
        w_paragraph('la normele metodologice', align='right', after=200),
        w_paragraph(w_run('Denumirea: {{header.serviceName}}') + w_tab()
                    + w_run('Nr. {{header.reportNumber}}/{{header.reportDate}}*1)'), tabs=[('right', TEXT_WIDTH)]),
        w_paragraph('Sediu: {{header.address}}, {{header.locality}}, județul {{header.county}}'),
        w_paragraph('Codul poștal: {{header.postalCode}}   Telefon: {{header.phone}}   Fax: {{header.fax}}'),
        w_paragraph('Cod unic de înregistrare: {{header.cui}}'),
        w_paragraph('Nr. înregistrare în Registrul comerțului: {{header.tradeRegisterNumber}} din data '
                    '{{header.tradeRegisterDate}}'),
        w_paragraph('Certificat de abilitare nr. {{header.certificateNumber}} din {{header.certificateDate}}',
                    after=240),
        w_paragraph(w_run('RAPORT DE ACTIVITATE SEMESTRIAL', 12, bold=True), align='center', keep=True),
        w_paragraph('Semestrul {{semester.label}} anul {{semester.year}}', align='center', after=200, keep=True),
    ]
    legend = [
        w_paragraph('SEMNIFICAȚIA COLOANELOR DIN TABEL ESTE URMĂTOAREA:', before=240, size=9, keep=True),
        w_paragraph('A – Profilul de activitate;', size=9, keep=True),
        w_paragraph('B – Numărul total de salariați;', size=9, keep=True),
        w_paragraph('C – Numărul de participanți la activitatea desfășurată.', size=9, keep=True),
    ]
    notes = [
        w_paragraph('*1) Numărul de înregistrare la emitent.', before=120, size=8, keep=True),
        w_paragraph('*2) Se vor completa activitățile de prevenire și protecție desfășurate, dintre cele prevăzute la '
                    'art. 15 din normele metodologice.', size=8, keep=True),
        w_paragraph('*3) Se va specifica funcția, numele și prenumele reprezentantului legal al titularului și va '
                    'purta semnătură și ștampilă.', size=8, keep=True),
        w_paragraph('*4) Numele și prenumele conducătorului și semnătura.', size=8),
    ]
    return ''.join(header) + report_table() + signatures() + ''.join(legend) + ''.join(notes)


WORD_PARTS = {
    '[Content_Types].xml': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
        '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>'
        '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>'
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
        '</Types>'
    ),
    '_rels/.rels': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
        '</Relationships>'
    ),
    'word/_rels/document.xml.rels': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>'
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>'
        '</Relationships>'
    ),
    'word/styles.xml': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<w:styles xmlns:w="{WORD_MAIN}"><w:docDefaults><w:rPrDefault><w:rPr>'
        '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
        '<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ro-RO" w:eastAsia="ro-RO" w:bidi="ar-SA"/>'
        '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults>'
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>'
        '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/></w:rPr></w:style>'
        '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/>'
        '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/>'
        '<w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/>'
        '</w:tblCellMar></w:tblPr></w:style></w:styles>'
    ),
    'word/settings.xml': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<w:settings xmlns:w="{WORD_MAIN}"><w:zoom w:percent="100"/><w:defaultTabStop w:val="709"/>'
        '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" '
        'w:val="15"/></w:compat></w:settings>'
    ),
    'word/fontTable.xml': (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<w:fonts xmlns:w="{WORD_MAIN}"><w:font w:name="Arial"><w:charset w:val="00"/>'
        '<w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font></w:fonts>'
    ),
    'docProps/core.xml': CORE,
    'docProps/app.xml': APP,
}


def standard_document():
    section = (
        f'<w:sectPr><w:pgSz w:orient="landscape" w:w="{PAGE_WIDTH}" w:h="{PAGE_HEIGHT}"/>'
        f'<w:pgMar w:top="{MARGIN}" w:right="{MARGIN}" w:bottom="{MARGIN}" w:left="{MARGIN}" '
        'w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<w:document xmlns:w="{WORD_MAIN}" xmlns:r="{RELATIONSHIPS}"><w:body>{report_body()}{section}</w:body>'
        '</w:document>'
    )
    target = os.path.join(ROOT, 'templates', 'other', 'itm_semiannual_report.docx')
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as out:
        for name, xml in {**WORD_PARTS, 'word/document.xml': document}.items():
            info = zipfile.ZipInfo(name, date_time=STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            out.writestr(info, xml.encode('utf-8'))
    print(os.path.relpath(target, ROOT))


def main():
    standard_document()
    write_module({'timis': timis_workbook()})


if __name__ == '__main__':
    main()
