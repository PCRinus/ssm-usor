"""Builds the documents of an accident case (ADR 050), which belong to the case, not to a set.

    pnpm --filter @ssm-usor/document-engine build-work-accidents

Not imported: the wording is ours, after the models the Norme of H.G. 1425/2006 prescribe (annex
13, the communication; annex 14, the statement) and the chapters they set (art. 128 and 129 for
the investigation report, art. 122 and 123 for the scene note and the opis), with the ITM Iași
models as a guide for the commission's decision and the scene note. Written as plain OOXML on the
sheets' package (`build_sheets.write`): its styles and branding footer, the running header of
the decisions with "Pag. X din Y" on every page, house tables and the form grids of the training
sheets. A form's blanks are boxes and ruled rows, never dots, and a sentence's a line of
underscores, as the fire forms' are: a fact the case lacks prints empty, to fill in by hand. The merge data is built by `buildWorkAccidentDocumentData` (src/work-accidents.ts).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from build_sheets import (  # noqa: E402
    ALL, FORM_GRID, SIGNING_ROOM, TEXT_WIDTH, THIN, cell, cell_paragraph, escape,
    form_grid, paragraph, rpr, row, rubric, section, table, text_value, write)

CAPTION_GREY = '8A8A8A'
# The caption's 8 pt line: the room above it and the line make the house's 25 mm signing space.
CAPTION_LINE = 184
WRITING_ROW = 400
SIGNED_ROW = 851
LETTER_RIGHT = 'semnătura și ștampila'
SIGNATURE = 'semnătura'
FILLED = {
    'client.representativeName': 16, 'client.representativeRole': 12,
    'appointingEmployer.representativeName': 16, 'appointingEmployer.representativeRole': 12,
    'commission.decisionNumber': 6, 'commission.decisionDate': 10,
    'event.place': 24, 'event.victimNames': 20,
    'sceneNote.date': 10, 'sceneNote.time': 6, 'sceneNote.author': 20, 'sceneChanges.date': 10,
    'statement.declarant.name': 20, 'statement.pageCount': 5,
    'report.number': 6, 'report.date': 10, 'report.from': 10, 'report.to': 10, 'report.where': 20,
    'time': 6, 'dossier.totalPages': 4, 'letter.number': 6, 'letter.date': 10, 'letter.recipient': 30,
}


def blanks(content):
    for key, width in FILLED.items():
        content = content.replace(f'{{{{{key}}}}}', f'{{{{{key}}}}}{{{{^{key}}}}}{"_" * width}{{{{/{key}}}}}')
    return content


def text(content, **options):
    options.setdefault('after', 120)
    return paragraph(blanks(content), **options)


def tag(name):
    return paragraph(name, after=0)


def corner(content):
    return paragraph(content, align='right', after=120)


def title(content, after=60, before=0):
    return paragraph(blanks(content), size=12, bold=True, align='center', before=before, after=after, keep=True)


def subtitle(content, after=240):
    return paragraph(blanks(content), bold=True, align='center', after=after, keep=True)


def heading(content, before=240):
    return paragraph(content, bold=True, before=before, after=80, keep=True)


def subheading(content):
    return paragraph(content, bold=True, italic=True, before=120, after=60, keep=True)


def item(content, *, last=False):
    """A dash item hung from the first tier, a tab after its dash, as the house lists are."""
    return (
        '<w:p><w:pPr><w:pStyle w:val="Normal"/><w:keepNext w:val="false"/><w:widowControl/>'
        f'<w:spacing w:before="0" w:after="{120 if last else 40}"/><w:ind w:left="720" w:hanging="360"/>'
        f'<w:jc w:val="left"/>{rpr()}</w:pPr><w:r>{rpr()}<w:t xml:space="preserve">–</w:t></w:r>'
        f'<w:r>{rpr()}<w:tab/><w:t xml:space="preserve">{escape(content)}</w:t></w:r></w:p>'
    )


def ruled(count, height=WRITING_ROW, *, keep=False):
    """Rows to write on by hand, a thin line under each, as the model's dotted lines are."""
    line = THIN.format(side='bottom')
    writing = cell_paragraph()
    if keep:
        writing = writing.replace('<w:keepNext w:val="false"/>', '<w:keepNext w:val="true"/>')
    rows = [
        f'<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="{height}" w:hRule="exact"/></w:trPr>'
        f'<w:tc><w:tcPr><w:tcW w:w="{TEXT_WIDTH}" w:type="dxa"/><w:tcBorders>{line}</w:tcBorders>'
        f'<w:vAlign w:val="bottom"/></w:tcPr>{writing}</w:tc></w:tr>'
        for _ in range(count)
    ]
    return table([TEXT_WIDTH], rows, padding=0) + paragraph(after=0, size=1, keep=keep)


def free_text(key, lines, *, after=120, keep=False):
    """The case's text where it has one, else ruled rows to write it on."""
    return (
        section(key, paragraph(f'{{{{{key}}}}}', after=after, keep=keep))
        + section(key, ruled(lines, keep=keep), inverted=True)
    )


def field(label, key, lines, *, keep=False):
    """`keep` holds the last field on the page of the signatures that follow it."""
    return heading(label, before=160) + free_text(key, lines, keep=keep)


def box(label, units, value, height=None):
    return rubric(label, units, text_value(value), *([height] if height else []))


def blank(units):
    return {'units': units, 'sides': (), 'valign': 'top', 'content': lambda room: [cell_paragraph()]}


def inline_box(content, units):
    return {'units': units, 'sides': ALL, 'valign': 'center',
            'content': lambda room: [cell_paragraph(blanks(content))]}


def grid(lines):
    return form_grid(lines) + paragraph(after=0, size=1)


def grey_caption(caption):
    run = (
        '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/>'
        f'<w:b w:val="false"/><w:color w:val="{CAPTION_GREY}"/><w:sz w:val="16"/><w:szCs w:val="16"/>'
        '<w:lang w:val="ro-RO"/></w:rPr>'
    )
    return (
        '<w:p><w:pPr><w:pStyle w:val="TableContents"/><w:keepNext w:val="true"/>'
        f'<w:spacing w:before="{SIGNING_ROOM - CAPTION_LINE}" w:after="0"/><w:jc w:val="center"/>{run}</w:pPr>'
        f'<w:r>{run}<w:t xml:space="preserve">{escape(caption)}</w:t></w:r></w:p>'
    )


def signer(lines, name, caption=SIGNATURE):
    """One signing space: who signs, 25 mm for the signature (and the stamp) with its grey
    caption at the foot, then the name in bold."""
    return (
        [cell_paragraph(line, align='center').replace('<w:keepNext w:val="false"/>', '<w:keepNext w:val="true"/>')
         for line in lines]
        + [grey_caption(caption), cell_paragraph(name, bold=True, align='center')]
    )


def signatures(*signers):
    """Signing spaces side by side, in a table without lines that never splits, their captions on
    one line."""
    width = TEXT_WIDTH // len(signers)
    widths = [width] * (len(signers) - 1) + [TEXT_WIDTH - width * (len(signers) - 1)]
    lines = max(len(content) for content in signers)
    aligned = [content[:-2] + [cell_paragraph()] * (lines - len(content)) + content[-2:] for content in signers]
    cells = [cell(each, content) for each, content in zip(widths, aligned)]
    return (
        paragraph(after=200, size=1, keep=True)
        + table(widths, [row(cells)])
        + paragraph(after=0, size=1)
    )


def data_table(columns, *, loop=None, values=None, rows=(), blank_loop=None, height=None, size=10, caption=''):
    """A house table: `columns` are `(share of the width, heading)`, its header repeated on every
    page; then a row per item of `loop` with `values`, a blank row per item of `blank_loop`, to
    fill in by hand, and the `rows` given."""
    total = sum(share for share, _ in columns)
    widths = [TEXT_WIDTH * share // total for share, _ in columns]
    widths[-1] = TEXT_WIDTH - sum(widths[:-1])

    def body_row(cells_text, *, bold=False):
        return row([
            cell(width, [cell_paragraph(content, bold=bold, size=size)], borders=ALL)
            for width, content in zip(widths, cells_text)
        ], height=height)

    def looped(name, cells_text):
        cells_text = list(cells_text)
        cells_text[0] = f'{{{{#{name}}}}}{cells_text[0]}'
        cells_text[-1] = f'{cells_text[-1]}{{{{/{name}}}}}'
        return body_row(cells_text)

    header = row([
        cell(width, [cell_paragraph(heading_text, bold=True, align='center', size=size)], borders=ALL,
             valign='center')
        for width, (_, heading_text) in zip(widths, columns)
    ], header=True)
    body = []
    if loop:
        body.append(looped(loop, values))
    if blank_loop:
        body.append(looped(blank_loop, [''] * len(columns)))
    body += [body_row(each, bold=bold) for each, bold in rows]
    return table(widths, [header, *body], caption=caption) + paragraph(after=0, size=1)


def letterhead(employer='client', *, after=360):
    return (
        paragraph(f'{{{{{employer}.legalName}}}}', size=11, bold=True, after=0, keep=True)
        + section(f'{employer}.identification', paragraph(f'{{{{{employer}.identification}}}}', after=0))
        + paragraph(after=after, size=1)
    )


def employer_signs(caption=LETTER_RIGHT, lead='Angajator,', *, employer='client'):
    return signer([lead, f'{{{{{employer}.legalName}}}}', f'{{{{{employer}.representativeRole}}}}'],
                  f'{{{{{employer}.representativeName}}}}', caption)


def communication_victims(*, first_group):
    victims = [
        ('Nume', 'lastName'),
        ('Prenume', 'firstName'),
        ('Ocupație', 'occupation'),
        ('Vechime în ocupație', 'occupationSeniority'),
        ('Vechime la locul de muncă', 'workplaceSeniority'),
        ('Vârsta', 'age'),
        ('Starea civilă', 'maritalStatus'),
        ('Copii în întreținere', 'childrenInCare'),
        ('Alte persoane în întreținere', 'otherDependants'),
        ('Unitatea medicală la care a fost internat accidentatul', 'hospital'),
    ]
    slots = ('first', 'second', 'third')
    shares = (20, 23, 19, 19) if first_group else (31, 23, 23)
    widths = [TEXT_WIDTH * share // 100 for share in shares]
    widths.append(TEXT_WIDTH - sum(widths))
    label_width, *slot_widths = widths[1:] if first_group else widths

    def field_cell(value, width, *, align='left', header=False):
        return cell(width, [cell_paragraph(value, size=9, bold=header, align=align)], borders=ALL, line=THIN)

    header = [
        field_cell('Victime', label_width, header=True),
        *[field_cell(f'Victima {{{{{slot}.number}}}}', width, align='center', header=True)
          for slot, width in zip(slots, slot_widths)],
    ]
    if first_group:
        header.insert(0, cell(widths[0], []))
    rows = [row(header, header=True)]
    for label, key in victims:
        fields = [field_cell(label, label_width), *[
            field_cell(f'{{{{{slot}.{key}}}}}', width) for slot, width in zip(slots, slot_widths)
        ]]
        if first_group:
            if key == 'occupation':
                left = cell(widths[0], [
                    cell_paragraph('Numele/Funcția persoanei care comunică', size=8, after=30),
                    cell_paragraph('{{communication.communicator}}', size=9),
                ], borders=ALL, merge='restart', line=THIN)
            elif key in ('lastName', 'firstName', 'hospital'):
                left = cell(widths[0], [])
            else:
                left = cell(widths[0], [], borders=ALL, merge='continue', line=THIN)
            fields.insert(0, left)
        rows.append(row(fields))
    return table(widths, rows, padding=55, caption=FORM_GRID)


def communication():
    shares = [13, 12, 13, 13, 12, 12, 13, 12]
    widths = [TEXT_WIDTH * share // 100 for share in shares]
    widths[-1] = TEXT_WIDTH - sum(widths[:-1])

    def head(content, width, *, span=1, merge=None):
        return cell(width, [cell_paragraph(content, bold=True, align='center', size=8)], borders=ALL, span=span,
                    merge=merge, valign='center')

    def value(content, width):
        return cell(width, [cell_paragraph(content, align='center', size=8)], borders=ALL, valign='center')

    def continued(width):
        return cell(width, [cell_paragraph(size=8)], borders=ALL, merge='continue')

    event_rows = [
        row([head('ACCIDENT', sum(widths[0:5]), span=5), head('INCIDENT PERICULOS', widths[5], merge='restart'),
             head('DECIZIA DE ÎNCADRARE INV', sum(widths[6:8]), span=2)], header=True),
        row([head('Colectiv {{event.collectiveMark}}', sum(widths[0:2]), span=2),
             head('Individual {{event.individualMark}}', sum(widths[2:5]), span=3), continued(widths[5]),
             head('Nr./Data', widths[6], merge='restart'), head('Gr.', widths[7], merge='restart')], header=True),
        row([head('Nr. de victime', widths[0]), head('Din care decedați', widths[1]),
             head('Invaliditate evidentă', widths[2]), head('Invaliditate', widths[3]), head('Deces', widths[4]),
             continued(widths[5]), continued(widths[6]), continued(widths[7])], header=True),
        row([value(content, width) for content, width in zip([
            '{{event.victimCount}}', '{{event.deaths}}', '{{event.obviousInvalidity}}', '{{event.invalidity}}',
            '{{event.death}}', '{{event.dangerousIncident}}', '{{event.invalidityDecision}}',
            '{{event.invalidityGrade}}'], widths)], height=480),
    ]
    return ''.join([
        paragraph('(Preluare din H.G. 1425/2006 – Anexa 13)', align='right', italic=True, keep=True),
        title('COMUNICAREA EVENIMENTELOR', after=160),
        grid([
            [box('FIȘA Nr.', 3, '{{communication.number}}'), box('JUDEȚUL', 4, '{{event.county}}'),
             box('LOCALITATEA', 5, '{{event.locality}}')],
            [box('Denumirea angajatorului pe teritoriul căruia s-a produs evenimentul', 5,
                 '{{sceneEmployer.legalName}}'), box('Adresă', 4, '{{sceneEmployer.address}}'),
             box('Telefon', 2, '{{sceneEmployer.phone}}'), box('Cod CAEN', 1, '{{sceneEmployer.caen}}')],
        ]),
        tag('{{#victimEmployers}}'),
        grid([
            [box('Denumirea angajatorului la care este/a fost angajat accidentatul', 5, '{{legalName}}'),
             box('Adresă', 4, '{{address}}'), box('Telefon', 3, '{{phone}}')],
        ]),
        tag('{{/victimEmployers}}'),
        grid([
            [box('Data/Ora producerii', 3, '{{event.dateTime}}'),
             box('Data comunicării', 3, '{{communication.date}}'),
             box('Locul producerii evenimentului', 6, '{{event.place}}')],
        ]),
        tag('{{#victimGroups}}'),
        heading('VICTIME', before=120),
        section('firstGroup', communication_victims(first_group=True)),
        section('firstGroup', communication_victims(first_group=False), inverted=True),
        tag('{{/victimGroups}}'),
        paragraph(after=0, size=1),
        table(widths, event_rows),
        paragraph(after=0, size=1),
        grid([
            [box('Descrierea împrejurărilor care se cunosc și cauze prezumtive în care s-a produs evenimentul', 12,
                 '{{event.description}}', 1760)],
            [box('Consecințele accidentului (în cazul decesului se vor menționa data și ora decesului)', 9,
                 '{{event.consequences}}', 1100),
             rubric('Starea civilă:', 3, lambda room: ''.join(cell_paragraph(line, size=8) for line in
                                                            ('C - căsătorit', 'D - divorțat', 'N - necăsătorit')))],
        ]),
        paragraph('Comunicare făcută conform art. 27 alin. (1) din Legea 319/2006 și art. 108–109 din '
                  'H.G. 1425/2006.', before=120, after=0),
    ])


def commission_decision():
    signing = [
        signatures(employer_signs(employer='appointingEmployer')),
        heading('Luat la cunoștință:', before=180),
        data_table([(8, 'Nr. crt.'), (37, 'Numele și prenumele'), (30, 'Calitatea în comisie'),
                    (25, 'Semnătura')],
                   loop='commission.members', values=['{{$index}}.', '{{name}}', '{{role}}', ''],
                   blank_loop='commission.blankRows', height=SIGNED_ROW, caption=FORM_GRID),
    ]
    return ''.join([
        letterhead('appointingEmployer', after=240),
        title('DECIZIA nr. {{commission.decisionNumber}} din {{commission.decisionDate}}'),
        subtitle('privind numirea comisiei de cercetare a evenimentului din {{event.date}}', after=240),
        text('{{appointingEmployer.representativeName}}, în calitate de {{appointingEmployer.representativeRole}} al '
             '{{appointingEmployer.legalName}}, având în vedere:', after=60, keep=True),
        item('art. 29 alin. (1) lit. a) din Legea 319/2006 a securității și sănătății în muncă;'),
        item('art. 116 alin. (2)–(4) și alin. (6), după caz, din H.G. 1425/2006 pentru aprobarea Normelor '
             'metodologice de aplicare a prevederilor Legii 319/2006,', last=True),
        text('emite prezenta decizie.', after=120),
        paragraph('DECIDE:', bold=True, align='center', after=120, keep=True),
        text('Art. 1. Se numește comisia de cercetare a evenimentului din {{event.date}}, ora {{event.time}}. '
             'Locul producerii evenimentului: {{event.place}}. Persoane accidentate: {{event.victimNames}}. '
             'Componența comisiei:', after=60, keep=True),
        tag('{{#commission.members}}'),
        item('{{name}}{{#jobTitle}}, {{jobTitle}}{{/jobTitle}}, {{employer}} – {{role}};'),
        tag('{{/commission.members}}'),
        section('commission.members', ruled(3), inverted=True),
        paragraph(after=60, size=1),
        text('Art. 2. Comisia de cercetare stabilește împrejurările și cauzele care au condus la producerea '
             'evenimentului, reglementările legale încălcate, răspunderile și măsurile ce trebuie luate pentru '
             'prevenirea altor cazuri similare și determină caracterul accidentului. Cercetarea evenimentului '
             'urmat de incapacitate temporară de muncă se încheie în cel mult 10 zile lucrătoare de la data '
             'producerii, conform art. 120 alin. (1) din H.G. 1425/2006, și se finalizează cu întocmirea '
             'dosarului de cercetare prevăzut la art. 122 din H.G. 1425/2006.'),
        text('Art. 3. Comisia de cercetare are dreptul să ia declarații scrise, să preleveze sau să solicite '
             'prelevarea de probe necesare cercetării, să solicite sau să consulte actele și documentele '
             'angajatorului, care le pune la dispoziție, și să apeleze la experți sau '
             'specialiști pentru efectuarea de expertize tehnice, conform art. 118 alin. (1) și art. 119 '
             'alin. (1) din H.G. 1425/2006.'),
        text('Art. 4. Membrii comisiei de cercetare duc la îndeplinire prevederile prezentei decizii.',
             after=120, keep=True),
        table([TEXT_WIDTH], [row([cell(TEXT_WIDTH, signing)])], padding=0),
    ])


def scene_note():
    return ''.join([
        letterhead(),
        title('NOTĂ DE CONSTATARE LA FAȚA LOCULUI', after=240),
        text('Încheiată astăzi, {{sceneNote.date}}, ora {{sceneNote.time}}, la {{event.place}}, aparținând '
             '{{sceneEmployer.legalName}}, de {{sceneNote.author}}, cu privire la evenimentul produs la data de '
             '{{event.date}}, ora {{event.time}}, conform art. 122 alin. (1) lit. c) din H.G. 1425/2006.'),
        heading('Datele de identificare ale persoanelor accidentate'),
        data_table([(8, 'Nr. crt.'), (46, 'Numele și prenumele'), (46, 'Ocupația/funcția')],
                   loop='victims', values=['{{number}}.', '{{name}}', '{{occupation}}']),
        field('Poziția persoanelor accidentate', 'sceneNote.victimPosition', 4),
        heading('Schița locului', before=160),
        grid([[box('Schița se întocmește la fața locului; schițele și fotografiile se anexează la dosar, însoțite '
                   'de explicații.', 12, '', 3600)]]),
        field('Echipamentul individual de protecție: existența sau inexistența lui și modul în care era purtat de '
              'persoanele accidentate', 'sceneNote.protectiveEquipment', 4),
        field('Starea echipamentelor de muncă implicate în eveniment și modul în care funcționau dispozitivele '
              'de protecție', 'sceneNote.workEquipment', 5),
        field('Închiderea fișei de instruire individuale prin barare și semnătură, pentru fișa întocmită pe '
              'suport hârtie', 'sceneNote.trainingSheets', 2),
        field('Constatări privind împrejurările în care s-a produs evenimentul', 'sceneNote.findings', 5),
        field('Documentele ridicate și probele prelevate sau pentru care s-a solicitat prelevarea',
              'sceneNote.documentsAndSamples', 4),
        field('Alte indicii care pot clarifica cauzele și împrejurările producerii evenimentului',
              'sceneNote.otherClues', 4),
        field('Martori: numele și prenumele, funcția, locul de muncă', 'sceneNote.witnesses', 4),
        heading('Semnăturile martorilor', before=160),
        data_table([(8, 'Nr. crt.'), (37, 'Numele și prenumele'), (30, 'Martor asistent sau implicat în eveniment'),
                    (25, 'Semnătura')],
                   rows=[([f'{number}.', '', '', ''], False) for number in (1, 2, 3)], height=SIGNED_ROW),
        signatures(
            signer(['Întocmit,', '{{sceneNote.authorRole}}'], '{{sceneNote.authorName}}'),
            employer_signs(),
        ),
    ])


def scene_changes():
    return ''.join([
        letterhead(),
        title('PROCES-VERBAL'),
        subtitle('privind modificarea stării de fapt rezultate din producerea evenimentului'),
        text('Încheiat astăzi, {{sceneChanges.date}}, la {{event.place}}.'),
        text('{{client.legalName}}, prin {{client.representativeName}}, {{client.representativeRole}}, '
             'consemnează pe propria răspundere, conform art. 111 alin. (3) din H.G. 1425/2006, modificările '
             'aduse stării de fapt rezultate din producerea evenimentului din data de {{event.date}}, ora '
             '{{event.time}}, înainte de primirea acordului organelor care efectuează cercetarea.'),
        field('Motivele pentru care starea de fapt a trebuit modificată', 'sceneChanges.reasons', 4),
        heading('Modificările efectuate după producerea evenimentului'),
        data_table([(8, 'Nr. crt.'), (48, 'Modificarea efectuată'), (18, 'Data și ora'), (26, 'Cine a efectuat-o')],
                   loop='sceneChanges.changes', values=['{{$index}}.', '{{description}}', '{{when}}', '{{by}}'],
                   blank_loop='sceneChanges.blankRows', height=WRITING_ROW * 2),
        field('Schițele și fotografiile făcute înainte de modificare', 'sceneChanges.sketchesAndPhotos', 3),
        field('Obiectele care conțin sau poartă o urmă a evenimentului, identificate, ridicate și predate '
              'organelor care efectuează cercetarea', 'sceneChanges.objects', 3, keep=True),
        signatures(employer_signs()),
    ])


STATEMENT_IDENTITY = [
    [('Subsemnatul/Subsemnata', 12, 'name')],
    [('fiul (fiica) lui', 6, 'father'), ('și al (a)', 6, 'mother')],
    [('născut(ă) în localitatea', 5, 'birthLocality'), ('județul', 4, 'birthCounty'),
     ('la data de', 3, 'birthDate')],
    [('cu domiciliul stabil în județul', 6, 'domicile.county'), ('localitatea', 6, 'domicile.locality')],
    [('str.', 6, 'domicile.street'), ('nr.', 2, 'domicile.number'), ('bl.', 2, 'domicile.block'),
     ('sc.', 2, 'domicile.entrance')],
    [('et.', 1, 'domicile.floor'), ('ap.', 1, 'domicile.apartment'), ('sectorul', 2, 'domicile.sector'),
     ('posesor al BI/CI seria', 5, 'identity.series'), ('nr.', 3, 'identity.number')],
    [('eliberat(ă) la data de', 9, 'identity.issuedOn'), ('CNP', 3, 'cnp')],
    [('de profesie', 6, 'profession'), ('angajat(ă) la', 6, 'employer')],
    [('din data de', 3, 'employedSince'), ('în funcția de', 9, 'jobTitle')],
]


def statement_identity():
    lines = [[box(label, units, f'{{{{statement.declarant.{key}}}}}') for label, units, key in line]
             for line in STATEMENT_IDENTITY]
    lines += [
        [box('cu privire la evenimentul din data de', 4, '{{event.date}}'), box('ora', 2, '{{event.time}}'),
         box('ce a avut loc la', 6, '{{event.place}}')],
        [box('la locul de muncă', 6, '{{statement.workplace}}'), box('situat', 6, '{{statement.workplaceAddress}}')],
        [box('și în care au fost implicați numiții', 12, '{{statement.involved}}')],
    ]
    return grid(lines)


def attestation():
    return grid([
        [box('Dată în fața mea/noastră, azi', 3, '{{statement.takenOn}}'),
         box('Membru comisie de cercetare/inspector de muncă', 5, '{{statement.takenBy}}'),
         inline_box('Posesor legitimație nr. {{statement.badge}}{{^statement.badge}}______/______'
                    '{{/statement.badge}}', 4)],
        [box('Membrii comisiei de cercetare a evenimentului', 12, '{{commission.memberNames}}')],
    ])


def statement():
    return ''.join([
        corner('Anexa nr. 14 la Normele metodologice de aplicare a Legii 319/2006'),
        grid([[blank(8), inline_box('Conține {{statement.pageCount}} pagini', 4)]]),
        attestation(),
        title('DECLARAȚIE', before=240, after=240),
        statement_identity(),
        paragraph('declar următoarele:', before=160, after=80, keep=True),
        free_text('statement.text', 18, keep=True),
        signatures(signer(['Semnătura,'], '{{statement.declarant.name}}')),
        paragraph('(Preluare din H.G. 1425/2006 – Anexa 14) NOTĂ: Când rândurile pentru declarație nu sunt '
                  'suficiente, aceasta se va continua pe pagini '
                  'separate, care vor fi numerotate și semnate de declarant.', italic=True, before=240,
                  after=0),
        paragraph('Formular conform art. 123 lit. g) din H.G. 1425/2006.', after=0),
        section('statement.text', continuation(), inverted=True),
    ])


def continuation():
    """A page to go on writing by hand, signed by the declarant as the model's note asks; the
    running header numbers it."""
    return ''.join([
        paragraph('DECLARAȚIE – continuare', size=12, bold=True, align='center', after=240, keep=True,
                  page=True),
        paragraph(blanks('Declarant: {{statement.declarant.name}}'), after=120, keep=True),
        ruled(22),
        signatures(signer(['Semnătura,'], '{{statement.declarant.name}}')),
    ])


def statement_copy():
    return ''.join([
        corner('Forma tehnoredactată a declarației, conform art. 123 lit. h) din H.G. 1425/2006'),
        attestation(),
        title('DECLARAȚIE', before=240),
        subtitle('forma tehnoredactată'),
        statement_identity(),
        paragraph('declar următoarele:', before=160, after=80, keep=True),
        free_text('statement.text', 18, keep=True),
        text('Declarant: {{statement.declarant.name}}. Originalul declarației poartă semnătura declarantului.',
             before=120, keep=True),
        signatures(signer(['Conform cu originalul,', 'membru al comisiei de cercetare'],
                          '{{statement.certifiedBy}}')),
    ])


CHAPTERS = [
    ('i) Descrierea detaliată a locului, echipamentului de muncă, a împrejurărilor și modului în care s-a '
     'produs evenimentul', None),
    ('i.1) Descrierea detaliată a locului producerii evenimentului', 'report.place'),
    ('i.2) Descrierea detaliată a echipamentului de muncă', 'report.equipment'),
    ('i.3) Descrierea detaliată a împrejurărilor', 'report.circumstances'),
    ('i.4) Descrierea detaliată a modului în care s-a produs evenimentul', 'report.howItHappened'),
    ('j) Urmările evenimentului și/sau urmările suferite de persoanele accidentate', 'report.consequences'),
    ('k) Cauza producerii evenimentului', 'report.cause'),
    ('l) Alte cauze care au concurat la producerea evenimentului', 'report.otherCauses'),
    ('m) Alte constatări făcute cu ocazia cercetării evenimentului', 'report.otherFindings'),
    ('n) Persoanele răspunzătoare de încălcarea reglementărilor legale, din capitolele de la lit. k), l) și m)',
     'report.responsible'),
    ('o) Propuneri pentru sancțiuni administrative și disciplinare', 'report.sanctionProposals'),
    ('p) Propuneri pentru cercetare penală', 'report.criminalProposals'),
    ('q) Caracterul accidentului', 'report.character'),
    ('r) Angajatorul care înregistrează accidentul de muncă sau incidentul periculos', 'report.registration'),
]


def report_victim():
    return grid([
        [box('Numele și prenumele', 6, '{{name}}'), box('Cetățenia', 3, '{{citizenship}}'),
         box('Vârsta', 3, '{{age}}')],
        [box('Starea civilă', 4, '{{maritalStatus}}'), box('Numărul de copii minori', 4, '{{minorChildren}}'),
         box('Data ultimului instructaj în domeniul SSM', 4, '{{lastTraining}}')],
        [box('Domiciliul', 12, '{{domicile}}')],
        [box('Locul de muncă la care este încadrat', 6, '{{workplace}}'),
         box('Profesia de bază', 6, '{{baseProfession}}')],
        [box('Ocupația în momentul accidentării', 8, '{{occupation}}'), box('Cod COR', 4, '{{corCode}}')],
        [box('Vechimea în muncă', 4, '{{workSeniority}}'),
         box('Vechimea în funcție sau în meserie', 4, '{{occupationSeniority}}'),
         box('Vechimea la locul de muncă', 4, '{{workplaceSeniority}}')],
        [box('Autorizarea pentru activitatea desfășurată, dacă aceasta o cere', 12, '{{authorization}}')],
    ])


def report_employer():
    return grid([
        [box('{{role}}', 12, '{{legalName}}')],
        [box('Sediul', 8, '{{address}}'), box('CUI', 4, '{{cui}}')],
        [box('Reprezentantul legal', 6, '{{representative}}'),
         box('Nr. de înregistrare la Registrul Comerțului', 6, '{{registrationNumber}}')],
        [box('Adresa punctului de lucru', 8, '{{workplaceAddress}}'), box('Cod CAEN', 4, '{{caen}}')],
        [box('Documentul prin care s-a certificat autorizarea de funcționare din punctul de vedere al securității '
             'și sănătății în muncă', 12, '{{ssmAuthorization}}')],
    ])


def investigation_report():
    chapters = []
    for label, key in CHAPTERS:
        if key is None:
            chapters.append(heading(label))
        else:
            label_xml = subheading(label) if label.startswith('i.') else heading(label)
            chapters.append(label_xml + free_text(key, 6))
    return ''.join([
        letterhead(),
        title('PROCES-VERBAL DE CERCETARE'),
        subtitle('nr. {{report.number}} din {{report.date}}'),
        text('Încheiat conform art. 128 și art. 129 din H.G. 1425/2006, ca urmare a cercetării evenimentului '
             'produs la data de {{event.date}}.'),
        heading('a) Data încheierii procesului-verbal'),
        text('{{report.date}}'),
        heading('b) Numele persoanelor și în ce calitate efectuează cercetarea evenimentului'),
        text('Cercetarea a fost efectuată de comisia de cercetare numită prin Decizia nr. '
             '{{commission.decisionNumber}} din {{commission.decisionDate}} a {{appointingEmployer.legalName}}, '
             'în temeiul art. 29 '
             'alin. (1) lit. a) din Legea 319/2006 și al art. 116 din H.G. 1425/2006, formată din:', after=60,
             keep=True),
        tag('{{#commission.members}}'),
        item('{{name}}{{#jobTitle}}, {{jobTitle}}{{/jobTitle}}, {{employer}} – {{role}};'),
        tag('{{/commission.members}}'),
        section('commission.members', ruled(3), inverted=True),
        paragraph(after=60, size=1),
        section('report.firstInvestigators', text('Au participat la primele cercetări: {{report.firstInvestigators}}')),
        heading('c) Perioada de timp și locul în care s-a efectuat cercetarea'),
        text('Cercetarea s-a efectuat în perioada {{report.from}} – {{report.to}}, la {{report.where}}.'),
        section('report.extension', text('Prelungirea termenului de cercetare a fost solicitată pentru următoarele '
                                         'motive: {{report.extension}}')),
        heading('d) Obiectul cercetării'),
        text('Evenimentul cercetat s-a produs la data de {{event.date}}, ora {{event.time}}. '
             'Locul producerii evenimentului: {{event.place}}. Persoane accidentate: {{event.victimNames}}. '
             'Cercetarea stabilește împrejurările și cauzele care au condus la producerea evenimentului, '
             'reglementările legale încălcate, răspunderile și măsurile ce trebuie luate pentru prevenirea altor '
             'cazuri similare. Totodată, determină caracterul accidentului.'),
        heading('e) Data și ora producerii evenimentului'),
        text('{{event.date}}, ora {{event.time}}'),
        tag('{{#report.deaths}}'),
        text('{{name}} a decedat la data de {{date}}, ora {{time}}.'),
        tag('{{/report.deaths}}'),
        heading('f) Locul producerii evenimentului'),
        text('{{event.place}}'),
        heading('g) Datele de identificare ale angajatorului pe teritoriul căruia s-a produs evenimentul, '
                'numele reprezentantului său legal, precum și denumirea/numele angajatorului la care este/a fost '
                'angajat accidentatul, numele reprezentantului său legal'),
        tag('{{#report.employers}}'),
        report_employer(),
        paragraph(after=120, size=1),
        tag('{{/report.employers}}'),
        heading('h) Datele de identificare ale persoanelor accidentate'),
        tag('{{#victims}}'),
        subheading('Victima {{number}}'),
        report_victim(),
        tag('{{/victims}}'),
        *chapters,
        heading('s) Măsuri dispuse pentru prevenirea altor evenimente similare și persoanele responsabile pentru '
                'realizarea acestora'),
        data_table([(8, 'Nr. crt.'), (50, 'Măsura'), (17, 'Termenul'), (25, 'Persoana responsabilă')],
                   loop='report.measures', values=['{{$index}}.', '{{measure}}', '{{deadline}}', '{{responsible}}'],
                   blank_loop='report.blankMeasures', height=WRITING_ROW * 2),
        heading('t) Termenul de raportare la inspectoratul teritorial de muncă privind realizarea măsurilor '
                'prevăzute la lit. s)'),
        free_text('report.reportingDeadline', 1),
        heading('u) Numărul de exemplare în care s-a încheiat procesul-verbal de cercetare și repartizarea acestora'),
        free_text('report.copies', 3),
        heading('v) Numele și semnătura persoanelor care au efectuat cercetarea'),
        data_table([(8, 'Nr. crt.'), (37, 'Numele și prenumele'), (30, 'Calitatea în comisie'), (25, 'Semnătura')],
                   loop='commission.members', values=['{{$index}}.', '{{name}}', '{{role}}', ''],
                   blank_loop='commission.blankRows', height=SIGNED_ROW),
        heading('w) Viza angajatorului', before=360),
        signatures(employer_signs(lead='Am luat cunoștință,')),
    ])


def dossier_index():
    return ''.join([
        letterhead(),
        title('OPIS'),
        subtitle('al actelor aflate în dosarul de cercetare a evenimentului din {{event.date}}'),
        data_table([(8, 'Nr. crt.'), (52, 'Documentul'), (12, 'Anexa nr.'), (12, 'Nr. de file'), (16, 'Filele')],
                   loop='dossier.documents', values=['{{$index}}.', '{{title}}', '{{annex}}', '{{pages}}', '{{range}}'],
                   blank_loop='dossier.blankRows', height=WRITING_ROW,
                   rows=[(['', 'Total', '', '{{dossier.totalPages}}', ''], True)]),
        text('Numărul total de file: {{dossier.totalPages}}', before=160),
        text('Filele sunt numerotate conform art. 123 lit. b) din H.G. 1425/2006. '
             'Fiecare document, cu excepția procesului-verbal de cercetare, este identificat în '
             'dosar ca anexă, conform art. 123 lit. c).'),
    ])


def cover_letter():
    return ''.join([
        letterhead(),
        text('Nr. {{letter.number}} din {{letter.date}}', after=360),
        paragraph(blanks('Către: {{letter.recipient}}'), bold=True, after=0, keep=True),
        section('letter.recipientAddress', paragraph('{{letter.recipientAddress}}', after=0, keep=True)),
        section('letter.attention', paragraph('În atenția: {{letter.attention}}', after=0, keep=True)),
        paragraph(after=240, size=1),
        text('Referitor la: {{letter.subject}}', bold=True, after=240),
        text('Vă înaintăm alăturat:', after=60, keep=True),
        tag('{{#letter.items}}'),
        item('{{title}}{{#pages}} (file: {{pages}}){{/pages}}'),
        tag('{{/letter.items}}'),
        section('letter.items', ruled(3), inverted=True),
        paragraph(after=60, size=1),
        section('letter.purpose', text('{{letter.purpose}}')),
        text('Cu stimă,', before=240, keep=True),
        signatures(employer_signs(lead='')),
        section('letter.preparedBy', paragraph('Întocmit: {{letter.preparedBy}}', before=240, after=0)),
    ])


DOCUMENTS = [
    ('accident_communication.docx', 'Comunicarea evenimentului din {{event.date}} · {{client.legalName}}',
     communication),
    ('accident_commission_appointment.docx',
     'Decizia nr. {{commission.decisionNumber}} din {{commission.decisionDate}} · {{appointingEmployer.legalName}}',
     commission_decision),
    ('accident_scene_note.docx', 'Nota de constatare la fața locului · {{client.legalName}}', scene_note),
    ('accident_scene_changes.docx', 'Proces-verbal privind modificarea stării de fapt · {{client.legalName}}',
     scene_changes),
    ('accident_statement.docx', 'Declarație · {{statement.declarant.name}}', statement),
    ('accident_statement_copy.docx', 'Declarație, forma tehnoredactată · {{statement.declarant.name}}',
     statement_copy),
    ('accident_investigation_report.docx', 'Proces-verbal de cercetare nr. {{report.number}} · {{client.legalName}}',
     investigation_report),
    ('accident_dossier_index.docx', 'Opisul dosarului de cercetare · {{client.legalName}}', dossier_index),
    ('accident_cover_letter.docx', 'Adresa nr. {{letter.number}} din {{letter.date}} · {{client.legalName}}',
     cover_letter),
]


if __name__ == '__main__':
    names = sys.argv[1:]
    for name, line, body in DOCUMENTS:
        if not names or name[: -len('.docx')] in names:
            write(name, 'ssm', body(), header_line=blanks(line))
