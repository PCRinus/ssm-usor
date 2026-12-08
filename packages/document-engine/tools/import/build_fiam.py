import json
from pathlib import Path
import re
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
from lxml import etree

PACKAGE = Path(__file__).resolve().parents[2]
TEMPLATES = PACKAGE / 'templates' / 'case'
LISTS = json.loads((PACKAGE.parent / 'contracts/src/fiam-code-lists.json').read_text())
PALE = 'E3E8E0'
WIDTH = 165
OFFICIAL_COLUMNS = {
    'employerType': (4,),
    'legalForm': (6,),
    'ownership': (5,),
    'enterpriseSize': (5,),
    'employmentStatus': (7,),
    'injuryType': (15, 30),
    'bodyPart': (15, 29),
    'workstation': (2,),
    'workEnvironment': (32,),
    'workingProcess': (18,),
    'physicalActivity': (20,),
    'deviation': (26,),
    'contact': (24,),
    'workerCauses': (15,),
    'equipmentCauses': (32,),
    'environmentCauses': (29,),
}
FORM_HEADINGS = {
    'A': 'DATE DE IDENTIFICARE A FORMULARULUI',
    'B': 'DATE DE IDENTIFICARE A ANGAJATORULUI (care înregistrează accidentul de muncă)',
    'C': 'DATE DE CARACTERIZARE A ANGAJATORULUI (care înregistrează accidentul de muncă)',
    'D': 'DATE DESPRE ACTIVITĂȚILE ECONOMICE ALE ANGAJATORULUI (care înregistrează accidentul de muncă)',
    'E': 'DATE DE IDENTIFICARE A ANGAJATORULUI (unde s-a produs accidentul de muncă)',
    'F': 'DATE DE IDENTIFICARE A PERSOANEI ACCIDENTATE',
    'G': 'INFORMAȚII DESPRE PERSOANA ACCIDENTATĂ',
    'H': 'DATE DESPRE MOMENTUL PRODUCERII ACCIDENTULUI',
    'I': 'DATE DESPRE ACCIDENT',
    'J': 'DATE DESPRE EFECTELE ACCIDENTULUI DE MUNCĂ',
    'K': 'DATE DESPRE CARACTERISTICILE ACCIDENTULUI',
    'L': 'DESCRIEREA PE SCURT A ACCIDENTULUI',
}
N = WD_ALIGN_PARAGRAPH.LEFT
C = WD_ALIGN_PARAGRAPH.CENTER


def add_xml(parent, element_name, **attrs):
    child = OxmlElement(f'w:{element_name}')
    for key, value in attrs.items():
        child.set(qn(f'w:{key}'), str(value))
    parent.append(child)
    return child


def value(path):
    return '{{' + path + '}}'


def text(p, content, *, size=10, bold=False, italic=False, hidden=False):
    def styled(part, font_size):
        run = p.add_run(part)
        run.font.name = 'Arial'
        run.font.size = Pt(font_size)
        run.bold = bold
        run.italic = italic
        if hidden:
            run.font.hidden = True
        add_xml(run._r.get_or_add_rPr(), 'lang', val='ro-RO')
        return run

    tags = list(re.finditer(r'\{\{([A-Za-z][A-Za-z0-9_.]*)\}\}', content)) if not hidden else []
    if not tags:
        return styled(content, size)

    # Keep placeholder names compact in the authoring view. The merger takes the
    # replacement's typography from the run with the opening braces.
    previous = 0
    for tag in tags:
        styled(content[previous:tag.start()] + '{{', size)
        compact = styled(tag[1] + '}}', min(size, 6.5))
        props = compact._r.get_or_add_rPr()
        width = add_xml(props, 'w', val='82')
        props.insert_element_before(width, 'w:sz')
        previous = tag.end()
    return styled(content[previous:], size)


def para(p, *, align=N, before=0, after=0, line=1, keep=False):
    p.alignment = align
    fmt = p.paragraph_format
    fmt.space_before, fmt.space_after = Pt(before), Pt(after)
    fmt.line_spacing, fmt.keep_with_next = line, keep
    fmt.widow_control = True
    return p


def check(p, path):
    text(p, value('#' + path), hidden=True)
    text(p, '☒', size=9.5)
    text(p, value('/' + path), hidden=True)
    text(p, value('^' + path), hidden=True)
    text(p, '☐', size=9.5)
    text(p, value('/' + path), hidden=True)


def table_separator(p, *, new_page=False):
    para(p, keep=new_page, line=Pt(1))
    if new_page:
        p.paragraph_format.page_break_before = True
    add_xml(add_xml(p._p.get_or_add_pPr(), 'rPr'), 'sz', val=2)


def table(doc, widths, *, grid=True, outer=True, pad=(23, 70), vertical=True):
    width = sum(widths)
    if hasattr(doc, 'sections'):
        assert abs(width - WIDTH) < 0.02, widths
        if len(doc.element.body) > 1 and doc.element.body[-2].tag == qn('w:tbl'):
            table_separator(doc.add_paragraph())
        t = doc.add_table(rows=0, cols=len(widths))
    else:
        t = doc.add_table(rows=0, cols=len(widths))
        first = doc.paragraphs[0]
        if not first.text:
            first._p.getparent().remove(first._p)
        table_separator(doc.paragraphs[-1])
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    pr = t._tbl.tblPr
    pr.find(qn('w:tblW')).set(qn('w:w'), str(round(width * 1440 / 25.4)))
    pr.find(qn('w:tblW')).set(qn('w:type'), 'dxa')
    borders = add_xml(pr, 'tblBorders')
    pr.insert_element_before(borders, 'w:tblLayout', 'w:tblLook')
    for edge in ('top', 'left', 'bottom', 'right'):
        add_xml(borders, edge, val='single' if outer else 'nil', sz=8, color='000000')
    add_xml(borders, 'insideH', val='single' if grid else 'nil', sz=4, color='000000')
    add_xml(borders, 'insideV', val='single' if vertical else 'nil', sz=4, color='000000')
    margins = add_xml(pr, 'tblCellMar')
    pr.insert_element_before(margins, 'w:tblLook')
    for edge, amount in (('top', pad[0]), ('left', pad[1]), ('bottom', pad[0]), ('right', pad[1])):
        add_xml(margins, edge, w=amount, type='dxa')
    for col, col_width in zip(t.columns, widths):
        col.width = Mm(col_width)
    return t


def row(t, spans=None, *, keep=False, height=None, repeat=False, split=False):
    r = t.add_row()
    r.height_rule = WD_ROW_HEIGHT_RULE.AT_LEAST
    if height is not None:
        r.height = Mm(height)
    if not split:
        add_xml(r._tr.get_or_add_trPr(), 'cantSplit')
    if repeat:
        add_xml(r._tr.get_or_add_trPr(), 'tblHeader')
    cells = []
    at = 0
    for span in spans or [1] * len(t.columns):
        cell = r.cells[at]
        if span > 1:
            cell = cell.merge(r.cells[at + span - 1])
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
        para(cell.paragraphs[0], keep=keep)
        cells.append(cell)
        at += span
    return cells


def shade(cell, fill):
    props = cell._tc.get_or_add_tcPr()
    shade = add_xml(props, 'shd', val='clear', fill=fill)
    props.insert_element_before(shade, 'w:vAlign')


def field(cell, label, path, *, centered=False, p=None):
    p = p if p is not None else cell.paragraphs[0]
    if centered:
        p.alignment = C
    text(p, label, size=8, bold=True)
    text(p, '\n' + value(path), bold=True)


def rubric(t, fields, spans=None, *, height=None, keep=False):
    for cell, (label, path) in zip(row(t, spans, height=height, keep=keep), fields):
        field(cell, label, path)


def ribbon(t, heading, *, tint=PALE, centered=True, repeat=False):
    cell, = row(t, [len(t.columns)], keep=True, repeat=repeat)
    shade(cell, tint)
    p = cell.paragraphs[0]
    p.alignment = C if centered else N
    text(p, heading, bold=True)
    return p


def title(t, section, **kwargs):
    return ribbon(t, f'{section}. {FORM_HEADINGS[section]}:', **kwargs)


def note(t, content):
    cell, = row(t, [len(t.columns)])
    p = cell.paragraphs[0]
    p.paragraph_format.left_indent = Mm(0.8)
    text(p, content, size=8, italic=True)


def line(t, label, path=None, *, keep=False):
    cell, = row(t, [len(t.columns)], keep=keep)
    p = cell.paragraphs[0]
    text(p, label, bold=True)
    if path:
        text(p, ' ' + value(path))
    return p


def inline_checkbox(p, label, path):
    text(p, label + '\u00a0')
    check(p, path)


def option_path(field_id, item):
    key = item['code'] if item['code'] is not None else item['key']
    return f'checks.{field_id}.c{key}'


def option_label(item):
    return f'{item["code"]} – {item["label"]}' if item['code'] else item['label']


def option_row(t, name, field_id, *, leading=None, spans=None, keep=False):
    items = LISTS[name]
    cells = row(t, spans, keep=keep)
    if leading is not None:
        text(cells.pop(0).paragraphs[0], leading, bold=True)
    assert len(items) == len(cells), (name, len(items), len(cells))
    for cell, item in zip(cells, items):
        label = item['label'] if field_id in {'I7', 'I8'} else option_label(item)
        inline_checkbox(cell.paragraphs[0], label, option_path(field_id, item))


def grid(doc, heading, collection, field_id, *, section=None, foot=None, subnote=None,
         breaks=None, size=9, repeat=True):
    items = LISTS[collection]
    if breaks is None:
        breaks = OFFICIAL_COLUMNS.get(collection, ())
    lists = [items[a:b] for a, b in zip((0, *breaks), (*breaks, len(items)))]
    w = WIDTH / len(lists)
    t = table(doc, [w] * len(lists), grid=False, pad=(0, 0))
    if section:
        title(t, section, repeat=repeat)
    p = ribbon(t, heading, tint='F2F4F1', centered=False, repeat=repeat)
    p.paragraph_format.left_indent = Mm(1.3)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    if subnote:
        text(p, '\n' + subnote, size=8, italic=True)
    for group, items_in_column in zip(row(t, split=True), lists):
        inner = table(group, [w - 8.5, 8.5], grid=False, outer=False, vertical=False, pad=(2, 55))
        for item in items_in_column:
            label, box = row(inner)
            p, mark = [c.paragraphs[0] for c in (label, box)]
            para(p, line=Pt(10))
            para(mark, align=C, line=Pt(10))
            if item['code']:
                text(p, item['code'] + ' – ', size=size, bold=True)
                text(p, item['label'], size=size)
            else:
                text(p, item['label'], size=size)
            check(mark, option_path(field_id, item))
    if foot:
        note(t, foot)
    return t


def date_row(t, label, path, *, spans=None):
    cells = row(t, spans)
    text(cells[0].paragraphs[0], label, bold=True)
    for cell, part, short in zip(cells[1:], ('ziua', 'luna', 'anul'), ('d', 'm', 'y')):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, part + ': ', size=8)
        text(p, value(f'{path}.{short}'), bold=True)


def caen_row(t, label, path='', *, repeat=False):
    cells = row(t, [4, 2, 2, 2])
    text(cells[0].paragraphs[0], value('#employer.otherCaen') if repeat else label,
         bold=not repeat, hidden=repeat)
    prefix = f'{path}.' if path else ''
    for cell, key in zip(cells[1:], ('division', 'group', 'class')):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, value(prefix + key), bold=True)
    if repeat:
        text(cells[-1].paragraphs[0], value('/employer.otherCaen'), hidden=True)


def field_code(p, label, path):
    text(p, label, size=8, bold=True)
    text(p, value(path), bold=True)


def material(doc, heading, path, instruction):
    t = table(doc, [125, 40])
    p = ribbon(t, heading, tint='F2F4F1', centered=False)
    text(p, '\n' + instruction, size=8, italic=True)
    cells = row(t, height=6)
    text(cells[0].paragraphs[0], value(path + '.name'))
    field_code(cells[1].paragraphs[0], 'Cod: ', path + '.code')


def field_instruction(p, instruction):
    text(p, '\n' + instruction, size=8, italic=True)


def signature_strip(doc):
    t = table(doc, [102, 63], pad=(36, 90))
    items = (
        ('1. Numele și prenumele persoanei din partea angajatorului care a completat formularul', 'preparer.name'),
        ('2. Telefon la care poate fi contactată persoana care a completat formularul', 'preparer.phone'),
        ('3. Semnătura persoanei care a completat formularul', None),
        ('4. Numele și prenumele conducătorului unității (angajatorului)', 'employer.head'),
        ('5. Numele și prenumele inspectorului de muncă ce a verificat formularul', 'inspection.inspector'),
    )
    for index, (label, path) in enumerate(items):
        label_cell, value_cell = row(t, keep=index < 4, height=16 if path is None else None)
        text(label_cell.paragraphs[0], label, size=9)
        p = value_cell.paragraphs[0]
        if path:
            text(p, value(path), bold=True)
        else:
            para(p, line=Pt(18))
    body = table(doc, [82.5, 82.5], grid=False, outer=False, vertical=False, pad=(40, 90))
    for cell, name in zip(
        row(body, keep=True),
        ('Semnătura conducătorului\nunității (angajatorului)',
         'Semnătura inspectorului de muncă\ncare a verificat formularul'),
    ):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, name, bold=True)
    mark, _ = row(body, height=16, keep=True)
    mark.paragraphs[0].alignment = C
    text(mark.paragraphs[0], 'L.S.')
    for cell, date in zip(row(body), ('employer.signedDate', 'inspection.verificationDate')):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, 'Data: ' + value(date))
    cell, = row(body, [2])
    p = cell.paragraphs[0]
    p.alignment = C
    p.paragraph_format.keep_with_next = True
    text(p, 'Semnătura inspectorului șef', bold=True)
    p = para(cell.add_paragraph(), align=C, before=Mm(16).pt)
    text(p, 'I.T.M. ' + value('inspection.approvingItm'))
    text(p, '\nData: ' + value('inspection.approvalDate'))
    text(p, '\nL.S.', bold=True)


def document(title, annex):
    doc = Document()
    doc.core_properties.title = title
    doc.core_properties.subject = f'Ordinul 3/2007, anexa {annex}'
    doc.core_properties.author = ''
    doc.core_properties.keywords = 'FIAM'
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Mm(210), Mm(297)
    sec._sectPr.get_or_add_pgMar().attrib.clear()
    sec.left_margin, sec.right_margin = Mm(25), Mm(20)
    sec.top_margin, sec.bottom_margin = Mm(20), Mm(20)
    sec.header_distance = sec.footer_distance = Mm(12)
    sec.gutter = Mm(0)
    normal = doc.styles['Normal']
    normal.font.name, normal.font.size = 'Arial', Pt(10)
    doc.styles['Footer'].font.size = Pt(8)
    for style in doc.styles:
        if style.type in (WD_STYLE_TYPE.PARAGRAPH, WD_STYLE_TYPE.CHARACTER):
            style.font.name = 'Arial'
            add_xml(style.element.get_or_add_rPr(), 'lang', val='ro-RO')
    footer = para(sec.footer.paragraphs[0], align=C)
    text(footer, 'Pag. ', size=8)
    for i, keyword in enumerate(('PAGE', 'NUMPAGES')):
        if i:
            text(footer, ' din ', size=8)
        f = add_xml(footer._p, 'fldSimple', instr=keyword)
        f.append(text(footer, '1', size=8)._r)
    p = para(sec.footer.add_paragraph(), align=C)
    text(p, '{{#branding}}Document generat cu SSM Ușor · ssmusor.ro{{/branding}}',
         size=7.5).font.color.rgb = RGBColor.from_string('7A7A7A')

    return doc


def employer_sections(doc, *, annex):
    t = table(doc, [20, 20, 18, 18, 16, 23, 20, 30])
    heading = FORM_HEADINGS['B']
    ribbon(t, 'B. ' + (heading.replace('înregistrează', 'a înregistrat') if annex else heading))
    rubric(t, [('1. Denumire angajator', 'employer.name')], [8])
    ribbon(t, 'ADRESA SEDIULUI ANGAJATORULUI:', tint='F2F4F1')
    rubric(t, [('2. Județul', 'employer.county'), ('3. Cod UNIC*', 'employer.id'),
               ('4. Localizare geografică', 'employer.geo')], [2, 3, 3])
    note(t, '*) În cazul instituțiilor publice (ex. primării) în locul Codului Unic se va înscrie Codul Fiscal, iar în cazul Persoanelor Fizice în locul Codului Unic se va înscrie Codul Numeric Personal.')
    rubric(t, [('5. Localitate', 'employer.city'), ('6. Cod POȘTAL', 'employer.postCode')], [5, 3])
    rubric(t, [('7. Strada', 'employer.street'), ('8. Nr.', 'employer.no')], [7, 1])
    rubric(t, [('9. Bloc', 'employer.block'), ('10. Scara', 'employer.stairs'), ('11. Etaj', 'employer.floor'),
               ('12. Ap.', 'employer.flat'), ('13. Sect.', 'employer.sector'), ('14. Fax', 'employer.fax'),
               ('15. Interfon', 'employer.intercom')], [1, 1, 1, 1, 1, 1, 2])
    rubric(t, [('16. Tel.', 'employer.phone'), ('17. Interior', 'employer.extension'),
               ('18. Adresa e-mail', 'employer.email')], [2, 2, 4])

    t = table(doc, [41.25] * 4)
    title(t, 'C')
    line(t, '1. Tip Angajator:', keep=True)
    c1 = LISTS['employerType']
    for items in (c1[:4], c1[4:]):
        for cell, item in zip(row(t), items):
            inline_checkbox(cell.paragraphs[0], item['label'], option_path('C1', item))
    grid(doc, '2. Forma Juridică:*', 'legalForm', 'C2',
         foot='*) Se va completa forma juridică bifându-se doar o singură căsuță.')
    grid(doc, '3. Forma de proprietate:', 'ownership', 'C3')
    t = table(doc, [82.5, 82.5])
    rubric(t, [('4. Denumire angajator tutelar', 'employer.parent.name')], [2])
    rubric(t, [('5. CNP/CUI angajator tutelar', 'employer.parent.id'),
               ('6. Județul angajatorului tutelar', 'employer.parent.county')])

    table_separator(doc.add_paragraph(), new_page=True)
    t = table(doc, [28, 22, 18, 16, 11, 12, 12, 12, 16, 18])
    title(t, 'D')
    for cell, label in zip(row(t, [4, 2, 2, 2], keep=True), ('', 'Diviziunea', 'Grupa', 'Clasa')):
        cell.paragraphs[0].alignment = C
        text(cell.paragraphs[0], label, size=8, bold=True)
    caen_row(t, '1. Activitatea economică principală*:', 'employer.primaryCaen')
    rubric(t, [('2. Nr. angajați', 'employer.headcount')], [10])
    caen_row(t, '3. Activ. ec. în care este impl. accidentatul*:', 'employer.assignmentCaen')
    line(t, '4. Alte activit. economice ale ag. ec.*:', keep=True)
    caen_row(t, '', repeat=True)
    grid(doc, '5. Dimensiunea întreprinderii:', 'enterpriseSize', 'D5')
    t = table(doc, [26, 34, 36, 34, 35])
    if not annex:
        line(t, '6. Organizarea activit. de prev. și protecție', keep=True)
        option_row(t, 'safetyOrganization', 'D6')
    note(t, '*) Se vor completa codurile de Diviziune, Grupa, respectiv Clasa conform codificărilor CAEN.')


def build_fiam():
    doc = document('Formular pentru înregistrarea accidentului de muncă', 1)
    t = table(doc, [58, 107], pad=(38, 90))
    left, right = row(t, keep=True)
    p = left.paragraphs[0]
    p.alignment = C
    text(p, 'FORMULAR PENTRU\nÎNREGISTRAREA\nACCIDENTULUI DE MUNCĂ', size=12, bold=True)
    text(p, '\nFIAM Nr.', bold=True)
    number, year = row(table(left, [30, 24]))
    for cell, label, path in ((number, 'Număr', 'fiam.number'), (year, 'An', 'fiam.year')):
        field(cell, label, path, centered=True)
    shade(right, PALE)
    p = right.paragraphs[0]
    p.alignment = C
    text(p, 'A. ' + FORM_HEADINGS['A'] + ':', bold=True)
    p = para(right.add_paragraph(), before=3)
    text(p, '1. Nr. Accident la angajator*: ', bold=True)
    text(p, value('case.registerNumber'), bold=True)
    field_instruction(p, '* Nr. accident la angajator – va fi completat de angajatorul care înregistrează accidentul de muncă.')
    p = para(right.add_paragraph(), before=3)
    text(p, '2. ITM care ia în evidență accidentul:', bold=True)
    p.paragraph_format.tab_stops.add_tab_stop(Mm(35))
    text(p, '\nCod județ**: ' + value('case.employerSeatItm.code')
         + '\tNume Județ: ' + value('case.employerSeatItm.name'))
    field_instruction(p, '** COD JUDEȚ – Se completează conform ANEXA CLASIFICĂRI – CLASIFICARE 1 – Codul județului.')
    p = line(t, '3. Cine a efectuat cercetarea accidentului:', keep=True)
    p.paragraph_format.tab_stops.add_tab_stop(Mm(72))
    p.paragraph_format.tab_stops.add_tab_stop(Mm(115))
    text(p, '\nITM: ' + value('case.investigatorItmCode') + ' ' + value('case.investigatorItmName')
         + '\tNr. P.V.*: ' + value('case.reportNumber') + '\tdata: ' + value('case.reportDate'))
    field_instruction(p, '* Nr. P.V. și data – Se completează în cazul accidentelor mortale, colective sau cu invaliditate cercetate de Inspectoratele Teritoriale de Muncă.')
    p = line(t, 'Angajator:', 'case.investigatingEmployer')
    p.paragraph_format.tab_stops.add_tab_stop(Mm(98))
    inline_checkbox(p, '\tInspecția Muncii:', 'case.labourInspection')
    field_instruction(p, 'Dacă accidentul a fost cercetat de ITM – completați codul și numele acestuia. Dacă cercetarea a fost făcută de un agent economic – completați numele acestuia. Dacă cercetarea a fost făcută de către Inspecția Muncii – bifați căsuța corespunzătoare.')

    employer_sections(doc, annex=False)

    t = table(doc, [82.5, 82.5])
    title(t, 'E')
    rubric(t, [('1. Denumire angajator', 'host.name')], [2])
    rubric(t, [('2. Județul', 'host.county'), ('3. Cod UNIC*', 'host.id')])
    note(t, '(* Pentru angajator persoană fizică în locul Codului UNIC se va înscrie Codul Numeric Personal.)')
    rubric(t, [('4. Locul producerii accidentului', 'case.place')], [2])
    note(t, '(Completați locul unde s-a produs accidentul precizând compartimentul funcțional unde a avut loc acesta: secția, atelierul, locul/punctul de muncă.)')

    t = table(doc, [21, 21, 21, 21, 22, 20, 20, 19])
    title(t, 'F')
    rubric(t, [('1. Numele', 'victim.surname'), ('2. Prenumele', 'victim.givenName')], [4, 4])
    note(t, '(Se va completa cu MAJUSCULE numele și prenumele persoanei accidentate.)')
    rubric(t, [('3. Cod numeric personal', 'victim.cnp'), ('4. Vârsta persoanei accidentate', 'victim.age')], [5, 3])
    note(t, '(Înscrieți codul numeric personal din actul de identitate al accidentatului.)')
    line(t, '5. Domiciliu:', keep=True)
    rubric(t, [('Localitate', 'victim.city'), ('Strada', 'victim.street'), ('Nr.', 'victim.no')], [3, 4, 1])
    rubric(t, [('Bloc', 'victim.block'), ('Scara', 'victim.stairs'), ('Etaj', 'victim.floor'),
               ('Ap.', 'victim.flat'), ('Tel.', 'victim.phone'), ('Județul', 'victim.county')], [1, 1, 1, 1, 2, 2])
    cells = row(t, [4, 4])
    p = cells[0].paragraphs[0]
    text(p, '6. Carnet Muncă', size=8, bold=True)
    p.paragraph_format.tab_stops.add_tab_stop(Mm(29))
    text(p, '\nSeria ' + value('victim.workBookSeries') + '\tNr. ' + value('victim.workBookNumber'))
    field(cells[1], '7. Contract de asigurare nr.', 'victim.insurance')
    table_separator(doc.add_paragraph(), new_page=True)
    grid(doc, '8. Statut profesional:', 'employmentStatus', 'F8',
         foot='(Bifați căsuța corespunzătoare Statutului Profesional al persoanei accidentate.)')
    t = table(doc, [24, 34, 38, 36, 33])
    option_row(t, 'maritalStatus', 'F9', leading='9. St. Civilă')
    p = line(t, '10. Pers. în întreținere:')
    p.paragraph_format.tab_stops.add_tab_stop(Mm(53))
    p.paragraph_format.tab_stops.add_tab_stop(Mm(88))
    text(p, '\tcopii: ' + value('victim.children') + '\talte: ' + value('victim.otherDependents'))
    note(t, '(Bifați căsuța corespunzătoare stării civile. Completați nr. copiilor minori și a altor persoane aflate în întreținere.)')
    option_row(t, 'citizenship', 'F11', leading='11. Cetățenie:')
    p = line(t, '12. Sex: ')
    for item in LISTS['sex']:
        inline_checkbox(p, item['label'], option_path('F12', item))
        text(p, ' ')
    inline_checkbox(p, '13. Persoană cu handicap', 'victim.disability')
    text(p, ' (Poziția 13 se bifează numai dacă este cazul.)', size=8, italic=True)

    t = table(doc, [29, 34, 28, 32, 21, 21])
    title(t, 'G')
    rubric(t, [('1. Ocupația accidentatului', 'victim.occupation'),
               ('Codificare conform COR', 'victim.cor')], [4, 2])
    note(t, '(Denumirea în clar a ocupației lucrătorului, conform COR.)')
    cells = row(t)
    field(cells[0], '2. Nr. de schimburi', 'victim.shifts')
    text(cells[1].paragraphs[0], '3. Nr. total ore de lucru', bold=True)
    for cell, item in zip(cells[2:], LISTS['shiftLength']):
        inline_checkbox(cell.paragraphs[0], item['label'], option_path('G3', item))
    p = line(t, '4. Nr. zile lucrătoare pe săptămână la angajator:', 'victim.workDays')
    field_instruction(p, '(Precizați câte zile lucrătoare are săptămâna de lucru la angajator.)')
    date_row(t, '5. Vechime în muncă (data primei încadrări):', 'dates.hire', spans=[3, 1, 1, 1])
    date_row(t, '6. Vechime în ocupație (data primei încadrări în ocupație):', 'dates.role', spans=[3, 1, 1, 1])
    date_row(t, '7. Vechime la locul de muncă (data încadrării la locul de muncă):', 'dates.post', spans=[3, 1, 1, 1])

    t = table(doc, [45, 22, 48, 50])
    title(t, 'H')
    date_row(t, '1. Data producerii accidentului', 'dates.event')
    rubric(t, [('2. Ziua din săptămână*', 'case.weekday'), ('3. Ora din zi*', 'case.hour'),
               ('4. Ora de la încep. schimbului*', 'case.shiftHour')], [2, 1, 1])
    for cell, instruction in zip(row(t, [2, 1, 1]), (
        '*(Completați în clar și codificat – valori de la 1 la 7)',
        '*(Valori de la 00 la 23)',
        '*(Valori de la 01 la 24)',
    )):
        text(cell.paragraphs[0], instruction, size=8, italic=True)

    t = table(doc, [30, 29, 39, 26, 41])
    title(t, 'I')
    cells = row(t)
    text(cells[0].paragraphs[0], '1. FEL ACCIDENT:', bold=True)
    for cell, item in zip(cells[1:3], LISTS['accidentScope']):
        inline_checkbox(cell.paragraphs[0], item['label'], option_path('I1', item))
    field(cells[3], 'Nr. accidentați', 'case.injured')
    field(cells[4], 'Din care decedați', 'case.deceased')
    option_row(t, 'accidentType', 'I2', leading='2. TIP ACCIDENT:', spans=[1, 3, 1])
    date_row(t, '3. Data începerii incapacității', 'dates.itmStart', spans=[2, 1, 1, 1])
    date_row(t, '4. Data terminării incapacității', 'dates.itmEnd', spans=[2, 1, 1, 1])
    rubric(t, [('5. Nr. zile Incapacitate Temporară de Muncă (ITM) cumulate', 'case.incapacityDays'),
               ('6. Din care câte zile de spitalizare?', 'case.hospitalDays')], [3, 2])
    option_row(t, 'incapacityEnding', 'I7', leading='7. Modalitate de terminare a ITM:', spans=[2, 1, 1, 1])
    note(t, '(În cazul încadrării accidentatului într-un grad de INVALIDITATE – se vor completa informațiile de la poziția 8.)')
    cells = row(t)
    text(cells[0].paragraphs[0], '8. Grad INVALIDITATE:', bold=True)
    for cell, item in zip(cells[1:4], LISTS['invalidityGrade']):
        inline_checkbox(cell.paragraphs[0], item['label'], option_path('I8', item))
    p = cells[4].paragraphs[0]
    field_code(p, '9. Nr. decizie INV: ', 'case.invalidityDecision')
    field_code(p, '\nData: ', 'case.invalidityDate')
    note(t, '(Se vor bifa căsuțele corespunzătoare situației accidentatului. Data emiterii deciziei de INVALIDITATE are forma: zz/ll/aaaa.)')

    table_separator(doc.add_paragraph(), new_page=True)
    grid(doc, '1. Efectul asupra organismului (Tipul leziunii):', 'injuryType', 'J1', section='J',
         foot='(Bifați o singură căsuță – corespunzător efectului pe care l-a avut accidentul asupra organismului.)')
    grid(doc, '2. Localizarea leziunii (Partea de corp rănită):', 'bodyPart', 'J2',
         foot='(Bifați o singură căsuță – corespunzător localizării leziunii.)')
    table_separator(doc.add_paragraph(), new_page=True)
    t = table(doc, [86, 27, 24, 28])
    title(t, 'K')
    option_row(t, 'activityFrequency', 'K1', leading='1. Victima efectua activitatea respectivă în mod:')
    option_row(t, 'activityParticipation', 'K2', leading='2. În cadrul activității efectuate, persoana accidentată acționa:', spans=[1, 1, 2])
    option_row(t, 'activityTraining', 'K3', leading='3. Pentru activitatea desfășurată, persoana accidentată era:')
    cells = row(t, [1, 3])
    p = cells[0].paragraphs[0]
    inline_checkbox(p, '4. Persoana accidentată trebuia să poarte/utilizeze echipament de protecție?', 'case.ppeRequired')
    p = cells[1].paragraphs[0]
    inline_checkbox(p, 'dacă DA – utiliza echipamentul de protecție?', 'case.ppeUsed')
    option_row(t, 'rescue', 'K5',
               leading='5. Accidentul a avut loc în urma unei acțiuni întreprinse din proprie inițiativă pentru salvare:', spans=[2, 1, 1])
    t = table(doc, [156.5, 8.5], pad=(18, 55))
    for prompt, name in (
        ('6. Accidentul a avut loc în urma unei acțiuni întreprinse din proprie inițiativă pentru prevenirea sau înlăturarea unui pericol', 'preventedDanger'),
        ('7. Accidentul a avut loc în timpul îndeplinirii îndatoririlor de serviciu în afara granițelor țării', 'workAbroad'),
        ('8. Accidentul a avut loc în timpul unei activități cultural sportive', 'sports'),
        ('9. Accidentul a avut loc în timpul unei vizite organizate la o persoană fizică/juridică', 'organisedVisit'),
        ('10. Accidentatul se afla în perioada de testare profesională în vederea angajării', 'employmentTest'),
        ('11. Persoana accidentată a fost victima unui accident de traseu', 'commuteAccident'),
        ('12. Persoana accidentată a fost victima unui accident de circulație', 'roadAccident'),
        ('13. Accidentatul a fost victima unei agresiuni, în timpul îndeplinirii sarcinilor de serviciu', 'assault'),
    ):
        label, box = row(t)
        text(label.paragraphs[0], prompt)
        box.paragraphs[0].alignment = C
        check(box.paragraphs[0], 'case.' + name)
    note(t, '(Bifați căsuțele corespunzătoare.)')
    grid(doc, '14. Punctul de lucru:', 'workstation', 'K14')

    grid(doc, '15. Mediul de muncă (de lucru):', 'workEnvironment', 'K15',
         subnote='(Bifați căsuța corespunzătoare mediului de muncă – de lucru.)')
    grid(doc, '16. Activitatea desfășurată:', 'workingProcess', 'K16',
         subnote='(Bifați căsuța corespunzătoare activității specifice desfășurate în momentul accidentării.)')

    table_separator(doc.add_paragraph(), new_page=True)
    grid(doc, '17. Acțiune fizică efectivă:', 'physicalActivity', 'K17',
         subnote='(Bifați căsuța corespunzătoare acțiunii fizice efective desfășurate de accidentat.)')
    material(doc, '18. Agentul material al Acțiunii Fizice Efective (echipamentul de muncă)',
             'case.physicalAgent', '(Se va completa în clar și codificat agentul material al Acțiunii Fizice Efective.)')
    grid(doc, '19. Abaterea (Acțiunea Generatoare):', 'deviation', 'K19',
         subnote='(Bifați căsuța corespunzătoare abaterii – acțiunea generatoare.)')
    material(doc, '20. Agentul material al ABATERII (echipamentul de muncă)',
             'case.deviationAgent', '(Se va completa în clar și codificat agentul material al ABATERII.)')

    grid(doc, '21. Contact – Modalitatea de rănire:', 'contact', 'K21',
         subnote='(Se va completa în clar și codificat tipul de contact – modalitatea de rănire.)')
    material(doc, '22. Agentul material al CONTACTULUI – Modalității de rănire:',
             'case.contactAgent', '(Se va completa în clar și codificat agentul material al CONTACTULUI.)')
    t = table(doc, [165])
    ribbon(t, '23. CAUZE', centered=False)
    grid(doc, 'a. CAUZE DEPENDENTE DE EXECUTANT', 'workerCauses', 'K23a')

    grid(doc, 'b. CAUZE DEPENDENTE DE MIJLOACELE DE PRODUCȚIE',
         'equipmentCauses', 'K23b')
    grid(doc, 'c. CAUZE DEPENDENTE DE SARCINA DE MUNCĂ',
         'taskCauses', 'K23c')

    grid(doc, 'd. CAUZE DEPENDENTE DE MEDIUL DE MUNCĂ', 'environmentCauses', 'K23d')
    t = table(doc, [165], pad=(65, 110))
    title(t, 'L')
    cell, = row(t, height=23)
    text(cell.paragraphs[0], value('case.description'))
    signature_strip(doc)
    t = table(doc, [165], pad=(24, 65))
    note(t, 'NOTĂ: pentru completarea prezentului formular se vor utiliza caractere MAJUSCULE sau dactilografiere.')
    citations(doc, 1)
    return doc


def save(doc, filename):
    from io import BytesIO

    word_ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    drawing_ns = 'http://schemas.openxmlformats.org/drawingml/2006/main'
    data = {}
    source = BytesIO()
    doc.save(source)
    with ZipFile(source) as package:
        for name in package.namelist():
            content = package.read(name)
            if name.startswith('word/') and name.endswith('.xml'):
                root = etree.fromstring(content)
                for fonts in root.iter(f'{{{word_ns}}}rFonts'):
                    for attr in list(fonts.attrib):
                        del fonts.attrib[attr]
                    for script in ('ascii', 'hAnsi', 'eastAsia', 'cs'):
                        fonts.set(f'{{{word_ns}}}{script}', 'Arial')
                for lang in root.iter(f'{{{word_ns}}}lang'):
                    lang.set(f'{{{word_ns}}}val', 'ro-RO')
                for element in root.iter():
                    if etree.QName(element).namespace == drawing_ns and 'typeface' in element.attrib:
                        element.set('typeface', 'Arial')
                if name == 'word/settings.xml':
                    for setting in root.iter(qn('w:compatSetting')):
                        if setting.get(qn('w:name')) == 'compatibilityMode':
                            setting.set(qn('w:val'), '15')
                if name == 'word/numbering.xml':
                    for level in root.iter(qn('w:lvl')):
                        if level.find(qn('w:numFmt')).get(qn('w:val')) == 'bullet':
                            level.find(qn('w:lvlText')).set(qn('w:val'), '–')
                if name == 'word/fontTable.xml':
                    for child in list(root):
                        root.remove(child)
                    add_xml(root, 'font', name='Arial')
                content = etree.tostring(root, encoding='UTF-8', xml_declaration=True, standalone=True)
            data[name] = content
    buffer = BytesIO()
    with ZipFile(buffer, 'w', compression=ZIP_DEFLATED) as package:
        for name, content in data.items():
            entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            package.writestr(entry, content, compress_type=ZIP_DEFLATED)
    (TEMPLATES / filename).write_bytes(buffer.getvalue())


def citations(doc, annex):
    for reference in (f'Ordinul 3/2007 – anexa {annex}', 'Ordinul 3/2007 – anexa 3',
                      'H.G. 1425/2006 – art. 140'):
        text(para(doc.add_paragraph()), reference, italic=True)


def annex_signatures(doc):
    t = table(doc, [82.5, 82.5], grid=False, outer=False, vertical=False, pad=(40, 90))
    captions = row(t, keep=True)
    for cell, label in zip(captions, (
        'Semnătura conducătorului unității (angajatorului)',
        'Semnătura inspectorului de muncă care a verificat formularul',
    )):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, label, size=9, bold=True)
    mark, _ = row(t, height=16, keep=True)
    mark.paragraphs[0].alignment = C
    text(mark.paragraphs[0], 'L.S.', size=9)
    for cell, path in zip(row(t), ('employer.signedDate', 'inspection.verificationDate')):
        p = cell.paragraphs[0]
        p.alignment = C
        text(p, 'Data ' + value(path), size=9)


def build_annex():
    doc = document('Anexa la FIAM', 2)
    t = table(doc, [77, 88], pad=(38, 90))
    heading, itm = row(t)
    p = heading.paragraphs[0]
    p.alignment = C
    text(p, 'ANEXA LA FIAM NR. ', size=12, bold=True)
    text(p, value('fiam.number') + ' / ' + value('fiam.year'), bold=True)
    p = para(heading.add_paragraph(), align=C, before=3)
    text(p, 'PENTRU ÎNREGISTRAREA FINALIZĂRII INCAPACITĂȚII TEMPORARE DE MUNCĂ',
         size=10, bold=True)
    shade(itm, PALE)
    p = itm.paragraphs[0]
    text(p, 'A. DATE DE IDENTIFICARE A FORMULARULUI', bold=True)
    p = para(itm.add_paragraph(), before=3)
    text(p, '1. ITM care a înregistrat accidentul', bold=True)
    p = para(itm.add_paragraph())
    p.paragraph_format.tab_stops.add_tab_stop(Mm(32))
    text(p, 'Cod județ ' + value('case.registeringItm.code')
         + '\tNume județ ' + value('case.registeringItm.name'))

    employer_sections(doc, annex=True)

    t = table(doc, [70, 50, 45])
    ribbon(t, 'E. DATE DE IDENTIFICARE A PERSOANEI ACCIDENTATE')
    rubric(t, [('1. Numele', 'victim.surname'), ('2. Prenumele', 'victim.givenName'),
               ('3. Cod numeric personal', 'victim.cnp')])
    note(t, 'Înscrieți cu majuscule numele și prenumele, apoi codul numeric personal din actul de identitate.')

    t = table(doc, [72, 30, 30, 33])
    ribbon(t, 'F. DATE DESPRE MOMENTUL PRODUCERII ACCIDENTULUI')
    date_row(t, '1. Data producerii accidentului', 'dates.event')

    t = table(doc, [63, 30, 22, 22, 28])
    ribbon(t, 'G. DATE DESPRE FINALIZAREA INCAPACITĂȚII TEMPORARE DE MUNCĂ (ITM)')
    option_row(t, 'accidentType', 'I2', leading='1. Tip accident (la finalizarea ITM)', spans=[1, 2, 2])
    date_row(t, '2. Data începerii incapacității', 'dates.itmStart', spans=[1, 2, 1, 1])
    date_row(t, '3. Data terminării incapacității', 'dates.itmEnd', spans=[1, 2, 1, 1])
    rubric(t, [('4. Nr. zile de incapacitate temporară de muncă (ITM) cumulate', 'case.incapacityDays'),
               ('5. Din care câte zile de spitalizare?', 'case.hospitalDays')], [2, 3])
    option_row(t, 'incapacityEnding', 'I7', leading='6. Modalitate de terminare a ITM', spans=[1, 2, 1, 1])
    note(t, 'În cazul încadrării într-un grad de invaliditate, completați pozițiile 7 și 8.')
    option_row(t, 'invalidityGrade', 'I8', leading='7. Grad de invaliditate', spans=[1, 2, 1, 1])
    rubric(t, [('8. Nr. deciziei de invaliditate', 'case.invalidityDecision'),
               ('Data emiterii (zz/ll/aaaa)', 'case.invalidityDate')], [2, 3])
    annex_signatures(doc)
    citations(doc, 2)
    return doc


if __name__ == '__main__':
    TEMPLATES.mkdir(parents=True, exist_ok=True)
    save(build_fiam(), 'work_accident_fiam.docx')
    save(build_annex(), 'work_accident_fiam_annex.docx')
