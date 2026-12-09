"""Builds the templates of the semi-annual report to the ITM (ADR 051).

    pnpm --filter @ssm-usor/document-engine build-itm-reports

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
# Observații are a little wider than the model's, whose labels LibreOffice cut off.
WIDTHS = [1024, 5445, 7028, 1233, 1210, 1210, 1100, 1100, 1163, 1163, 1140, 1024, 977, 1838, 5073, 1652, 3118, 2400]
COLUMNS = [chr(ord('A') + index) for index in range(18)]

FONTS = [
    ('Times New Roman', 9, False),
    ('Times New Roman', 9, True),
    ('Times New Roman', 8, False),
]

THIN = 1
# (font, border, horizontal, vertical, wrap, rotation, number format)
STYLES = {
    'plain': (0, 0, None, None, False, 0, 0),
    'header': (0, 0, 'left', 'center', False, 0, 0),
    'title': (1, 0, 'center', 'center', False, 0, 0),
    'head': (0, THIN, 'center', 'center', True, 0, 0),
    'head_turned': (0, THIN, 'center', 'center', True, 90, 0),
    'number': (1, THIN, 'center', 'center', False, 0, 0),
    'row_text': (2, THIN, 'left', 'top', True, 0, 0),
    'row_count': (2, THIN, 'center', 'top', False, 0, 0),
    'row_code': (2, THIN, 'center', 'top', False, 0, 49),
    'total_label': (1, THIN, 'center', 'center', False, 0, 0),
    'total': (1, THIN, 'center', 'center', False, 0, 0),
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
    '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
    '<Application>SSM Usor</Application></Properties>'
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


def main():
    write_module({'timis': timis_workbook()})


if __name__ == '__main__':
    main()
