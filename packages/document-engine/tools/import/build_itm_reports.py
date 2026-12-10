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
import math
import os
import zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
STAMP = (2026, 12, 10, 0, 0, 0)
COLUMNS = [chr(ord('A') + index) for index in range(18)]

THIN = 1
# A comma before the decimals wherever the file is opened or converted, as the ITM reads it.
ROMANIAN_NUMBER = 164

# Each format's two signature labels, line by line, exactly as its template prints them. Signing
# finds them on the converted pages of an Excel format, where the rows above move them.
SIGNATURE_LABELS = {
    'standard': {
        'holder': ['Titularul certificatului*3)'],
        'head': ['Conducătorul serviciului extern', 'de prevenire și protecție*4)'],
    },
    'timis': {
        'holder': ['Titularul certificatului *3)'],
        'head': ['Conducătorul serviciului extern'],
    },
    'bihor': {
        'holder': ['Titularul certificatului *3)'],
        'head': ['Conducătorul serviciului extern', 'de prevenire şi protecţie *4)'],
    },
    'caras_severin': {
        'holder': ['Titularul certificatului*2),'],
        'head': ['Conducătorul serviciului extern de prevenire şi protecţie*3),'],
    },
    'brasov': {
        'holder': ['Titularul certificatului:*3)'],
        'head': ['Conducătorul serviciului extern de prevenire şi protecţie,*4)'],
    },
}

# Each slot's signature field, in a Word template's form and in what the app adds to a workbook's PDF.
SIGNATURE_FIELDS = {
    'legal_representative': 'itm_sig_legal_representative',
    'head_of_service': 'itm_sig_head_of_service',
}
# Points; the signer's three lines of appearance need 34 of the height.
SIGNATURE_FIELD_WIDTH = 170
SIGNATURE_FIELD_HEIGHT = 40


def field_margin(page_margin, rows):
    """
    The bottom margin, in points, a workbook's field keeps: the page's own (`page_margin`, in
    inches) and what the rows from the label's through the name's (`rows`, in points) hold beyond
    the field. A field placed under a label at the foot of a page would otherwise stay there while
    the name under it goes to the next page.
    """
    return math.ceil(page_margin * 72 + rows - SIGNATURE_FIELD_HEIGHT)

ROW_FIELDS = [
    'number', 'activities', 'beneficiary', 'caen', 'employees', 'participants', 'eventsYes', 'eventsNo',
    'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases',
    'cause', 'people', 'hours', 'controls', 'remarks',
]


def escape(text):
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


class Sheet:
    """One worksheet of inline strings, its cells kept by row and column."""

    def __init__(self, styles):
        self.index = {name: index for index, name in enumerate(styles)}
        self.rows = {}
        self.merges = []

    def put(self, row, column, cell):
        self.rows.setdefault(row, {})[column] = cell

    def text(self, row, column, value, style, through=None):
        self.put(row, column, (f'<c r="{column}{row}" s="{self.index[style]}" t="inlineStr"><is>'
                               f'<t xml:space="preserve">{escape(value)}</t></is></c>'))
        if through:
            self.merges.append(f'{column}{row}:{through}')

    def number(self, row, column, value, style):
        self.put(row, column, f'<c r="{column}{row}" s="{self.index[style]}"><v>{value}</v></c>')

    def formula(self, row, column, formula, style):
        self.put(row, column, f'<c r="{column}{row}" s="{self.index[style]}"><f>{formula}</f><v>0</v></c>')

    def empty(self, row, column, style):
        self.put(row, column, f'<c r="{column}{row}" s="{self.index[style]}"/>')

    def xml(self, *, widths, heights, last_row, default_height, margins):
        row_xml = []
        for number in sorted(set(self.rows) | set(heights)):
            height = f' ht="{heights[number] / 20:g}" customHeight="1"' if number in heights else ''
            cells = self.rows.get(number, {})
            row_xml.append(f'<row r="{number}"{height}>{"".join(cells[column] for column in COLUMNS if column in cells)}</row>')
        columns = ''.join(
            f'<col min="{index + 1}" max="{index + 1}" width="{width / 256:.4g}" customWidth="1"/>'
            for index, width in enumerate(widths)
        )
        merges = ''.join(f'<mergeCell ref="{ref}"/>' for ref in self.merges)
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
            f'<dimension ref="A1:R{last_row}"/>'
            '<sheetViews><sheetView workbookViewId="0" zoomScale="100"/></sheetViews>'
            f'<sheetFormatPr defaultRowHeight="{default_height}"/>'
            f'<cols>{columns}</cols>'
            f'<sheetData>{"".join(row_xml)}</sheetData>'
            f'<mergeCells count="{len(self.merges)}">{merges}</mergeCells>'
            '<printOptions horizontalCentered="1"/>'
            f'<pageMargins {margins}/>'
            '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>'
            '</worksheet>'
        )


def styles_xml(fonts, styles):
    """`fonts`: (name, size, bold, family); `styles`: (font, border, horizontal, vertical, wrap,
    rotation, number format) by name."""
    font_xml = ''.join(
        f'<font>{"<b/>" if bold else ""}<sz val="{size}"/><name val="{name}"/><family val="{family}"/>'
        '<charset val="238"/></font>'
        for name, size, bold, family in fonts
    )
    side = '<{0} style="thin"><color indexed="64"/></{0}>'
    borders = (
        '<border><left/><right/><top/><bottom/><diagonal/></border>'
        f'<border>{"".join(side.format(name) for name in ("left", "right", "top", "bottom"))}<diagonal/></border>'
    )
    xfs = []
    for font, border, horizontal, vertical, wrap, rotation, number_format in styles.values():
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
        f'<fonts count="{len(fonts)}">{font_xml}</fonts>'
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        f'<borders count="2">{borders}</borders>'
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        f'<cellXfs count="{len(xfs)}">{"".join(xfs)}</cellXfs>'
        '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
        '</styleSheet>'
    )


def workbook_xml(sheet_name, last_row, title_rows):
    quoted = f"'{sheet_name}'"
    first, last = title_rows
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<bookViews><workbookView/></bookViews>'
        f'<sheets><sheet name="{sheet_name}" sheetId="1" r:id="rId1"/></sheets>'
        '<definedNames>'
        f'<definedName name="_xlnm.Print_Area" localSheetId="0">{quoted}!$A$1:$R${last_row}</definedName>'
        f'<definedName name="_xlnm.Print_Titles" localSheetId="0">{quoted}!${first}:${last}</definedName>'
        '</definedNames>'
        # A sheet edited by hand adds up again when it is opened.
        '<calcPr calcId="191029" fullCalcOnLoad="1"/>'
        '</workbook>'
    )


# The Timiș model's widths in 1/256 of a character, columns A–R as report columns 0–17. Da, Nu and
# Observații are a little wider than the model's, whose labels LibreOffice cut off. Cauza
# evenimentului takes width from Activitatea and Beneficiarul, so that a FIAM cause's longest
# words („necorespunzătoare”) fit on a line instead of breaking.
TIMIS_WIDTHS = [1024, 4800, 5600, 1233, 1210, 1210, 1300, 1300, 1163, 1163, 1140, 1024, 977, 3911, 5073, 1652, 3118, 2400]
TIMIS_FONTS = [
    ('Times New Roman', 9, False, 1),
    ('Times New Roman', 9, True, 1),
    ('Times New Roman', 8, False, 1),
]
# (font, border, horizontal, vertical, wrap, rotation, number format)
TIMIS_STYLES = {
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
TIMIS_ROW_STYLES = [
    'row_count', 'row_text', 'row_text', 'row_code', 'row_count', 'row_count', 'row_count', 'row_count',
    'row_count', 'row_count', 'row_count', 'row_count', 'row_count', 'row_text', 'row_text', 'row_count',
    'row_text', 'row_text',
]


def timis_sheet():
    sheet = Sheet(TIMIS_STYLES)
    head_rows = first, middle, last = (12, 13, 14)
    numbers_row, client_row, total_row = 15, 16, 17
    labels_row, room_row, names_row = 19, 20, 21
    room, bottom = 900, 0.5
    text = sheet.text

    text(1, 'A', 'ANEXA 10 la normele metodologice', 'header', through='R1')
    text(2, 'A', 'Denumirea: {{serviceName}}', 'header', through='N2')
    text(2, 'O', 'Nr {{reportNumber}} /{{reportDate}} *1)', 'header', through='R2')
    text(3, 'A', 'Loc. {{locality}}, {{address}}, județ {{county}}', 'header', through='R3')
    text(4, 'A', 'Codul poştal: {{postalCode}} , Telefon: {{phone}}……Fax: {{fax}}……Adresă de email: {{email}}',
         'header', through='R4')
    text(5, 'A', 'Cod unic de înregistrare: {{cui}}', 'header', through='R5')
    text(6, 'A', 'Nr. inregistrare în Registrul comerţului: {{tradeRegisterNumber}} din data {{tradeRegisterDate}}',
         'header', through='R6')
    text(7, 'A', 'Certificat de abilitare nr. {{certificateNumber}} din {{certificateDate}}', 'header', through='R7')
    text(9, 'A', 'RAPORT DE ACTIVITATE SEMESTRIAL', 'title', through='R9')
    text(10, 'A', 'Semestrul {{semesterNumber}} /{{year}}', 'header', through='R10')

    for row in head_rows:
        for column in COLUMNS:
            sheet.empty(row, column, 'head')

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
        sheet.number(numbers_row, column, index, 'number')

    for column, name, style in zip(COLUMNS, ROW_FIELDS, TIMIS_ROW_STYLES):
        text(client_row, column, f'{{{{row.{name}}}}}', style)

    for column in COLUMNS:
        sheet.empty(total_row, column, 'blank_border')
    text(total_row, 'C', 'TOTAL', 'total_label')
    for column in 'GHIJKLM':
        sheet.formula(total_row, column, f'SUM({column}{client_row}:{column}{client_row})', 'total')
    text(total_row, 'O', '{{totals.people}}', 'total')
    sheet.formula(total_row, 'P', f'SUM(P{client_row}:P{client_row})', 'total')

    labels = SIGNATURE_LABELS['timis']
    text(labels_row, 'B', labels['holder'][0], 'signature')
    text(labels_row, 'P', labels['head'][0], 'signature_centred', f'R{labels_row}')
    text(names_row, 'C', '{{legalRepresentative}}', 'signature')
    text(names_row, 'P', '{{headOfServiceName}}', 'signature_centred', f'R{names_row}')

    return {
        'name': 'MODEL RAPORT',
        'title_rows': (first, numbers_row),
        'last_row': names_row,
        'labels_row': labels_row,
        'field_margin': field_margin(bottom, 12 + room / 20 + 12),
        'styles': styles_xml(TIMIS_FONTS, TIMIS_STYLES),
        # The room row leaves room to sign by hand, and for the fields the app adds under the labels.
        'sheet': sheet.xml(widths=TIMIS_WIDTHS, heights={first: 255, middle: 1095, last: 1710, room_row: room},
                           last_row=names_row, default_height=12,
                           margins=f'left="0.4" right="0.4" top="0.5" bottom="{bottom}" header="0.3" footer="0.3"'),
    }


# The widths of the Bihor model's filled example, columns A–R as report columns 0–17, with
# Activitatea as wide as the blank model has it. Its labels and footnotes keep the model's
# spellings, as Timiș's do, since the ITM loads the file into its database.
BIHOR_WIDTHS = [1243, 2998, 3510, 1755, 1170, 1280, 1389, 1316, 2450, 2523, 2523, 2779, 3218, 5888, 2889, 1755, 3181, 1609]
BIHOR_FONTS = [
    ('Calibri', 11, False, 2),
    ('Calibri', 11, True, 2),
    ('Calibri', 9, False, 2),
    ('Calibri', 9, True, 2),
]
BIHOR_STYLES = {
    'plain': (0, 0, None, None, False, 0, 0),
    'header': (1, 0, 'left', 'center', False, 0, 0),
    'header_right': (1, 0, 'right', 'center', False, 0, 0),
    'title': (1, 0, 'center', 'center', False, 0, 0),
    'head': (1, THIN, 'center', 'center', True, 0, 0),
    'head_turned': (1, THIN, 'center', 'center', True, 90, 0),
    'number': (0, THIN, 'center', 'center', False, 0, 0),
    'row_text': (0, THIN, 'left', 'center', True, 0, 0),
    'row_centred': (0, THIN, 'center', 'center', True, 0, 0),
    'row_count': (0, THIN, 'center', 'center', False, 0, ROMANIAN_NUMBER),
    'row_code': (0, THIN, 'center', 'center', False, 0, 49),
    'total_label': (1, THIN, 'center', 'center', False, 0, 0),
    'total': (1, THIN, 'center', 'center', False, 0, ROMANIAN_NUMBER),
    'blank_border': (0, THIN, None, None, False, 0, 0),
    'signature': (1, 0, 'left', 'center', False, 0, 0),
    'signature_centred': (1, 0, 'center', 'center', True, 0, 0),
    'signature_name': (0, 0, 'left', 'bottom', False, 0, 0),
    'signature_name_centred': (0, 0, 'center', 'bottom', False, 0, 0),
    'legend_title': (3, 0, 'left', 'center', False, 0, 0),
    'legend': (2, 0, 'left', 'center', True, 0, 0),
}
BIHOR_ROW_STYLES = [
    'row_count', 'row_centred', 'row_centred', 'row_code', 'row_count', 'row_count', 'row_count', 'row_count',
    'row_count', 'row_count', 'row_count', 'row_count', 'row_count', 'row_text', 'row_centred', 'row_count',
    'row_centred', 'row_text',
]
BIHOR_LEGEND = [
    ('SEMNIFICAŢIA COLOANELOR DIN TABEL ESTE URMĂTOAREA:', None),
    ('A = Profilul de activitate, cod CAEN', None),
    ('B = Numărul total de salariaţi', None),
    ('C = Numărul de participanţi la activitatea desfăşurată, numărul de persoane beneficiare de activitate.', None),
    ('*1) Numărul de înregistrare la emitent', None),
    ('*2) Se vor completa activităţile de prevenire şi protecţie desfăşurate, dintre cele prevăzute la art. 15 (1) '
     'din normele metodologice, menţionând punctele. În situaţia în care prestarea de servicii se face pe mai multe '
     'activităţi, acestea se vor cumula într-o singură coloană.', 480),
    ('*3) Se va specifica funcţia, numele şi prenumele reprezentantului legal, al titularului şi va purta semnătura '
     'şi ştampila.', None),
    ('*4) Numele şi prenumele conducătorului şi semnătura.', None),
    ('*5.1) Dacă s-au înregistrat evenimente - dacă DA, se trece numărul de evenimente înregistrate; dacă NU, se trece '
     'cifra 0 (zero).', None),
    ('*5.2.) Tipul evenimentelor - se vor trece în cifre astfel încât coloana 6 = '
     'col. 8 + col. 9 + col. 10 + col. 11 + col. 12 + col. 17.\nÎn situaţia în care la termenul de raportare există un eveniment '
     'declarat dar nu a fost stabilit caracterul acestuia, va fi evidenţiat acest aspect în rubrica observaţii.', 480),
    ('*5.3.) Dacă sunt înregistrate mai multe evenimente la cauză se va trece sintagma "conform P.V. cercetare avizat '
     'şi înregistrat nr./data"', None),
    ('*6.1) Persoana care a efectuat activitatea - nume/prenume/funcţia.', None),
    ('*6.2) Timp alocat - se consideră timpul utilizat de persoana care a efectuat activitatea/activităţile '
     'desfăşurate (nr. de ore x 6 luni)', None),
    ('*7) Informaţii referitoare la controale ale inspectorilor de muncă - se va trece numărul şi data procesului '
     'verbal de control, precum şi numele/prenumele inspectorului de muncă (ultimul control din ultimii 3 ani).', None),
]


def bihor_sheet():
    sheet = Sheet(BIHOR_STYLES)
    head_rows = first, middle, last = (12, 13, 14)
    numbers_row, client_row, total_row = 15, 16, 17
    holder_row, holder_name_row, head_row, head_name_row = 19, 20, 21, 23
    legend_row = 25
    text = sheet.text
    # The model's empty rows kept, low.
    spacer = 120
    # Each name at the foot of a row tall enough to sign above it, by hand or in the field the app
    # adds under the label.
    names, bottom = 1600, 0.3
    heights = {8: spacer, 9: spacer, 11: spacer, first: 585, middle: 1150, last: 1100, total_row + 1: spacer,
               holder_name_row: names, head_name_row: names, head_name_row + 1: spacer}

    text(1, 'A', 'Nr. {{reportNumber}} / {{reportDate}} *1)', 'header_right', through='R1')
    text(2, 'A', 'Denumirea: {{serviceName}}', 'header', through='R2')
    text(3, 'A', 'CUI: {{cui}}', 'header', through='R3')
    text(4, 'A', 'Sediu: {{address}}, {{locality}}, județ {{county}}', 'header', through='R4')
    text(5, 'A', 'Codul poştal: {{postalCode}}   Telefon: {{phone}}   Fax: {{fax}}   E-mail: {{email}}', 'header',
         through='R5')
    text(6, 'A', 'Nr. înregistrare în Registrul comerţului: {{tradeRegisterNumber}} din data {{tradeRegisterDate}}',
         'header', through='R6')
    text(7, 'A', 'Certificat de abilitare nr. {{certificateNumber}} din {{certificateDate}}', 'header', through='R7')
    text(10, 'A', 'RAPORT DE ACTIVITATE SEMESTRIAL', 'title', through='R10')

    for row in head_rows:
        for column in COLUMNS:
            sheet.empty(row, column, 'head')

    def head(column, value, through=None, row=first, style='head'):
        text(row, column, value, style, through)

    head('A', 'Nr. Crt.', f'A{last}')
    head('B', 'Activitatea desfăşurată\n*2)', f'B{last}')
    head('C', 'Beneficiarul', f'C{last}')
    head('D', 'Date referitoare la beneficiar *5)', f'N{first}')
    head('O', 'Date referitoare la furnizor *6)', f'P{first}')
    head('Q', 'Informaţii referitoare la controale ale inspectorilor de muncă *7)', f'Q{last}')
    head('R', 'Observaţii', f'R{last}', style='head_turned')
    head('D', 'A', f'D{last}', middle)
    head('E', 'B', f'E{last}', middle)
    head('F', 'C', f'F{last}', middle)
    head('G', 'Dacă s-au înregistrat evenimente *5.1)', f'H{middle}', middle)
    head('I', 'Tipul evenimentelor *5.2)', f'N{middle}', middle)
    head('O', 'Persoana care a efectuat activitatea *6.1)', f'O{last}', middle)
    head('P', 'Timp alocat *6.2)', f'P{last}', middle)
    head('G', 'DA', row=last)
    head('H', 'NU', row=last)
    for column, label in zip('IJKLMN', ['Accidente uşoare', 'Accidente de muncă', 'Accidente de traseu sau de circulaţie',
                                        'Incidente periculoase', 'Îmbolnăviri profesionale',
                                        'Cauza evenimentului *5.3)']):
        head(column, label, row=last)

    for index, column in enumerate(COLUMNS):
        sheet.number(numbers_row, column, index, 'number')

    for column, name, style in zip(COLUMNS, ROW_FIELDS, BIHOR_ROW_STYLES):
        text(client_row, column, f'{{{{row.{name}}}}}', style)

    for column in COLUMNS:
        sheet.empty(total_row, column, 'blank_border')
    text(total_row, 'A', 'TOTAL:', 'total_label', f'D{total_row}')
    for column in 'EFGHIJKLMP':
        sheet.formula(total_row, column, f'SUM({column}{client_row}:{column}{client_row})', 'total')

    labels = SIGNATURE_LABELS['bihor']
    text(holder_row, 'A', '\n'.join(labels['holder']), 'signature', f'R{holder_row}')
    text(holder_name_row, 'A', '{{legalRepresentative}}', 'signature_name', f'R{holder_name_row}')
    text(head_row, 'A', '\n'.join(labels['head']), 'signature_centred', f'R{head_row + 1}')
    text(head_name_row, 'E', '{{headOfServiceName}}', 'signature_name_centred', f'O{head_name_row}')

    for offset, (line, height) in enumerate(BIHOR_LEGEND):
        row = legend_row + offset
        text(row, 'A', line, 'legend_title' if offset == 0 else 'legend', f'R{row}')
        heights[row] = height or 240
    last_row = legend_row + len(BIHOR_LEGEND) - 1

    return {
        'name': 'Draft',
        'title_rows': (first, numbers_row),
        'last_row': last_row,
        'labels_row': holder_row,
        # The head's label ends on the row above its name, as the holder's does.
        'field_margin': field_margin(bottom, 15 + names / 20),
        'styles': styles_xml(BIHOR_FONTS, BIHOR_STYLES),
        'sheet': sheet.xml(widths=BIHOR_WIDTHS, heights=heights, last_row=last_row, default_height=15,
                           margins=f'left="0.4" right="0.2" top="0.4" bottom="{bottom}" header="0.2" footer="0.2"'),
    }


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


def workbook(spec):
    parts = {
        '[Content_Types].xml': CONTENT_TYPES,
        '_rels/.rels': ROOT_RELS,
        'docProps/core.xml': CORE,
        'docProps/app.xml': APP,
        'xl/workbook.xml': workbook_xml(spec['name'], spec['last_row'], spec['title_rows']),
        'xl/_rels/workbook.xml.rels': WORKBOOK_RELS,
        'xl/styles.xml': spec['styles'],
        'xl/worksheets/sheet1.xml': spec['sheet'],
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as out:
        for name, xml in parts.items():
            info = zipfile.ZipInfo(name, date_time=STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            out.writestr(info, xml.encode('utf-8'))
    return buffer.getvalue()


def ts_string(text):
    return "'" + text.replace('\\', '\\\\').replace("'", "\\'").replace('\n', '\\n') + "'"


SIGNATURE_LAYOUT_TYPE = """
/**
 * Where a workbook's signatures go once it is converted to PDF (ADR 051): a field of
 * `fieldWidth` by `fieldHeight` points under each slot's label, kept above `bottomMargin`, points
 * from the foot of the page. `labelsRow` is the template's row of the labels, before which the
 * workbook breaks the page when the fields find no room.
 */
export type ItmWorkbookSignatureLayout = {
  labelsRow: number;
  bottomMargin: number;
  fieldWidth: number;
  fieldHeight: number;
  labels: { legal_representative: string; head_of_service: string };
};
"""


def write_module(specs):
    path = os.path.join(ROOT, 'src', 'itm-report-templates.ts')
    with open(path, 'w', encoding='utf8') as file:
        file.write('// Written by tools/import/build_itm_reports.py.\n\n')
        file.write(f"export type ItmWorkbookFormat = {' | '.join(repr(name) for name in specs)};\n\n")
        file.write("/** Each slot's signature field (ADR 051), in a Word template's form and in a workbook's PDF. */\n")
        file.write('export const itmReportSignatureFields = {\n')
        for slot, name in SIGNATURE_FIELDS.items():
            file.write(f'  {slot}: {ts_string(name)},\n')
        file.write('} as const;\n')
        file.write(SIGNATURE_LAYOUT_TYPE + '\n')
        file.write('export const itmWorkbookSignatureLayouts: Record<ItmWorkbookFormat, ItmWorkbookSignatureLayout> = {\n')
        for name, spec in specs.items():
            labels = SIGNATURE_LABELS[name]
            file.write(f'  {name}: {{\n')
            file.write(f"    labelsRow: {spec['labels_row']},\n")
            file.write(f"    bottomMargin: {spec['field_margin']},\n")
            file.write(f'    fieldWidth: {SIGNATURE_FIELD_WIDTH},\n')
            file.write(f'    fieldHeight: {SIGNATURE_FIELD_HEIGHT},\n')
            # The field goes under the label's last line.
            file.write('    labels: {\n')
            file.write(f"      legal_representative: {ts_string(labels['holder'][-1])},\n")
            file.write(f"      head_of_service: {ts_string(labels['head'][-1])},\n")
            file.write('    },\n  },\n')
        file.write('};\n\n')
        file.write('const encoded: Record<ItmWorkbookFormat, string> = {\n')
        for name, spec in specs.items():
            text = base64.b64encode(workbook(spec)).decode('ascii')
            lines = [text[index:index + 100] for index in range(0, len(text), 100)]
            file.write(f'  {name}:\n')
            file.write('\n'.join(f"    '{line}'{' +' if index < len(lines) - 1 else ','}" for index, line in enumerate(lines)))
            file.write('\n')
        file.write('};\n\nexport function itmWorkbookTemplate(format: ItmWorkbookFormat): Uint8Array {\n')
        file.write('  return Uint8Array.from(atob(encoded[format]), (char) => char.charCodeAt(0));\n}\n\n')
        file.write('/**\n * Each format\'s two signature labels as its template prints them, line by line: the\n'
                   ' * certificate holder\'s and the head of the external service\'s.\n */\n')
        file.write('export const itmReportSignatureLabels = {\n')
        for name, labels in SIGNATURE_LABELS.items():
            file.write(f'  {name}: {{\n')
            for slot in ('holder', 'head'):
                file.write(f"    {slot}: [{', '.join(ts_string(line) for line in labels[slot])}],\n")
            file.write('  },\n')
        file.write('} as const;\n')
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


def w_run(text, size=10, bold=False, *, font='Arial', underline=False):
    return (
        f'<w:r><w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:eastAsia="{font}" w:cs="{font}"/>'
        + ('<w:b/><w:bCs/>' if bold else '')
        + ('<w:u w:val="single"/>' if underline else '')
        + f'<w:sz w:val="{size * 2}"/><w:szCs w:val="{size * 2}"/><w:lang w:val="ro-RO"/></w:rPr>'
        f'<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'
    )


def w_paragraph(content='', *, align='left', before=0, after=0, keep=False, tabs=(), size=10, font='Arial',
                exact_line=None):
    """`content` is text, or runs already written; `exact_line` fixes the line's height, in twips."""
    runs = content if content.startswith('<w:r>') or not content else w_run(content, size, font=font)
    stops = ''.join(f'<w:tab w:val="{kind}" w:pos="{position}"/>' for kind, position in tabs)
    return (
        '<w:p><w:pPr>'
        + ('<w:keepNext/>' if keep else '')
        + (f'<w:tabs>{stops}</w:tabs>' if stops else '')
        + f'<w:spacing w:before="{before}" w:after="{after}"'
        + (f' w:line="{exact_line}" w:lineRule="exact"' if exact_line else '')
        + f'/><w:jc w:val="{align}"/>'
        f'<w:rPr><w:sz w:val="{size * 2}"/><w:szCs w:val="{size * 2}"/><w:lang w:val="ro-RO"/></w:rPr>'
        f'</w:pPr>{runs}</w:p>'
    )


def w_tab():
    return '<w:r><w:tab/></w:r>'


def w_cell(width, text='', *, span=1, merge=None, bold=False, align='center', valign='center', turned=False,
           borders=True, size=TABLE_SIZE, font='Arial'):
    lines = text.split('\n')
    paragraphs = ''.join(w_paragraph(w_run(line, size, bold, font=font) if line else '', align=align, size=size)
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


# A one-line control at this size gives LibreOffice's field the 34 pt the signer's three lines of
# appearance need; a control of several lines would not keep to its tab stop.
SIGNATURE_FIELD_SIZE = 30
SIGNATURE_FIELD_SPACES = 12
# Twips between the labels and the names, left to sign by hand.
NAMES_GAP = 600


def signature_field(name, control_id):
    run_properties = (
        '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
        f'<w:sz w:val="{SIGNATURE_FIELD_SIZE * 2}"/><w:szCs w:val="{SIGNATURE_FIELD_SIZE * 2}"/></w:rPr>'
    )
    return (
        f'<w:sdt><w:sdtPr>{run_properties}<w:alias w:val="{name}"/><w:tag w:val="{name}"/>'
        f'<w:id w:val="{control_id}"/><w:showingPlcHdr/><w:text/></w:sdtPr>'
        f'<w:sdtContent><w:r>{run_properties}<w:t xml:space="preserve">{chr(0x2002) * SIGNATURE_FIELD_SPACES}'
        '</w:t></w:r></w:sdtContent></w:sdt>'
    )


def section(flag, xml, inverted=False):
    """`xml` where the data's `flag` holds (or does not); the merge removes the tags' paragraphs."""
    mark = '^' if inverted else '#'
    return w_paragraph(f'{{{{{mark}{flag}}}}}', keep=True) + xml + w_paragraph(f'{{{{/{flag}}}}}', keep=True)


def signed_names(line, names, **options):
    """
    The two names, `NAMES_GAP` under the labels, left to sign by hand. In the form, the line of
    the signature fields takes the gap's place exactly, so the form breaks its pages where the
    file does. `line(left, right, before=…, exact_line=…, **options)` writes one line of the two
    columns.
    """
    fields = (signature_field(SIGNATURE_FIELDS['legal_representative'], 1),
              signature_field(SIGNATURE_FIELDS['head_of_service'], 2))
    return (
        section('form.on', line(*names, before=NAMES_GAP, **options), inverted=True)
        + section('form.on', line(*fields, exact_line=NAMES_GAP) + line(*names, **options))
    )


def signatures():
    # Tabs rather than a table of two cells: LibreOffice keeps paragraphs with the next one, but
    # not a table, and the signatures would stay behind when the legend under them moves on.
    stops = [('center', TEXT_WIDTH // 4), ('center', TEXT_WIDTH * 3 // 4)]

    def line(left, right, before=0, exact_line=None):
        return w_paragraph(w_tab() + left + w_tab() + right, before=before, keep=True, tabs=stops,
                           exact_line=exact_line)

    holder, head = SIGNATURE_LABELS['standard']['holder'], SIGNATURE_LABELS['standard']['head']
    names = (w_run('{{header.legalRepresentative}}'), w_run('{{header.headOfServiceName}}'))
    return (
        line(w_run(holder[0]), w_run(head[0]), before=240)
        + line('', w_run(head[1]))
        + signed_names(line, names)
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


def word_parts(font, family):
    return {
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
            f'<w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:eastAsia="{font}" w:cs="{font}"/>'
            '<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ro-RO" w:eastAsia="ro-RO" w:bidi="ar-SA"/>'
            '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl/></w:pPr></w:pPrDefault></w:docDefaults>'
            '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/>'
            f'<w:rPr><w:rFonts w:ascii="{font}" w:hAnsi="{font}" w:eastAsia="{font}" w:cs="{font}"/></w:rPr></w:style>'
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
            f'<w:fonts xmlns:w="{WORD_MAIN}"><w:font w:name="{font}"><w:charset w:val="00"/>'
            f'<w:family w:val="{family}"/><w:pitch w:val="variable"/></w:font></w:fonts>'
        ),
        'docProps/core.xml': CORE,
        'docProps/app.xml': APP,
    }


def word_document(file_name, body, *, font, family, margins):
    top, right, bottom, left = margins
    section = (
        f'<w:sectPr><w:pgSz w:orient="landscape" w:w="{PAGE_WIDTH}" w:h="{PAGE_HEIGHT}"/>'
        f'<w:pgMar w:top="{top}" w:right="{right}" w:bottom="{bottom}" w:left="{left}" '
        'w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>'
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<w:document xmlns:w="{WORD_MAIN}" xmlns:r="{RELATIONSHIPS}"><w:body>{body}{section}</w:body>'
        '</w:document>'
    )
    target = os.path.join(ROOT, 'templates', 'other', file_name)
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as out:
        for name, xml in {**word_parts(font, family), 'word/document.xml': document}.items():
            info = zipfile.ZipInfo(name, date_time=STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            out.writestr(info, xml.encode('utf-8'))
    print(os.path.relpath(target, ROOT))


TIMES = 'Times New Roman'
WORD_ROW_FIELDS = [
    'number', 'activities', 'beneficiary', 'caen', 'employees', 'participants', 'yesMark', 'noMark',
    'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases',
    'cause', 'people', 'hours', 'controls', 'remarks',
]
# (top, right, bottom, left) and the widths of report columns 0–17, from the Caraș-Severin form, but
# col. 1 wider so its heading breaks between words, and the top margin smaller so a report of one
# client keeps its signatures on the first page.
CARAS_MARGINS = (850, 284, 567, 284)
CARAS_WIDTHS = [531, 1168, 2551, 708, 711, 708, 532, 539, 536, 535, 533, 529, 532, 896, 1416, 900, 1563, 1056]


def word_rows_cell(text, index, fields):
    if index == 0:
        text = '{{#rows}}' + text
    if index == len(fields) - 1:
        text += '{{/rows}}'
    return text


def caras_table():
    w = CARAS_WIDTHS

    def cell(width, text='', **options):
        return w_cell(width, text, size=10, font=TIMES, **options)

    def span(start, end):
        return sum(w[start:end + 1])

    first = [
        cell(w[0], 'Nr\ncrt', merge='restart', bold=True),
        cell(w[1], 'Activitatea desfăşurată', merge='restart', bold=True),
        cell(w[2], 'BENEFICIARUL\n(denumire; sediu)', merge='restart', bold=True),
        cell(span(3, 15), 'Date referitoare la:', span=13, bold=True),
        cell(w[16], 'Informaţii referitoare la controale ale inspectorilor de muncă', merge='restart', bold=True),
        cell(w[17], 'Obser-vaţii', merge='restart', bold=True),
    ]
    second = (
        [cell(w[index], merge='continue') for index in range(3)]
        + [cell(span(3, 13), 'BENEFICIAR', span=11, bold=True), cell(span(14, 15), 'FURNIZOR', span=2, bold=True)]
        + [cell(w[16], merge='continue'), cell(w[17], merge='continue')]
    )
    third = (
        [cell(w[index], merge='continue') for index in range(3)]
        + [cell(w[3], 'Profilul de activitate CAEN', merge='restart', bold=True, turned=True),
           cell(w[4], 'Nr. total de salariaţi', merge='restart', bold=True, turned=True),
           cell(w[5], 'Nr. de participanţi la activitatea desfăşurată', merge='restart', bold=True, turned=True),
           cell(span(6, 7), 'Dacă s-au înregis-trat eveni-mente', span=2, bold=True),
           cell(span(8, 13), 'Tipul evenimentelor:\nAU - accidente uşoare;\nAM - accidente de muncă;\n'
                'AT – accid. de traseu sau de circulaţie;\nIP - incidente periculoase;\nBP - îmbolnăviri profesionale.',
                span=6, bold=True, align='left'),
           cell(w[14], 'Persoana care a efectuat activitatea', merge='restart', bold=True),
           cell(w[15], 'Timp alocat\n(ore)', merge='restart', bold=True),
           cell(w[16], merge='continue'), cell(w[17], merge='continue')]
    )
    fourth = (
        [cell(w[index], merge='continue') for index in range(3)]
        + [cell(w[index], merge='continue', turned=True) for index in range(3, 6)]
        + [cell(w[6 + index], label) for index, label in enumerate(['DA', 'NU', 'AU', 'AM', 'AT', 'IP', 'BP'])]
        + [cell(w[13], 'Cauza eveni-ment')]
        + [cell(w[index], merge='continue') for index in range(14, 18)]
    )
    numbers = [cell(w[index], str(index), bold=True) for index in range(18)]
    client = [
        cell(w[index], word_rows_cell(f'{{{{{field}}}}}', index, WORD_ROW_FIELDS),
             align='left' if field in ('beneficiary', 'remarks') else 'center', valign='top', bold=field == 'hours')
        for index, field in enumerate(WORD_ROW_FIELDS)
    ]
    totals = (
        [cell(span(0, 7), 'TOTAL:', span=8, bold=True, align='right')]
        + [cell(w[8 + index], f'{{{{totals.{field}}}}}', bold=True) for index, field in enumerate([
            'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases'])]
        + [cell(w[13])]
        + [cell(w[14], '{{totals.people}}', bold=True), cell(w[15], '{{totals.hours}}', bold=True)]
        + [cell(w[16]), cell(w[17])]
    )
    return w_table(w, [
        w_row(first, head=True),
        w_row(second, head=True),
        w_row(third, head=True, height=2100),
        w_row(fourth, head=True, height=500),
        w_row(numbers, head=True),
        w_row(client),
        w_row(totals),
    ])


def caras_body():
    text_width = PAGE_WIDTH - CARAS_MARGINS[1] - CARAS_MARGINS[3]

    def run(text, size=11, bold=False, underline=False):
        return w_run(text, size, bold, font=TIMES, underline=underline)

    def line(content, **options):
        return w_paragraph(content, size=options.pop('size', 11), font=TIMES, **options)

    header = [
        line(run('Denumirea: {{header.serviceName}}') + w_tab()
             + run('Nr. {{header.reportNumber}}/{{header.reportDate}} *1)'), tabs=[('right', text_width)]),
        line(run('Sediu: {{header.address}}, {{header.locality}}, județul {{header.county}}')),
        line(run('Codul poştal: {{header.postalCode}}   Telefon: {{header.phone}}   Fax: {{header.fax}}')),
        line(run('Cod unic de înregistrare: {{header.cui}}')),
        line(run('Nr. înregistrare în Registrul comerţului: {{header.tradeRegisterNumber}} din data '
                 '{{header.tradeRegisterDate}}')),
        line(run('Certificat de abilitare nr. {{header.certificateNumber}} din {{header.certificateDate}}'),
             after=240),
        line(run('RAPORT DE ACTIVITATE PENTRU SEMESTRUL ', 12) + run('{{semester.label}}', 12, True, True)
             + run(' ANUL ', 12) + run('{{semester.year}}', 12, True, True), align='center', after=200, keep=True,
             size=12),
    ]
    labels = SIGNATURE_LABELS['caras_severin']
    # Tabs rather than a table, as in the standard: the signatures stay with the notes under them.
    stops = [('center', text_width // 4), ('center', text_width * 3 // 4)]

    def signature_line(left, right, before=0, after=0, exact_line=None):
        return line(w_tab() + left + w_tab() + right, before=before, after=after, keep=True, tabs=stops, size=10,
                    exact_line=exact_line)

    names = (run('{{header.legalRepresentative}}', 10), run('{{header.headOfServiceName}}', 10))
    signatures = [
        signature_line(run(labels['holder'][0], 10, True), run(labels['head'][0], 10, True), before=120),
        signed_names(signature_line, names, after=240),
    ]
    notes = [
        run('*1) Numărul de înregistrare la emitent.', 9),
        run('*2) Se va specifica funcţia, numele şi prenumele reprezentantului legal, al titularului şi va purta '
            'semnătura şi ştampila.', 9),
        run('*3) Numele şi prenumele conducătorului şi semnătura.', 9),
        run('Col. 1 Se vor completa activităţile de prevenire şi protecţie desfăşurate, dintre cele prevăzute la '
            'art. 15 din normele metodologice HG 1425/2006.', 9),
        run('Col. 13 Se trece ', 9) + run('codul cauzei', 9, True) + run(' conform FIAM (pct. 26), inclusiv pentru '
                                                                       'accidente uşoare, indiferent de cine a '
                                                                       'efectuat cercetarea, pentru semestrul de '
                                                                       'raportare.', 9),
        run('Col. 16 Se trece nr. procesului-verbal de control / data controlului. Se trec numai controalele din '
            'semestrul de raportare. Se trec sancţiunile aplicate de inspectori - nr. avertismente (ex. ', 9)
        + run('3Av)', 9, True) + run(' şi nr. amenzi / valoare amenzi în lei (ex.: ', 9)
        + run('1 Am / 5000 de lei', 9, True) + run(').', 9),
    ]
    footnotes = [line(note, size=9, keep=index < len(notes) - 1) for index, note in enumerate(notes)]
    return ''.join(header) + caras_table() + ''.join(signatures) + ''.join(footnotes)

# Report columns 0–17 in the Brașov form's order; its own widths leave cols. 3–5 too narrow for a
# CAEN code, so these are redrawn for whole words in the headings.
BRASOV_WIDTHS = [450, 1300, 1450, 520, 520, 520, 500, 500, 860, 860, 860, 1060, 1060, 1300, 1100, 600, 1050]
BRASOV_WIDTHS.append(TEXT_WIDTH - sum(BRASOV_WIDTHS))


def brasov_table():
    w = BRASOV_WIDTHS

    def cell(width, text='', **options):
        return w_cell(width, text, **options)

    first = [
        cell(w[0], 'Nr\nCrt', merge='restart'),
        cell(w[1], 'Activitatea desfăşurată\n*2)', merge='restart'),
        cell(w[2], 'Beneficiarul', merge='restart'),
        cell(sum(w[3:14]), 'Date referitoare la beneficiar', span=11),
        cell(sum(w[14:16]), 'Date referitoare la furnizor', span=2),
        cell(w[16], 'Informaţii referitoare la controale ale inspectorilor de muncă', merge='restart'),
        cell(w[17], 'Obs', merge='restart'),
    ]
    second = (
        [cell(w[index], merge='continue') for index in range(3)]
        + [cell(w[3 + index], label, merge='restart') for index, label in enumerate('ABC')]
        + [cell(sum(w[6:8]), 'Dacă s-au înregistrat evenimente', span=2),
           cell(sum(w[8:14]), 'Tipul evenimentelor', span=6),
           cell(w[14], 'Persoana care a efectuat activitatea', merge='restart'),
           cell(w[15], 'Timp alocat', merge='restart'),
           cell(w[16], merge='continue'), cell(w[17], merge='continue')]
    )
    third = (
        [cell(w[index], merge='continue') for index in range(6)]
        + [cell(w[6 + index], label) for index, label in enumerate([
            'Da', 'Nu', 'Accidente uşoare', 'Accidente de muncă', 'Accidente de traseu', 'Incidente periculoase',
            'Îmbolnăviri profesionale', 'Cauza evenimentului'])]
        + [cell(w[index], merge='continue') for index in range(14, 18)]
    )
    numbers = [cell(w[index], str(index) if index < 17 else '') for index in range(18)]
    client = [
        cell(w[index], word_rows_cell(f'{{{{{field}}}}}', index, WORD_ROW_FIELDS),
             align='left' if field in ('activities', 'beneficiary', 'cause', 'people', 'controls', 'remarks')
             else 'center', valign='top')
        for index, field in enumerate(WORD_ROW_FIELDS)
    ]
    totals = (
        [cell(sum(w[0:8]), 'TOTAL:', span=8, align='right')]
        + [cell(w[8 + index], f'{{{{totals.{field}}}}}') for index, field in enumerate([
            'minorAccidents', 'workAccidents', 'commuteAccidents', 'dangerousIncidents', 'occupationalDiseases'])]
        + [cell(w[13], '-')]
        + [cell(w[14], '{{totals.people}}'), cell(w[15], '{{totals.hours}}'), cell(w[16]), cell(w[17])]
    )
    return w_table(w, [
        w_row(first, head=True),
        w_row(second, head=True),
        w_row(third, head=True),
        w_row(numbers, head=True),
        w_row(client),
        w_row(totals),
    ])


def brasov_body():
    def run(text, size=11, bold=False):
        return w_run(text, size, bold)

    def line(content, **options):
        return w_paragraph(content, size=options.pop('size', 11), **options)

    right = [('right', TEXT_WIDTH)]
    header = [
        line(run('Denumirea: {{header.serviceName}}') + w_tab() + run('Anexa nr. 10 la HG 1425/2006'), tabs=right),
        line(run('Sediu: {{header.address}}, {{header.locality}}, județul {{header.county}}') + w_tab()
             + run('Nr. {{header.reportNumber}}/{{header.reportDate}} *1)'), tabs=right),
        line(run('Cod poștal: {{header.postalCode}},  Telefon: {{header.phone}}')),
        line(run('CUI: {{header.cui}}')),
        line(run('Nr. înregistrare în Registrul Comerțului: {{header.tradeRegisterNumber}}')),
        line(run('Certificat de abilitare nr. {{header.certificateNumber}} din {{header.certificateDate}}'),
             after=240),
        line(run('RAPORT DE ACTIVITATE SEMESTRIAL', 14), align='center', keep=True, size=14),
        line(run('Semestrul {{semester.label}} / Anul {{semester.year}}'), align='center', after=200, keep=True),
    ]
    notes = [
        'Semnificația coloanelor din tabel este următoarea:',
        'A = profilul de activitate',
        'B = Numărul total de salariați',
        'C = Numărul de participanți la activitatea desfășurată',
        '*1) Numărul de înregistrare la emitent',
        '*2) Se vor completa activitățile de prevenire și protecție desfășurate, dintre cele prevăzute la art. 15 din '
        'normele metodologice',
        '*3) Se va specifica funcția, numele și prenumele reprezentantului legal sau titularului și va purta '
        'semnătura și ștampila',
        '*4) Numele și prenumele conducătorului și semnătura',
    ]
    legend = [line(run(note, 10), keep=True, size=10, before=200 if index == 0 else 0)
              for index, note in enumerate(notes)]
    labels = SIGNATURE_LABELS['brasov']
    # Tabs rather than a table, as in the standard: the signatures stay with the legend above them.
    stops = [('center', TEXT_WIDTH // 4), ('center', TEXT_WIDTH * 3 // 4)]

    def signature_line(left, right, before=0, exact_line=None, keep=True):
        return line(w_tab() + left + w_tab() + right, before=before, keep=keep, tabs=stops, exact_line=exact_line)

    names = (run('{{header.legalRepresentative}}'), run('{{header.headOfServiceName}}'))
    signatures = [
        signature_line(run(labels['holder'][0]), run(labels['head'][0]), before=240),
        signed_names(signature_line, names, keep=False),
    ]
    return ''.join(header) + brasov_table() + ''.join(legend) + ''.join(signatures)


def main():
    word_document('itm_semiannual_report.docx', report_body(), font='Arial', family='swiss', margins=(MARGIN,) * 4)
    word_document('itm_semiannual_report_caras_severin.docx', caras_body(), font=TIMES, family='roman',
                  margins=CARAS_MARGINS)
    word_document('itm_semiannual_report_brasov.docx', brasov_body(), font='Arial', family='swiss',
                  margins=(MARGIN,) * 4)
    write_module({'timis': timis_sheet(), 'bihor': bihor_sheet()})


if __name__ == '__main__':
    main()
