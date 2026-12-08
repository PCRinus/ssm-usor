"""Builds the FIAM and its annex (Ordinul 3/2007, annexes 1 and 2) on `build_sheets`.

    pnpm --filter @ssm-usor/document-engine build-fiam
"""

import json
import os
from pathlib import Path
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
from build_sheets import escape, write  # noqa: E402

PACKAGE = Path(__file__).resolve().parents[2]
PALE = 'E3E8E0'
SUB = 'F2F4F1'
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
TAG = re.compile(r'\{\{([A-Za-z][A-Za-z0-9_.]*)\}\}')


def load_lists():
    raw = json.loads((PACKAGE.parent / 'contracts/src/fiam-code-lists.json').read_text())
    return {
        name: [
            {'code': None, 'key': item[1], 'label': item[2]} if item[0] is None
            else {'code': item[0], 'label': item[1]}
            for item in items
        ]
        for name, items in raw.items()
    }


LISTS = load_lists()


def mm(v):
    return round(v * 1440 / 25.4)


def pt(v):
    return round(v * 20)


def val(path):
    return '{{' + path + '}}'


def run_props(size=10, *, bold=False, italic=False, hidden=False, color=None, scale=None):
    half = int(round(size * 2))
    parts = [
        '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>',
        '<w:b/>' if bold else '<w:b w:val="false"/>',
        '<w:i/>' if italic else '<w:i w:val="false"/>',
    ]
    if hidden:
        parts.append('<w:vanish/>')
    if color:
        parts.append(f'<w:color w:val="{color}"/>')
    if scale is not None:
        parts.append(f'<w:w w:val="{scale}"/>')
    parts.append(f'<w:sz w:val="{half}"/><w:szCs w:val="{half}"/><w:lang w:val="ro-RO"/>')
    return f'<w:rPr>{"".join(parts)}</w:rPr>'


def styled_run(content, size=10, *, bold=False, italic=False, hidden=False, color=None, scale=None):
    rpr = run_props(size, bold=bold, italic=italic, hidden=hidden, color=color, scale=scale)
    parts = []
    for li, line in enumerate(content.split('\n')):
        if li:
            parts.append('<w:br/>')
        for ti, seg in enumerate(line.split('\t')):
            if ti:
                parts.append('<w:tab/>')
            if seg:
                parts.append(f'<w:t xml:space="preserve">{escape(seg)}</w:t>')
    return f'<w:r>{rpr}{"".join(parts)}</w:r>'


def runs(content, *, size=10, bold=False, italic=False, hidden=False):
    if hidden:
        return styled_run(content, size, bold=bold, italic=italic, hidden=True)
    tags = list(TAG.finditer(content))
    if not tags:
        return styled_run(content, size, bold=bold, italic=italic)
    # Keep placeholder names compact in the authoring view. The merger takes the
    # replacement's typography from the run with the opening braces.
    out, prev = [], 0
    for tag in tags:
        out.append(styled_run(content[prev:tag.start()] + '{{', size, bold=bold, italic=italic))
        out.append(styled_run(tag[1] + '}}', min(size, 6.5), bold=bold, italic=italic, scale=82))
        prev = tag.end()
    if prev < len(content):
        out.append(styled_run(content[prev:], size, bold=bold, italic=italic))
    return ''.join(out)


def check(path):
    return (
        runs(val('#' + path), hidden=True)
        + runs('☒', size=9.5)
        + runs(val('/' + path), hidden=True)
        + runs(val('^' + path), hidden=True)
        + runs('☐', size=9.5)
        + runs(val('/' + path), hidden=True)
    )


def inline_check(label, path):
    return runs(label + '\u00a0') + check(path)


def para(inner='', *, align='left', before=0, after=0, line=None, keep=False, page=False, indent=0,
         tabs=(), style='Normal', rpr_extra=''):
    parts = [f'<w:pStyle w:val="{style}"/>']
    if keep:
        parts.append('<w:keepNext/>')
    if page:
        parts.append('<w:pageBreakBefore/>')
    parts.append('<w:widowControl/>')
    if tabs:
        stops = ''.join(f'<w:tab w:val="left" w:pos="{mm(pos)}"/>' for pos in tabs)
        parts.append(f'<w:tabs>{stops}</w:tabs>')
    if line is None:
        line_attr = ' w:line="240" w:lineRule="auto"'
    elif isinstance(line, tuple):
        line_attr = f' w:line="{line[0]}" w:lineRule="{line[1]}"'
    else:
        line_attr = f' w:line="{pt(line)}" w:lineRule="exact"'
    parts.append(f'<w:spacing w:before="{pt(before)}" w:after="{pt(after)}"{line_attr}/>')
    if indent:
        parts.append(f'<w:ind w:left="{mm(indent)}"/>')
    parts.append(f'<w:jc w:val="{align}"/>')
    if rpr_extra:
        parts.append(rpr_extra)
    return f'<w:p><w:pPr>{"".join(parts)}</w:pPr>{inner}</w:p>'


def separator(*, new_page=False):
    return para(keep=new_page, page=new_page, line=1, rpr_extra='<w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr>')


def tc(width_mm, content, *, span=1, fill=None):
    props = [f'<w:tcW w:w="{mm(width_mm)}" w:type="dxa"/>']
    if span > 1:
        props.append(f'<w:gridSpan w:val="{span}"/>')
    if fill:
        props.append(f'<w:shd w:val="clear" w:color="auto" w:fill="{fill}"/>')
    props.append('<w:vAlign w:val="top"/>')
    return f'<w:tc><w:tcPr>{"".join(props)}</w:tcPr>{content or para()}</w:tc>'


def tr(cells, *, height=None, repeat=False, split=False):
    props = []
    if not split:
        props.append('<w:cantSplit/>')
    if height is not None:
        props.append(f'<w:trHeight w:val="{mm(height)}" w:hRule="atLeast"/>')
    if repeat:
        props.append('<w:tblHeader/>')
    trpr = f'<w:trPr>{"".join(props)}</w:trPr>' if props else ''
    return f'<w:tr>{trpr}{"".join(cells)}</w:tr>'


def tbl(widths, rows_xml, *, grid=True, outer=True, pad=(23, 70), vertical=True):
    total = sum(widths)
    edge_outer = 'single' if outer else 'nil'
    edge_h = 'single' if grid else 'nil'
    edge_v = 'single' if vertical else 'nil'
    borders = (
        f'<w:top w:val="{edge_outer}" w:sz="8" w:space="0" w:color="000000"/>'
        f'<w:left w:val="{edge_outer}" w:sz="8" w:space="0" w:color="000000"/>'
        f'<w:bottom w:val="{edge_outer}" w:sz="8" w:space="0" w:color="000000"/>'
        f'<w:right w:val="{edge_outer}" w:sz="8" w:space="0" w:color="000000"/>'
        f'<w:insideH w:val="{edge_h}" w:sz="4" w:space="0" w:color="000000"/>'
        f'<w:insideV w:val="{edge_v}" w:sz="4" w:space="0" w:color="000000"/>'
    )
    mar = (
        f'<w:top w:w="{pad[0]}" w:type="dxa"/><w:left w:w="{pad[1]}" w:type="dxa"/>'
        f'<w:bottom w:w="{pad[0]}" w:type="dxa"/><w:right w:w="{pad[1]}" w:type="dxa"/>'
    )
    grid_cols = ''.join(f'<w:gridCol w:w="{mm(w)}"/>' for w in widths)
    return (
        f'<w:tbl><w:tblPr><w:tblW w:w="{mm(total)}" w:type="dxa"/><w:jc w:val="center"/>'
        f'<w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>{borders}</w:tblBorders>'
        f'<w:tblLayout w:type="fixed"/><w:tblCellMar>{mar}</w:tblCellMar></w:tblPr>'
        f'<w:tblGrid>{grid_cols}</w:tblGrid>{"".join(rows_xml)}</w:tbl>'
    )


def span_widths(widths, spans):
    out, at = [], 0
    for s in spans or [1] * len(widths):
        out.append((sum(widths[at:at + s]), s))
        at += s
    return out


def field_para(label, path, *, align='left', keep=False):
    return para(runs(label, size=8, bold=True) + runs('\n' + val(path), bold=True), align=align, keep=keep)


def rubric_row(widths, fields, spans=None, *, height=None, keep=False):
    sw = span_widths(widths, spans)
    return tr([tc(w, field_para(label, path, keep=keep), span=s) for (w, s), (label, path) in zip(sw, fields)],
              height=height)


def ribbon_row(widths, heading, *, tint=PALE, centered=True, repeat=False, indent=0, before=0, after=0, subnote=None):
    inner = runs(heading, bold=True) + (runs('\n' + subnote, size=8, italic=True) if subnote else '')
    p = para(inner, align='center' if centered else 'left', keep=True, indent=indent, before=before, after=after)
    return tr([tc(sum(widths), p, span=len(widths), fill=tint)], repeat=repeat)


def title_row(widths, section, **kwargs):
    return ribbon_row(widths, f'{section}. {FORM_HEADINGS[section]}:', **kwargs)


def note_row(widths, content):
    return tr([tc(sum(widths), para(runs(content, size=8, italic=True), indent=0.8), span=len(widths))])


def line_row(widths, label, path=None, *, keep=False, extra='', tabs=()):
    inner = runs(label, bold=True) + (runs(' ' + val(path)) if path else '') + extra
    return tr([tc(sum(widths), para(inner, keep=keep, tabs=tabs), span=len(widths))])


def option_path(field_id, item):
    key = item['code'] if item['code'] is not None else item['key']
    return f'checks.{field_id}.c{key}'


def option_label(item):
    return f'{item["code"]} – {item["label"]}' if item['code'] else item['label']


def option_row(widths, name, field_id, *, leading=None, spans=None, keep=False):
    items = LISTS[name]
    sw = span_widths(widths, spans)
    cells = []
    if leading is not None:
        w, s = sw.pop(0)
        cells.append(tc(w, para(runs(leading, bold=True), keep=keep), span=s))
    assert len(items) == len(sw), (name, len(items), len(sw))
    for (w, s), item in zip(sw, items):
        label = item['label'] if field_id in {'I7', 'I8'} else option_label(item)
        cells.append(tc(w, para(inline_check(label, option_path(field_id, item)), keep=keep), span=s))
    return tr(cells)


def grid_block(heading, collection, field_id, *, section=None, foot=None, subnote=None, breaks=None, size=9, repeat=True):
    items = LISTS[collection]
    if breaks is None:
        breaks = OFFICIAL_COLUMNS.get(collection, ())
    groups = [items[a:b] for a, b in zip((0, *breaks), (*breaks, len(items)))]
    w = WIDTH / len(groups)
    widths = [w] * len(groups)
    rows = []
    if section:
        rows.append(title_row(widths, section, repeat=repeat))
    rows.append(ribbon_row(widths, heading, tint=SUB, centered=False, repeat=repeat,
                           indent=1.3, before=2, after=2, subnote=subnote))
    col_cells = []
    for items_in_col in groups:
        inner_rows = []
        for item in items_in_col:
            if item['code']:
                lbl = runs(item['code'] + ' – ', size=size, bold=True) + runs(item['label'], size=size)
            else:
                lbl = runs(item['label'], size=size)
            inner_rows.append(tr([
                tc(w - 8.5, para(lbl, line=10)),
                tc(8.5, para(check(option_path(field_id, item)), align='center', line=10)),
            ]))
        inner = tbl([w - 8.5, 8.5], inner_rows, grid=False, outer=False, vertical=False, pad=(2, 55))
        col_cells.append(tc(w, inner + separator()))
    rows.append(tr(col_cells, split=True))
    if foot:
        rows.append(note_row(widths, foot))
    return tbl(widths, rows, grid=False, pad=(0, 0))


def date_row(widths, label, path, *, spans=None):
    sw = span_widths(widths, spans)
    cells = [tc(sw[0][0], para(runs(label, bold=True)), span=sw[0][1])]
    for (w, s), part, short in zip(sw[1:], ('ziua', 'luna', 'anul'), ('d', 'm', 'y')):
        cells.append(tc(w, para(runs(part + ': ', size=8) + runs(val(f'{path}.{short}'), bold=True),
                                align='center'), span=s))
    return tr(cells)


def caen_row(widths, label, path='', *, repeat=False):
    sw = span_widths(widths, [4, 2, 2, 2])
    first_inner = runs(val('#employer.otherCaen'), hidden=True) if repeat else runs(label, bold=True)
    cells = [tc(sw[0][0], para(first_inner), span=sw[0][1])]
    prefix = f'{path}.' if path else ''
    for idx, ((w, s), key) in enumerate(zip(sw[1:], ('division', 'group', 'class'))):
        inner = runs(val(prefix + key), bold=True)
        if repeat and idx == 2:
            inner += runs(val('/employer.otherCaen'), hidden=True)
        cells.append(tc(w, para(inner, align='center'), span=s))
    return tr(cells)


def field_code(label, path):
    return runs(label, size=8, bold=True) + runs(val(path), bold=True)


def material_block(heading, path, instruction):
    widths = [125, 40]
    rows = [
        ribbon_row(widths, heading, tint=SUB, centered=False, subnote=instruction),
        tr([
            tc(125, para(runs(val(path + '.name')))),
            tc(40, para(field_code('Cod: ', path + '.code'))),
        ], height=6),
    ]
    return tbl(widths, rows)


def join_blocks(blocks):
    out = []
    for block in blocks:
        if out and out[-1].endswith('</w:tbl>') and block.startswith('<w:tbl>'):
            out.append(separator())
        out.append(block)
    return ''.join(out)


def employer_sections(*, annex):
    w_b = [20, 20, 18, 18, 16, 23, 20, 30]
    b_heading = FORM_HEADINGS['B']
    b_tbl = tbl(w_b, [
        ribbon_row(w_b, 'B. ' + (b_heading.replace('înregistrează', 'a înregistrat') if annex else b_heading)),
        rubric_row(w_b, [('1. Denumire angajator', 'employer.name')], [8]),
        ribbon_row(w_b, 'ADRESA SEDIULUI ANGAJATORULUI:', tint=SUB),
        rubric_row(w_b, [('2. Județul', 'employer.county'), ('3. Cod UNIC*', 'employer.id'),
                         ('4. Localizare geografică', 'employer.geo')], [2, 3, 3]),
        note_row(w_b, '*) În cazul instituțiilor publice (ex. primării) în locul Codului Unic se va înscrie Codul Fiscal, iar în cazul Persoanelor Fizice în locul Codului Unic se va înscrie Codul Numeric Personal.'),
        rubric_row(w_b, [('5. Localitate', 'employer.city'), ('6. Cod POȘTAL', 'employer.postCode')], [5, 3]),
        rubric_row(w_b, [('7. Strada', 'employer.street'), ('8. Nr.', 'employer.no')], [7, 1]),
        rubric_row(w_b, [('9. Bloc', 'employer.block'), ('10. Scara', 'employer.stairs'), ('11. Etaj', 'employer.floor'),
                         ('12. Ap.', 'employer.flat'), ('13. Sect.', 'employer.sector'), ('14. Fax', 'employer.fax'),
                         ('15. Interfon', 'employer.intercom')], [1, 1, 1, 1, 1, 1, 2]),
        rubric_row(w_b, [('16. Tel.', 'employer.phone'), ('17. Interior', 'employer.extension'),
                         ('18. Adresa e-mail', 'employer.email')], [2, 2, 4]),
    ])

    w_c = [41.25] * 4
    c1 = LISTS['employerType']
    c_tbl = tbl(w_c, [
        title_row(w_c, 'C'),
        line_row(w_c, '1. Tip Angajator:', keep=True),
        *[tr([tc(41.25, para(inline_check(item['label'], option_path('C1', item)))) for item in chunk])
          for chunk in (c1[:4], c1[4:])],
    ])
    w_c4 = [82.5, 82.5]
    c_parent = tbl(w_c4, [
        rubric_row(w_c4, [('4. Denumire angajator tutelar', 'employer.parent.name')], [2]),
        rubric_row(w_c4, [('5. CNP/CUI angajator tutelar', 'employer.parent.id'),
                          ('6. Județul angajatorului tutelar', 'employer.parent.county')]),
    ])

    w_d = [28, 22, 18, 16, 11, 12, 12, 12, 16, 18]
    d_hdr = [tc(w, para(runs(lbl, size=8, bold=True), align='center', keep=True), span=s)
             for (w, s), lbl in zip(span_widths(w_d, [4, 2, 2, 2]), ('', 'Diviziunea', 'Grupa', 'Clasa'))]
    d_tbl = tbl(w_d, [
        title_row(w_d, 'D'),
        tr(d_hdr),
        caen_row(w_d, '1. Activitatea economică principală*:', 'employer.primaryCaen'),
        rubric_row(w_d, [('2. Nr. angajați', 'employer.headcount')], [10]),
        caen_row(w_d, '3. Activ. ec. în care este impl. accidentatul*:', 'employer.assignmentCaen'),
        line_row(w_d, '4. Alte activit. economice ale ag. ec.*:', keep=True),
        caen_row(w_d, '', repeat=True),
    ])

    w_d6 = [26, 34, 36, 34, 35]
    d6_rows = []
    if not annex:
        d6_rows.append(line_row(w_d6, '6. Organizarea activit. de prev. și protecție', keep=True))
        d6_rows.append(option_row(w_d6, 'safetyOrganization', 'D6'))
    d6_rows.append(note_row(w_d6, '*) Se vor completa codurile de Diviziune, Grupa, respectiv Clasa conform codificărilor CAEN.'))

    return [
        b_tbl,
        c_tbl,
        grid_block('2. Forma Juridică:*', 'legalForm', 'C2',
                   foot='*) Se va completa forma juridică bifându-se doar o singură căsuță.'),
        grid_block('3. Forma de proprietate:', 'ownership', 'C3'),
        c_parent,
        separator(new_page=True),
        d_tbl,
        grid_block('5. Dimensiunea întreprinderii:', 'enterpriseSize', 'D5'),
        tbl(w_d6, d6_rows),
    ]


def signature_strip():
    items = (
        ('1. Numele și prenumele persoanei din partea angajatorului care a completat formularul', 'preparer.name'),
        ('2. Telefon la care poate fi contactată persoana care a completat formularul', 'preparer.phone'),
        ('3. Semnătura persoanei care a completat formularul', None),
        ('4. Numele și prenumele conducătorului unității (angajatorului)', 'employer.head'),
        ('5. Numele și prenumele inspectorului de muncă ce a verificat formularul', 'inspection.inspector'),
    )
    t1 = tbl([102, 63], [
        tr([
            tc(102, para(runs(label, size=9), keep=idx < 4)),
            tc(63, para(runs(val(path), bold=True), keep=idx < 4) if path else para(line=18, keep=idx < 4)),
        ], height=16 if path is None else None)
        for idx, (label, path) in enumerate(items)
    ], pad=(36, 90))

    t2 = tbl([82.5, 82.5], [
        tr([
            tc(82.5, para(runs('Semnătura conducătorului\nunității (angajatorului)', bold=True), align='center', keep=True)),
            tc(82.5, para(runs('Semnătura inspectorului de muncă\ncare a verificat formularul', bold=True), align='center', keep=True)),
        ]),
        tr([tc(82.5, para(runs('L.S.'), align='center', keep=True)), tc(82.5, para(keep=True))], height=16),
        tr([
            tc(82.5, para(runs('Data: ' + val('employer.signedDate')), align='center')),
            tc(82.5, para(runs('Data: ' + val('inspection.verificationDate')), align='center')),
        ]),
        tr([tc(165, (
            para(runs('Semnătura inspectorului șef', bold=True), align='center', keep=True)
            + para(runs('I.T.M. ' + val('inspection.approvingItm'))
                   + runs('\nData: ' + val('inspection.approvalDate'))
                   + runs('\nL.S.', bold=True), align='center', before=16 * 72 / 25.4)
        ), span=2)]),
    ], grid=False, outer=False, vertical=False, pad=(40, 90))
    return [t1, t2]


def citations(annex):
    return [
        para(runs(ref, italic=True))
        for ref in (f'Ordinul 3/2007 – anexa {annex}', 'Ordinul 3/2007 – anexa 3', 'H.G. 1425/2006 – art. 140')
    ]


def build_fiam_body():
    fiam_box = tbl([30, 24], [
        tr([
            tc(30, field_para('Număr', 'fiam.number', align='center')),
            tc(24, field_para('An', 'fiam.year', align='center')),
        ])
    ])
    a_left = (
        para(runs('FORMULAR PENTRU\nÎNREGISTRAREA\nACCIDENTULUI DE MUNCĂ', size=12, bold=True)
             + runs('\nFIAM Nr.', bold=True), align='center', keep=True)
        + fiam_box + separator()
    )
    a_right = (
        para(runs('A. ' + FORM_HEADINGS['A'] + ':', bold=True), align='center', keep=True)
        + para(runs('1. Nr. Accident la angajator*: ', bold=True)
               + runs(val('case.registerNumber'), bold=True)
               + runs('\n* Nr. accident la angajator – va fi completat de angajatorul care înregistrează accidentul de muncă.', size=8, italic=True),
               before=3)
        + para(runs('2. ITM care ia în evidență accidentul:', bold=True)
               + runs('\nCod județ**: ' + val('case.employerSeatItm.code') + '\tNume Județ: ' + val('case.employerSeatItm.name'))
               + runs('\n** COD JUDEȚ – Se completează conform ANEXA CLASIFICĂRI – CLASIFICARE 1 – Codul județului.', size=8, italic=True),
               before=3, tabs=(35,))
    )
    w_a = [58, 107]
    a_tbl = tbl(w_a, [
        tr([tc(58, a_left), tc(107, a_right, fill=PALE)]),
        line_row(w_a, '3. Cine a efectuat cercetarea accidentului:', keep=True, tabs=(72, 115), extra=(
            runs('\nITM: ' + val('case.investigatorItmCode') + ' ' + val('case.investigatorItmName')
                 + '\tNr. P.V.*: ' + val('case.reportNumber') + '\tdata: ' + val('case.reportDate'))
            + runs('\n* Nr. P.V. și data – Se completează în cazul accidentelor mortale, colective sau cu invaliditate cercetate de Inspectoratele Teritoriale de Muncă.', size=8, italic=True)
        )),
        line_row(w_a, 'Angajator:', 'case.investigatingEmployer', tabs=(98,), extra=(
            inline_check('\tInspecția Muncii:', 'case.labourInspection')
            + runs('\nDacă accidentul a fost cercetat de ITM – completați codul și numele acestuia. Dacă cercetarea a fost făcută de un agent economic – completați numele acestuia. Dacă cercetarea a fost făcută de către Inspecția Muncii – bifați căsuța corespunzătoare.', size=8, italic=True)
        )),
    ], pad=(38, 90))

    w_e = [82.5, 82.5]
    e_tbl = tbl(w_e, [
        title_row(w_e, 'E'),
        rubric_row(w_e, [('1. Denumire angajator', 'host.name')], [2]),
        rubric_row(w_e, [('2. Județul', 'host.county'), ('3. Cod UNIC*', 'host.id')]),
        note_row(w_e, '(* Pentru angajator persoană fizică în locul Codului UNIC se va înscrie Codul Numeric Personal.)'),
        rubric_row(w_e, [('4. Locul producerii accidentului', 'case.place')], [2]),
        note_row(w_e, '(Completați locul unde s-a produs accidentul precizând compartimentul funcțional unde a avut loc acesta: secția, atelierul, locul/punctul de muncă.)'),
    ])

    w_f = [21, 21, 21, 21, 22, 20, 20, 19]
    f_tbl = tbl(w_f, [
        title_row(w_f, 'F'),
        rubric_row(w_f, [('1. Numele', 'victim.surname'), ('2. Prenumele', 'victim.givenName')], [4, 4]),
        note_row(w_f, '(Se va completa cu MAJUSCULE numele și prenumele persoanei accidentate.)'),
        rubric_row(w_f, [('3. Cod numeric personal', 'victim.cnp'), ('4. Vârsta persoanei accidentate', 'victim.age')], [5, 3]),
        note_row(w_f, '(Înscrieți codul numeric personal din actul de identitate al accidentatului.)'),
        line_row(w_f, '5. Domiciliu:', keep=True),
        rubric_row(w_f, [('Localitate', 'victim.city'), ('Strada', 'victim.street'), ('Nr.', 'victim.no')], [3, 4, 1]),
        rubric_row(w_f, [('Bloc', 'victim.block'), ('Scara', 'victim.stairs'), ('Etaj', 'victim.floor'),
                         ('Ap.', 'victim.flat'), ('Tel.', 'victim.phone'), ('Județul', 'victim.county')], [1, 1, 1, 1, 2, 2]),
        tr([
            tc(sum(w_f[:4]), para(
                runs('6. Carnet Muncă', size=8, bold=True)
                + runs('\nSeria ' + val('victim.workBookSeries') + '\tNr. ' + val('victim.workBookNumber')),
                tabs=(29,),
            ), span=4),
            tc(sum(w_f[4:]), field_para('7. Contract de asigurare nr.', 'victim.insurance'), span=4),
        ]),
    ])

    w_f9 = [24, 34, 38, 36, 33]
    sex_extra = ''.join(inline_check(item['label'], option_path('F12', item)) + runs(' ') for item in LISTS['sex'])
    f9_tbl = tbl(w_f9, [
        option_row(w_f9, 'maritalStatus', 'F9', leading='9. St. Civilă'),
        line_row(w_f9, '10. Pers. în întreținere:', tabs=(53, 88),
                 extra=runs('\tcopii: ' + val('victim.children') + '\talte: ' + val('victim.otherDependents'))),
        note_row(w_f9, '(Bifați căsuța corespunzătoare stării civile. Completați nr. copiilor minori și a altor persoane aflate în întreținere.)'),
        option_row(w_f9, 'citizenship', 'F11', leading='11. Cetățenie:'),
        line_row(w_f9, '12. Sex: ', extra=(
            sex_extra
            + inline_check('13. Persoană cu handicap', 'victim.disability')
            + runs(' (Poziția 13 se bifează numai dacă este cazul.)', size=8, italic=True)
        )),
    ])

    w_g = [29, 34, 28, 32, 21, 21]
    g_tbl = tbl(w_g, [
        title_row(w_g, 'G'),
        rubric_row(w_g, [('1. Ocupația accidentatului', 'victim.occupation'), ('Codificare conform COR', 'victim.cor')], [4, 2]),
        note_row(w_g, '(Denumirea în clar a ocupației lucrătorului, conform COR.)'),
        tr([
            tc(w_g[0], field_para('2. Nr. de schimburi', 'victim.shifts')),
            tc(w_g[1], para(runs('3. Nr. total ore de lucru', bold=True))),
            *[tc(w, para(inline_check(item['label'], option_path('G3', item))))
              for w, item in zip(w_g[2:], LISTS['shiftLength'])],
        ]),
        line_row(w_g, '4. Nr. zile lucrătoare pe săptămână la angajator:', 'victim.workDays',
                 extra=runs('\n(Precizați câte zile lucrătoare are săptămâna de lucru la angajator.)', size=8, italic=True)),
        date_row(w_g, '5. Vechime în muncă (data primei încadrări):', 'dates.hire', spans=[3, 1, 1, 1]),
        date_row(w_g, '6. Vechime în ocupație (data primei încadrări în ocupație):', 'dates.role', spans=[3, 1, 1, 1]),
        date_row(w_g, '7. Vechime la locul de muncă (data încadrării la locul de muncă):', 'dates.post', spans=[3, 1, 1, 1]),
    ])

    w_h = [45, 22, 48, 50]
    h_tbl = tbl(w_h, [
        title_row(w_h, 'H'),
        date_row(w_h, '1. Data producerii accidentului', 'dates.event'),
        rubric_row(w_h, [('2. Ziua din săptămână*', 'case.weekday'), ('3. Ora din zi*', 'case.hour'),
                         ('4. Ora de la încep. schimbului*', 'case.shiftHour')], [2, 1, 1]),
        tr([tc(w, para(runs(inst, size=8, italic=True)), span=s)
            for (w, s), inst in zip(span_widths(w_h, [2, 1, 1]), (
                '*(Completați în clar și codificat – valori de la 1 la 7)',
                '*(Valori de la 00 la 23)',
                '*(Valori de la 01 la 24)',
            ))]),
    ])

    w_i = [30, 29, 39, 26, 41]
    i_tbl = tbl(w_i, [
        title_row(w_i, 'I'),
        tr([
            tc(w_i[0], para(runs('1. FEL ACCIDENT:', bold=True))),
            *[tc(w, para(inline_check(item['label'], option_path('I1', item))))
              for w, item in zip(w_i[1:3], LISTS['accidentScope'])],
            tc(w_i[3], field_para('Nr. accidentați', 'case.injured')),
            tc(w_i[4], field_para('Din care decedați', 'case.deceased')),
        ]),
        option_row(w_i, 'accidentType', 'I2', leading='2. TIP ACCIDENT:', spans=[1, 3, 1]),
        date_row(w_i, '3. Data începerii incapacității', 'dates.itmStart', spans=[2, 1, 1, 1]),
        date_row(w_i, '4. Data terminării incapacității', 'dates.itmEnd', spans=[2, 1, 1, 1]),
        rubric_row(w_i, [('5. Nr. zile Incapacitate Temporară de Muncă (ITM) cumulate', 'case.incapacityDays'),
                         ('6. Din care câte zile de spitalizare?', 'case.hospitalDays')], [3, 2]),
        option_row(w_i, 'incapacityEnding', 'I7', leading='7. Modalitate de terminare a ITM:', spans=[2, 1, 1, 1]),
        note_row(w_i, '(În cazul încadrării accidentatului într-un grad de INVALIDITATE – se vor completa informațiile de la poziția 8.)'),
        tr([
            tc(w_i[0], para(runs('8. Grad INVALIDITATE:', bold=True))),
            *[tc(w, para(inline_check(item['label'], option_path('I8', item))))
              for w, item in zip(w_i[1:4], LISTS['invalidityGrade'])],
            tc(w_i[4], para(field_code('9. Nr. decizie INV: ', 'case.invalidityDecision')
                            + field_code('\nData: ', 'case.invalidityDate'))),
        ]),
        note_row(w_i, '(Se vor bifa căsuțele corespunzătoare situației accidentatului. Data emiterii deciziei de INVALIDITATE are forma: zz/ll/aaaa.)'),
    ])

    w_k = [86, 27, 24, 28]
    k_top = tbl(w_k, [
        title_row(w_k, 'K'),
        option_row(w_k, 'activityFrequency', 'K1', leading='1. Victima efectua activitatea respectivă în mod:'),
        option_row(w_k, 'activityParticipation', 'K2', leading='2. În cadrul activității efectuate, persoana accidentată acționa:', spans=[1, 1, 2]),
        option_row(w_k, 'activityTraining', 'K3', leading='3. Pentru activitatea desfășurată, persoana accidentată era:'),
        tr([
            tc(w_k[0], para(inline_check('4. Persoana accidentată trebuia să poarte/utilizeze echipament de protecție?', 'case.ppeRequired'))),
            tc(sum(w_k[1:]), para(inline_check('dacă DA – utiliza echipamentul de protecție?', 'case.ppeUsed')), span=3),
        ]),
        option_row(w_k, 'rescue', 'K5',
                   leading='5. Accidentul a avut loc în urma unei acțiuni întreprinse din proprie inițiativă pentru salvare:', spans=[2, 1, 1]),
    ])

    k_bools = tbl([156.5, 8.5], [
        *[tr([tc(156.5, para(runs(prompt))), tc(8.5, para(check('case.' + name), align='center'))])
          for prompt, name in (
              ('6. Accidentul a avut loc în urma unei acțiuni întreprinse din proprie inițiativă pentru prevenirea sau înlăturarea unui pericol', 'preventedDanger'),
              ('7. Accidentul a avut loc în timpul îndeplinirii îndatoririlor de serviciu în afara granițelor țării', 'workAbroad'),
              ('8. Accidentul a avut loc în timpul unei activități cultural sportive', 'sports'),
              ('9. Accidentul a avut loc în timpul unei vizite organizate la o persoană fizică/juridică', 'organisedVisit'),
              ('10. Accidentatul se afla în perioada de testare profesională în vederea angajării', 'employmentTest'),
              ('11. Persoana accidentată a fost victima unui accident de traseu', 'commuteAccident'),
              ('12. Persoana accidentată a fost victima unui accident de circulație', 'roadAccident'),
              ('13. Accidentatul a fost victima unei agresiuni, în timpul îndeplinirii sarcinilor de serviciu', 'assault'),
          )],
        note_row([156.5, 8.5], '(Bifați căsuțele corespunzătoare.)'),
    ], pad=(18, 55))

    l_tbl = tbl([165], [
        title_row([165], 'L'),
        tr([tc(165, para(runs(val('case.description'))))], height=23),
    ], pad=(65, 110))

    blocks = [
        a_tbl,
        *employer_sections(annex=False),
        e_tbl,
        f_tbl,
        separator(new_page=True),
        grid_block('8. Statut profesional:', 'employmentStatus', 'F8',
                   foot='(Bifați căsuța corespunzătoare Statutului Profesional al persoanei accidentate.)'),
        f9_tbl,
        g_tbl,
        h_tbl,
        i_tbl,
        separator(new_page=True),
        grid_block('1. Efectul asupra organismului (Tipul leziunii):', 'injuryType', 'J1', section='J',
                   foot='(Bifați o singură căsuță – corespunzător efectului pe care l-a avut accidentul asupra organismului.)'),
        grid_block('2. Localizarea leziunii (Partea de corp rănită):', 'bodyPart', 'J2',
                   foot='(Bifați o singură căsuță – corespunzător localizării leziunii.)'),
        separator(new_page=True),
        k_top,
        k_bools,
        grid_block('14. Punctul de lucru:', 'workstation', 'K14'),
        grid_block('15. Mediul de muncă (de lucru):', 'workEnvironment', 'K15',
                   subnote='(Bifați căsuța corespunzătoare mediului de muncă – de lucru.)'),
        grid_block('16. Activitatea desfășurată:', 'workingProcess', 'K16',
                   subnote='(Bifați căsuța corespunzătoare activității specifice desfășurate în momentul accidentării.)'),
        separator(new_page=True),
        grid_block('17. Acțiune fizică efectivă:', 'physicalActivity', 'K17',
                   subnote='(Bifați căsuța corespunzătoare acțiunii fizice efective desfășurate de accidentat.)'),
        material_block('18. Agentul material al Acțiunii Fizice Efective (echipamentul de muncă)',
                       'case.physicalAgent', '(Se va completa în clar și codificat agentul material al Acțiunii Fizice Efective.)'),
        grid_block('19. Abaterea (Acțiunea Generatoare):', 'deviation', 'K19',
                   subnote='(Bifați căsuța corespunzătoare abaterii – acțiunea generatoare.)'),
        material_block('20. Agentul material al ABATERII (echipamentul de muncă)',
                       'case.deviationAgent', '(Se va completa în clar și codificat agentul material al ABATERII.)'),
        grid_block('21. Contact – Modalitatea de rănire:', 'contact', 'K21',
                   subnote='(Se va completa în clar și codificat tipul de contact – modalitatea de rănire.)'),
        material_block('22. Agentul material al CONTACTULUI – Modalității de rănire:',
                       'case.contactAgent', '(Se va completa în clar și codificat agentul material al CONTACTULUI.)'),
        tbl([165], [ribbon_row([165], '23. CAUZE', centered=False)]),
        grid_block('a. CAUZE DEPENDENTE DE EXECUTANT', 'workerCauses', 'K23a'),
        grid_block('b. CAUZE DEPENDENTE DE MIJLOACELE DE PRODUCȚIE', 'equipmentCauses', 'K23b'),
        grid_block('c. CAUZE DEPENDENTE DE SARCINA DE MUNCĂ', 'taskCauses', 'K23c'),
        grid_block('d. CAUZE DEPENDENTE DE MEDIUL DE MUNCĂ', 'environmentCauses', 'K23d'),
        l_tbl,
        *signature_strip(),
        tbl([165], [note_row([165], 'NOTĂ: pentru completarea prezentului formular se vor utiliza caractere MAJUSCULE sau dactilografiere.')], pad=(24, 65)),
        *citations(1),
    ]
    return join_blocks(blocks)


def build_annex_body():
    a_tbl = tbl([77, 88], [
        tr([
            tc(77, (
                para(runs('ANEXA LA FIAM NR. ', size=12, bold=True)
                     + runs(val('fiam.number') + ' / ' + val('fiam.year'), bold=True), align='center')
                + para(runs('PENTRU ÎNREGISTRAREA FINALIZĂRII INCAPACITĂȚII TEMPORARE DE MUNCĂ', bold=True),
                       align='center', before=3)
            )),
            tc(88, (
                para(runs('A. DATE DE IDENTIFICARE A FORMULARULUI', bold=True))
                + para(runs('1. ITM care a înregistrat accidentul', bold=True), before=3)
                + para(runs('Cod județ ' + val('case.registeringItm.code') + '\tNume județ ' + val('case.registeringItm.name')),
                       tabs=(32,))
            ), fill=PALE),
        ]),
    ], pad=(38, 90))

    w_e = [70, 50, 45]
    e_tbl = tbl(w_e, [
        ribbon_row(w_e, 'E. DATE DE IDENTIFICARE A PERSOANEI ACCIDENTATE'),
        rubric_row(w_e, [('1. Numele', 'victim.surname'), ('2. Prenumele', 'victim.givenName'),
                         ('3. Cod numeric personal', 'victim.cnp')]),
        note_row(w_e, 'Înscrieți cu majuscule numele și prenumele, apoi codul numeric personal din actul de identitate.'),
    ])

    w_f = [72, 30, 30, 33]
    f_tbl = tbl(w_f, [
        ribbon_row(w_f, 'F. DATE DESPRE MOMENTUL PRODUCERII ACCIDENTULUI'),
        date_row(w_f, '1. Data producerii accidentului', 'dates.event'),
    ])

    w_g = [63, 30, 22, 22, 28]
    g_tbl = tbl(w_g, [
        ribbon_row(w_g, 'G. DATE DESPRE FINALIZAREA INCAPACITĂȚII TEMPORARE DE MUNCĂ (ITM)'),
        option_row(w_g, 'accidentType', 'I2', leading='1. Tip accident (la finalizarea ITM)', spans=[1, 2, 2]),
        date_row(w_g, '2. Data începerii incapacității', 'dates.itmStart', spans=[1, 2, 1, 1]),
        date_row(w_g, '3. Data terminării incapacității', 'dates.itmEnd', spans=[1, 2, 1, 1]),
        rubric_row(w_g, [('4. Nr. zile de incapacitate temporară de muncă (ITM) cumulate', 'case.incapacityDays'),
                         ('5. Din care câte zile de spitalizare?', 'case.hospitalDays')], [2, 3]),
        option_row(w_g, 'incapacityEnding', 'I7', leading='6. Modalitate de terminare a ITM', spans=[1, 2, 1, 1]),
        note_row(w_g, 'În cazul încadrării într-un grad de invaliditate, completați pozițiile 7 și 8.'),
        option_row(w_g, 'invalidityGrade', 'I8', leading='7. Grad de invaliditate', spans=[1, 2, 1, 1]),
        rubric_row(w_g, [('8. Nr. deciziei de invaliditate', 'case.invalidityDecision'),
                         ('Data emiterii (zz/ll/aaaa)', 'case.invalidityDate')], [2, 3]),
    ])

    sigs = tbl([82.5, 82.5], [
        tr([
            tc(82.5, para(runs('Semnătura conducătorului unității (angajatorului)', size=9, bold=True), align='center', keep=True)),
            tc(82.5, para(runs('Semnătura inspectorului de muncă care a verificat formularul', size=9, bold=True), align='center', keep=True)),
        ]),
        tr([tc(82.5, para(runs('L.S.', size=9), align='center', keep=True)), tc(82.5, para(keep=True))], height=16),
        tr([
            tc(82.5, para(runs('Data ' + val('employer.signedDate'), size=9), align='center')),
            tc(82.5, para(runs('Data ' + val('inspection.verificationDate'), size=9), align='center')),
        ]),
    ], grid=False, outer=False, vertical=False, pad=(40, 90))

    return join_blocks([a_tbl, *employer_sections(annex=True), e_tbl, f_tbl, g_tbl, sigs, *citations(2)])


def field_run(instr, size):
    rpr = run_props(size)
    return (
        f'<w:r>{rpr}<w:fldChar w:fldCharType="begin"/></w:r>'
        f'<w:r>{rpr}<w:instrText xml:space="preserve"> {instr} </w:instrText></w:r>'
        f'<w:r>{rpr}<w:fldChar w:fldCharType="separate"/></w:r>'
        f'{styled_run("1", size)}'
        f'<w:r>{rpr}<w:fldChar w:fldCharType="end"/></w:r>'
    )


def fiam_footer():
    page_num = (
        styled_run('Pag. ', 8)
        + field_run('PAGE', 8)
        + styled_run(' din ', 8)
        + field_run('NUMPAGES', 8)
    )
    brand = styled_run('{{#branding}}Document generat cu SSM Ușor · ssmusor.ro{{/branding}}', 7.5, color='7A7A7A')
    return (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        + para(page_num, align='center', style='Footer', rpr_extra=run_props(8))
        + para(brand, align='center', style='Footer', rpr_extra=run_props(7.5))
        + '</w:ftr>'
    )


if __name__ == '__main__':
    footer = fiam_footer()
    write(os.path.join('case', 'work_accident_fiam.docx'), None, build_fiam_body(),
          footer=footer, house_tables=False)
    write(os.path.join('case', 'work_accident_fiam_annex.docx'), None, build_annex_body(),
          footer=footer, house_tables=False)
