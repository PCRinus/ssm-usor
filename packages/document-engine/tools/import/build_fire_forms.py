"""Builds the four fire-safety forms every client keeps (ADR 020, note of 2026-12-06).

    pnpm --filter @ssm-usor/document-engine build-fire-forms

3.2 the annual training schedule (OMAI 712/2005 art. 22 and 25), 6.5 the drill schedule with the
report form of a drill (OMAI 163/2007 art. 145 lit. a) and 147), 6.6 the own control report
(art. 149 alin. (2)) and 6.7 the record of the training of outside staff (OMAI 712/2005 art. 44).
Written as plain OOXML on the packages of the set: 3.2 on the landscape list 5.1, its box of
document details coded GAI; the forms of section 6 on the work permit 6.2, without a header, as
the other registers and forms of the section.
"""

import os
import re
import sys
import zipfile

from fire_tables import SIGNING_HEIGHT, fire_tables_part
from fire_typography import closed
from signatures import fire_signing_space

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FIRE = os.path.join(ROOT, 'templates', 'fire')
LANDSCAPE = os.path.join(FIRE, '5.1_fire_means_list.docx')
PORTRAIT = os.path.join(FIRE, '6.2_fire_work_permit.docx')

PORTRAIT_WIDTH = 11906 - 1417 - 1134
LANDSCAPE_WIDTH = 16838 - 2 * 1134
LINE = '<w:{side} w:val="single" w:sz="8" w:space="0" w:color="000000"/>'
MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']


def escape(text):
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def rpr(size=10, bold=False, italic=False):
    return (
        '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
        + ('<w:b/>' if bold else '<w:b w:val="false"/>')
        + ('<w:i/>' if italic else '<w:i w:val="false"/>')
        + '<w:color w:val="auto"/><w:spacing w:val="0"/><w:w w:val="100"/>'
        + f'<w:sz w:val="{size * 2}"/><w:szCs w:val="{size * 2}"/><w:lang w:val="ro-RO"/></w:rPr>'
    )


def run(text, size=10, bold=False, italic=False):
    return f'<w:r>{rpr(size, bold, italic)}<w:t xml:space="preserve">{escape(text)}</w:t></w:r>'


def para(
    content='',
    size=10,
    bold=False,
    italic=False,
    jc='left',
    before=0,
    after=0,
    keep=None,
    style='Normal',
    page_break=False,
):
    runs = content if isinstance(content, list) else ([run(content, size, bold, italic)] if content else [])
    keep_next = keep if keep is not None else (bool(content) and _text(runs).rstrip().endswith(':'))
    widow = '<w:widowControl/>' if style == 'Normal' else ''
    return (
        f'<w:p><w:pPr><w:pStyle w:val="{style}"/>'
        f'<w:keepNext w:val="{"true" if keep_next else "false"}"/>'
        + (f'<w:pageBreakBefore w:val="{"true" if page_break else "false"}"/>' if style == 'Normal' else '')
        + f'{widow}<w:bidi w:val="0"/><w:spacing w:before="{before}" w:after="{after}"/>'
        f'<w:ind w:hanging="0" w:left="0"/><w:jc w:val="{jc}"/>{rpr(size, bold, italic)}</w:pPr>'
        + ''.join(runs)
        + '</w:p>'
    )


def _text(runs):
    return ''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', ''.join(runs)))


class Cell:
    def __init__(self, paragraphs, span=1, valign='top'):
        self.paragraphs = paragraphs
        self.span = span
        self.valign = valign


def heading_cell(text, size=9, jc='center', span=1):
    lines = text.split('\n') if text else ['']
    return Cell(
        [para(line, size=size, bold=True, jc=jc, keep=True, style='TableHeading') for line in lines],
        span=span,
        valign='center',
    )


def text_cell(text='', size=10, bold=False, italic=False, jc='left', span=1):
    lines = text.split('\n') if text else ['']
    return Cell(
        [para(line, size=size, bold=bold, italic=italic, jc=jc, keep=False, style='TableContents') for line in lines],
        span=span,
    )


def table(widths, rows, header_rows=0, height=None, borders=True, margin=55):
    grid = ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths)
    out = [
        '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:jc w:val="left"/>'
        '<w:tblInd w:w="0" w:type="dxa"/><w:tblLayout w:type="fixed"/>'
        f'<w:tblCellMar><w:top w:w="{margin}" w:type="dxa"/><w:left w:w="55" w:type="dxa"/>'
        f'<w:bottom w:w="{margin}" w:type="dxa"/><w:right w:w="55" w:type="dxa"/></w:tblCellMar>'
        f'</w:tblPr><w:tblGrid>{grid}</w:tblGrid>'
    ]
    for index, cells in enumerate(rows):
        heading = index < header_rows
        row_height = height(index) if callable(height) else height
        properties = ('<w:tblHeader w:val="true"/>' if heading else '') + '<w:cantSplit/>'
        if row_height and not heading:
            properties += f'<w:trHeight w:val="{row_height}" w:hRule="atLeast"/>'
        out.append(f'<w:tr><w:trPr>{properties}</w:trPr>')
        column = 0
        for cell in cells:
            width = sum(widths[column : column + cell.span])
            last = column + cell.span == len(widths)
            sides = (['top'] if index == 0 else []) + ['left', 'bottom'] + (['right'] if last else [])
            lines = ''.join(LINE.format(side=side) for side in sides) if borders else ''
            out.append(
                f'<w:tc><w:tcPr><w:tcW w:w="{width}" w:type="dxa"/>'
                + (f'<w:gridSpan w:val="{cell.span}"/>' if cell.span > 1 else '')
                + f'<w:tcBorders>{lines}</w:tcBorders><w:vAlign w:val="{cell.valign}"/></w:tcPr>'
                + ''.join(cell.paragraphs)
                + '</w:tc>'
            )
            column += cell.span
        assert column == len(widths), (column, len(widths))
        out.append('</w:tr>')
    out.append('</w:tbl>')
    return ''.join(out)


def fields(rows, width, label_width):
    return table(
        [label_width, width - label_width],
        [[text_cell(label, bold=True), text_cell(value)] for label, value in rows],
        margin=78,
    )


def signatures(width, left, right):
    half = width // 2

    def signer(title, lines):
        return Cell(
            [para(title, jc='center', style='TableContents', keep=False)]
            + [
                para(line, jc='center', before=SIGNING_HEIGHT if index == 0 else 0, style='TableContents', keep=False)
                for index, line in enumerate(lines)
            ]
        )

    return table([half, width - half], [[signer(*left), signer(*right)]], borders=False)


def title(text, after=0):
    return para(text, size=12, bold=True, jc='center', after=after, keep=True)


def with_room(xml, text, height):
    row = next(match for match in re.finditer(r'<w:tr>.*?</w:tr>', xml, re.S) if text in match.group(0))
    roomy = row.group(0).replace(
        '<w:cantSplit/></w:trPr>', f'<w:cantSplit/><w:trHeight w:val="{height}" w:hRule="atLeast"/></w:trPr>', 1
    )
    return xml[: row.start()] + roomy + xml[row.end() :]


def numbered_blank_rows(count, columns):
    return [[text_cell(f'{number}.', size=9, jc='center')] + [text_cell(size=9) for _ in range(columns - 1)] for number in range(1, count + 1)]


def training_schedule():
    width = LANDSCAPE_WIDTH
    # Four Arial digits and an en dash at 8 pt need just over 22 pt besides the side padding.
    month = 640
    widths = [500, 2130, 1300] + [month] * 12
    widths.append(width - sum(widths))
    # One heading row: a heading merged over two rows prints its second line beside the months,
    # where a PDF reader runs the two into one word.
    head = [
        [
            heading_cell('Nr. crt.'),
            heading_cell('Categoria de salariați\n(posturile)'),
            heading_cell('Periodicitatea'),
        ]
        + [heading_cell(numeral) for numeral in ROMAN]
        + [heading_cell('Cine efectuează instruirea')],
    ]
    trainers = (
        '{{#trainingManagers}}{{trainingManagers}} sau, după caz, {{/trainingManagers}}'
        '{{provider.legalName}} – {{fireSafetyTechnician.name}} (cadru tehnic PSI)'
        '{{/fireTrainingSchedule.categories}}'
    )
    category = Cell(
        [
            para('{{label}}', size=9, bold=True, style='TableContents', keep=False),
            para('{{postsText}}', size=9, style='TableContents', keep=False),
        ]
    )
    body = [
        [
            text_cell('{{#fireTrainingSchedule.categories}}{{$index}}.', size=9, jc='center'),
            category,
            text_cell('{{periodicity}}', size=9, jc='center'),
        ]
        + [text_cell('{{%s}}' % key, size=9, jc='center') for key in MONTHS]
        + [text_cell(trainers, size=9)]
    ]
    return ''.join(
        [
            para('Anexă la decizia privind instruirea în domeniul situațiilor de urgență', jc='right'),
            title('GRAFICUL ANUAL DE INSTRUIRE ÎN DOMENIUL SITUAȚIILOR DE URGENȚĂ'),
            para('pentru anul ____________', jc='center', after=80, keep=True),
            para(
                'Graficul anual de instruire al {{client.legalName}}, întocmit în baza prevederilor OMAI '
                '712/2005 – art. 22, art. 25 și art. 26, stabilește periodicitatea instructajului periodic '
                'și zilele în care acesta se execută eșalonat, trecute în coloana fiecărei luni (I–XII), pe '
                'categorii de salariați, {{#fireTrainingSchedule.manyWorkplaces}}la locurile'
                '{{/fireTrainingSchedule.manyWorkplaces}}{{^fireTrainingSchedule.manyWorkplaces}}la locul'
                '{{/fireTrainingSchedule.manyWorkplaces}} de muncă: {{fireTrainingSchedule.workplaceNames}}. '
                'Fiecare ședință durează {{fireTrainingSchedule.periodicLabel}} și urmează tematica anuală '
                'de instruire.',
                after=80,
            ),
            table(widths, head + body, header_rows=1),
            para(
                'Instructajul se consemnează în fișa individuală de instructaj a fiecărui salariat. '
                'Zilele care nu se pot respecta se reprogramează în aceeași lună, iar modificarea se '
                'trece în grafic.',
                before=80,
            ),
            para('Data: {{issueDate}}', before=80, after=80, keep=True),
            signatures(
                width,
                ('Întocmit', ['{{fireSafetyTechnician.name}}', 'Cadru tehnic PSI al {{provider.legalName}}']),
                ('Aprobat', ['{{client.representativeName}}', '{{client.representativeRole}} al {{client.legalName}}']),
            ),
        ]
    )



DRILL_REPORT_HEADINGS = [
    'a) obiectivele și scopul exercițiului',
    'b) mențiuni privind cunoașterea și capacitatea de punere în aplicare a sarcinilor ce revin '
    'personalului de la locul de muncă în caz de incendiu',
    'c) îndeplinirea anumitor bareme de timp stabilite și a timpilor operativi de intervenție',
    'd) mențiuni privind alarmarea (alertarea) personalului',
    'e) aprecieri privind funcționarea mijloacelor tehnice de apărare împotriva incendiilor',
    'f) desfășurarea activității de salvare și evacuare a persoanelor și a materialelor periculoase',
    'g) propunerea de măsuri privind îmbunătățirea activității respective',
]


def drills():
    width = PORTRAIT_WIDTH
    widths = [600, 2500, 1450, 1400, 2005, width - 600 - 2500 - 1450 - 1400 - 2005]
    schedule = table(
        widths,
        [
            [
                heading_cell('Nr. crt.'),
                heading_cell('Locul de muncă'),
                heading_cell('Perioada'),
                heading_cell('Data planificată'),
                heading_cell('Conducătorul exercițiului'),
                heading_cell('Data efectuării'),
            ],
            [
                text_cell('{{#fireDrills.rows}}{{$index}}.', size=9, jc='center'),
                text_cell('{{workplace}}', size=9),
                text_cell('{{period}}', size=9, jc='center'),
                text_cell(size=9),
                text_cell(size=9),
                text_cell('{{/fireDrills.rows}}', size=9),
            ],
        ],
        header_rows=1,
        height=454,
    )
    report_fields = fields(
        [
            ('Data și ora exercițiului', ''),
            ('Locul de muncă', ''),
            ('Felul exercițiului', 'planificat / inopinat'),
            ('Ce s-a exersat', 'alarmarea / evacuarea / stingerea incendiului'),
            ('Conducătorul exercițiului', ''),
            ('Participanți (nume, funcții și semnături)', ''),
        ],
        width,
        3400,
    )
    report = table(
        [4000, width - 4000],
        [[text_cell(heading, bold=True), text_cell()] for heading in DRILL_REPORT_HEADINGS],
        height=794,
    )
    return ''.join(
        [
            para('Unitatea: {{client.legalName}}', after=120),
            title('GRAFICUL EXERCIȚIILOR DE INTERVENȚIE ȘI EVACUARE'),
            para('pentru anul ____________', jc='center', after=240, keep=True),
            para(
                'Grafic întocmit în baza prevederilor OMAI 163/2007 – {{#fromTenEmployees}}art. 18 lit. l) '
                'și m), {{/fromTenEmployees}}art. 144 alin. (2) și art. 145 lit. a) și ale Legii '
                '307/2006 – art. 27 alin. (1) lit. f). Exercițiile se planifică astfel încât la ele să '
                'participe eșalonat toți salariații cu atribuții de intervenție de la locurile de muncă și '
                'verifică modul în care se execută alarmarea, evacuarea și stingerea incendiului.',
                after=120,
            ),
            para(
                'Graficul prevede câte un exercițiu în fiecare semestru, la fiecare loc de muncă. Pentru '
                'spațiile de birouri și pentru spațiile de comerț, exercițiile de alarmare și evacuare se '
                'planifică și se execută o dată la 6 luni (OMAI 262/2010 – art. 121, OMAI 187/2010 – art. '
                '106). Exercițiile inopinate se fac în afara graficului (OMAI 163/2007 – art. 145 lit. b)).',
                after=240,
            ),
            schedule,
            para(
                'Fiecare exercițiu efectuat se consemnează în evidența exercițiilor de intervenție și se '
                'încheie printr-un raport, întocmit pe formularul de mai jos, care se anexează evidenței '
                '(OMAI 163/2007 – art. 146 și art. 147).',
                before=240,
            ),
            para('Data: {{issueDate}}', before=360, after=240, keep=True),
            signatures(
                width,
                ('Întocmit', ['{{fireSafetyTechnician.name}}', 'Cadru tehnic PSI al {{provider.legalName}}']),
                ('Aprobat', ['{{client.representativeName}}', '{{client.representativeRole}} al {{client.legalName}}']),
            ),
            para('Unitatea: {{client.legalName}}', after=120, page_break=True),
            title('RAPORTUL EXERCIȚIULUI DE INTERVENȚIE'),
            para('Nr. __________ din ____________', jc='center', after=240, keep=True),
            para(
                'Raport întocmit la încheierea exercițiului, potrivit OMAI 163/2007 – art. 147, care cere '
                'să cuprindă cel puțin referirile de mai jos. Se completează câte un raport pentru '
                'fiecare exercițiu.',
                after=240,
            ),
            report_fields,
            para('Referirile raportului:', before=240, after=120),
            report,
            signatures(
                width,
                ('Conducătorul exercițiului', ['Numele, funcția și semnătura']),
                ('Luat la cunoștință', ['{{client.representativeName}}', '{{client.representativeRole}} al {{client.legalName}}']),
            ),
        ]
    )



def control_report():
    width = PORTRAIT_WIDTH
    covered_widths = [600, 2200, 2700, 2655, width - 600 - 2200 - 2700 - 2655]
    covered = table(
        covered_widths,
        [
            [
                heading_cell('Nr. crt.'),
                heading_cell('Locul de muncă'),
                heading_cell('Adresa'),
                heading_cell('Instalațiile de apărare împotriva incendiilor'),
                heading_cell('Cuprins în control (DA/NU)'),
            ],
            [
                text_cell('{{#fireControlReport.workplaces}}{{$index}}.', size=9, jc='center'),
                text_cell('{{name}}', size=9),
                text_cell('{{address}}', size=9),
                text_cell('{{installations}}', size=9),
                text_cell('{{/fireControlReport.workplaces}}', size=9),
            ],
            [text_cell(size=9) for _ in covered_widths],
            [text_cell(size=9) for _ in covered_widths],
        ],
        header_rows=1,
        height=454,
    )
    findings_widths = [850, 5550, width - 850 - 5550]
    findings = table(
        findings_widths,
        [[heading_cell('Nr. crt.'), heading_cell('Constatarea'), heading_cell('Locul de muncă')]]
        + numbered_blank_rows(6, 3),
        header_rows=1,
        height=567,
    )
    measures_widths = [850, 4650, 1500, width - 850 - 4650 - 1500]
    measures = table(
        measures_widths,
        [[heading_cell('Nr. crt.'), heading_cell('Măsura propusă'), heading_cell('Termen'), heading_cell('Responsabil')]]
        + numbered_blank_rows(6, 4),
        header_rows=1,
        height=567,
    )
    informed_widths = [600, 3000, 2600, 1800, width - 600 - 3000 - 2600 - 1800]
    informed = table(
        informed_widths,
        [
            [heading_cell('Am luat cunoștință – Raport de control propriu', span=5)],
            [
                heading_cell('Nr. crt.'),
                heading_cell('Numele și prenumele'),
                heading_cell('Funcția'),
                heading_cell('Data'),
                heading_cell('Semnătura'),
            ]
        ]
        + numbered_blank_rows(5, 5),
        header_rows=2,
        height=510,
    )
    return ''.join(
        [
            para('Unitatea: {{client.legalName}}', after=120),
            title('RAPORT DE CONTROL PROPRIU'),
            para(
                'privind respectarea normelor, dispozițiilor și măsurilor de apărare împotriva incendiilor',
                jc='center',
                keep=True,
            ),
            para('Nr. __________ din ____________', jc='center', after=120, keep=True),
            para(
                'Raport întocmit în baza prevederilor OMAI 163/2007 – {{#fromTenEmployees}}art. 18 lit. r) '
                'și {{/fromTenEmployees}}art. 149 alin. (2) și alin. (4)'
                '{{#controlDecision}}, potrivit deciziei privind controlul '
                'propriu{{/controlDecision}}. Controlul efectuat de structurile cu atribuții de '
                'apărare împotriva incendiilor se finalizează prin documente scrise, în care se consemnează '
                'construcțiile și instalațiile cuprinse în control, constatările rezultate din teren și '
                'propunerile de măsuri.',
                after=120,
            ),
            fields(
                [
                    ('Data sau perioada controlului', ''),
                    ('Felul controlului', 'anual / trimestrial / lunar / zilnic / inopinat'),
                    ('Controlul a fost efectuat de (numele și funcția)', ''),
                ],
                width,
                4300,
            ),
            para(
                'a) construcțiile și instalațiile care au fost cuprinse în control',
                bold=True,
                before=120,
                after=120,
                keep=True,
            ),
            covered,
            para('b) constatările rezultate din teren', bold=True, before=120, after=120, keep=True),
            findings,
            para(
                'c) propuneri de măsuri și acțiuni de înlăturare a deficiențelor și de îmbunătățire a '
                'activității',
                bold=True,
                before=240,
                after=120,
                keep=True,
            ),
            measures,
            para(
                'Constatările, măsurile și deciziile adoptate în urma controlului se aduc la cunoștință, '
                'prin documente scrise, tuturor persoanelor implicate. Am luat cunoștință:',
                before=120,
                after=120,
                keep=True,
            ),
            informed,
            para('Data: ____________', before=120, after=80, keep=True),
            signatures(
                width,
                ('Am efectuat controlul', ['Numele, funcția și semnătura']),
                ('Luat la cunoștință', ['{{client.representativeName}}', '{{client.representativeRole}} al {{client.legalName}}']),
            ),
        ]
    )



OUTSIDE_STAFF = [
    'a) personalul societăților comerciale de construcții-montaj și instalații',
    'b) personalul societăților comerciale de reparații, revizii, întreținere și de service',
    'c) personalul care efectuează transport de materiale periculoase',
    'd) personalul de pază aparținând altor societăți comerciale sau firme specializate',
    'e) vizitatori în grup de minimum 5 persoane',
]

PROBLEMATICS = [
    'a) prezentarea procedurilor specifice instructajului introductiv general pentru categoriile de '
    'persoane prevăzute la art. 40 lit. a) și b)',
    'b) prezentarea procedurilor din cadrul instructajului specific locului de muncă pentru '
    'categoriile de persoane prevăzute la art. 40 lit. c) și d)',
    'c) prezentarea unei proceduri special întocmite pentru persoanele prevăzute la art. 40 lit. e), '
    'prin care acestea sunt instruite sumar (în maximum 15 minute) asupra principalelor reguli de '
    'prevenire pe care trebuie să le respecte și sunt atenționate asupra pericolelor existente în '
    'anumite locuri de pe traseul parcurs în incinta operatorului economic sau a instituției',
]


def outside_staff_training():
    width = PORTRAIT_WIDTH
    mark = 1300

    def marked(heading, items):
        return table(
            [width - mark, mark],
            [[heading_cell(heading, jc='left'), heading_cell('Se marchează cu X')]]
            + [
                [text_cell(item), text_cell(jc='center')]
                if isinstance(item, str)
                else [text_cell(item[0]), text_cell(item[1], jc='center')]
                for item in items
            ],
            header_rows=1,
        )

    trainees_widths = [600, 2900, 2400, 1900, width - 600 - 2900 - 2400 - 1900]
    trainees = table(
        trainees_widths,
        [
            [heading_cell('Lista persoanelor instruite – Proces-verbal de instructaj\n'
                          'Unitatea: {{client.legalName}}', span=5)],
            [
                heading_cell('Nr. crt.'),
                heading_cell('Numele și prenumele'),
                heading_cell('Firma'),
                heading_cell('Funcția sau activitatea'),
                heading_cell('Semnătura'),
            ]
        ]
        + numbered_blank_rows(10, 5),
        header_rows=2,
        height=454,
    )
    return ''.join(
        [
            para('Unitatea: {{client.legalName}}', after=120),
            title('PROCES-VERBAL DE INSTRUCTAJ'),
            para('pentru personalul din afara operatorului economic', jc='center', keep=True),
            para('Nr. __________ din ____________', jc='center', after=240, keep=True),
            para(
                'Proces-verbal întocmit în baza prevederilor OMAI 712/2005 – art. 40, art. 43 și art. 44 și '
                'ale deciziei privind instruirea în domeniul situațiilor de urgență, pentru '
                'persoanele care execută temporar activități în incinta {{client.legalName}}, în locurile '
                'unde sunt prezenți factori de risc potențial generatori de situații de urgență.',
                after=240,
            ),
            fields(
                [
                    ('Data, ora și durata instructajului', ''),
                    ('Firma persoanelor instruite și activitatea lor', ''),
                ],
                width,
                3400,
            ),
            para('', after=0, keep=False),
            with_room(
                marked(
                    'Locul din incintă în care se desfășoară activitatea',
                    [
                        ('{{#fireOutsideStaffTraining.places}}{{name}}', '{{/fireOutsideStaffTraining.places}}'),
                        'Alt loc:',
                    ],
                ),
                'Alt loc:',
                454,
            ),
            para('', after=0, keep=False),
            with_room(
                marked(
                    'Instructajul a fost efectuat de',
                    [
                        '{{fireSafetyTechnician.name}}, cadru tehnic cu atribuții în domeniul apărării '
                        'împotriva incendiilor',
                        (
                            '{{#fireOutsideStaffTraining.managers}}{{name}}, {{jobTitleRunOn}} (conducător al '
                            'locului de muncă)',
                            '{{/fireOutsideStaffTraining.managers}}',
                        ),
                        'Altă persoană (numele și funcția):',
                    ],
                ),
                'Altă persoană',
                454,
            ),
            para(
                'Instructajul se efectuează, după caz, de cadrul tehnic cu atribuții în domeniul prevenirii '
                'și stingerii incendiilor, de personalul de specialitate în domeniul protecției civile sau '
                'de șeful locului de muncă respectiv (OMAI 712/2005 – art. 42).',
                before=120,
                after=240,
            ),
            marked('Categoria persoanelor instruite (art. 40)', OUTSIDE_STAFF),
            para('', after=0, keep=False),
            marked('Problematica prezentată (art. 43)', PROBLEMATICS),
            fields([('Alte reguli și pericole prezentate', '')], width, 3400).replace(
                '<w:cantSplit/></w:trPr>', '<w:cantSplit/><w:trHeight w:val="1134" w:hRule="atLeast"/></w:trPr>'
            ),
            para(
                'Prin semnătură, persoanele instruite confirmă că au fost instruite și că vor respecta '
                'regulile prezentate:',
                before=240,
                after=120,
            ),
            trainees,
            signatures(
                width,
                ('Am efectuat instructajul', ['Numele, funcția și semnătura']),
                ('Conducătorul persoanelor instruite', ['Numele, funcția și semnătura']),
            ),
        ]
    )



def write(source, target, body, header=None):
    with zipfile.ZipFile(source) as package:
        names = package.namelist()
        parts = {name: package.read(name) for name in names}
    document = parts['word/document.xml'].decode('utf-8')
    start = document.index('<w:body>') + len('<w:body>')
    section = document.index('<w:sectPr', start)
    parts['word/document.xml'] = (document[:start] + body + document[section:]).encode('utf-8')
    if header:
        for name in names:
            if re.fullmatch(r'word/header\d*\.xml', name):
                xml = parts[name].decode('utf-8')
                for old, new in header.items():
                    assert old in xml, (name, old)
                    xml = xml.replace(old, new)
                parts[name] = xml.encode('utf-8')
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as package:
        for name in names:
            info = zipfile.ZipInfo(name, date_time=(2026, 12, 6, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            data = parts[name]
            if name in ('word/document.xml', 'word/styles.xml'):
                xml = fire_tables_part(name, data.decode('utf-8'), True, os.path.basename(target))
                if name == 'word/document.xml':
                    xml = closed(fire_signing_space(xml))
                data = xml.encode('utf-8')
            package.writestr(info, data)


def main():
    forms = {
        '3.2': (LANDSCAPE, '3.2_fire_training_schedule.docx', training_schedule, {
            '>LSM<': '>GAI<',
            '>Lista cu situația mijloacelor de apărare împotriva incendiilor<': '>Graficul anual de instruire<',
        }),
        '6.5': (PORTRAIT, '6.5_fire_drills.docx', drills, None),
        '6.6': (PORTRAIT, '6.6_fire_control_report.docx', control_report, None),
        '6.7': (PORTRAIT, '6.7_fire_outside_staff_training.docx', outside_staff_training, None),
    }
    for number in sys.argv[1:] or forms:
        source, name, body, header = forms[number]
        write(source, os.path.join(FIRE, name), body(), header)


if __name__ == '__main__':
    main()
