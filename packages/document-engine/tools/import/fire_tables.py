import re

from table_style import (HOUSE_TABLE, PARAGRAPH, P_PR_ORDER, ROW, RUN, TBL_PR_ORDER, apply_keep, around_tables,
                         at_least, body_blocks, edit_properties, edit_row_properties, estimated_height,
                         following_keep_height, grid_of,
                         header_count, house_table, in_schema_order, is_signed_list, keep_next, kind_of,
                         page_room, put, rebuilt, set_paragraph, set_paragraphs_marks, size_of, sized,
                         text_of, with_cells, with_house_style, with_text, with_widths)
from typography import set_spacing

TRAINING_SHEET = 'fisa_instructaj_su.docx'
ROW_DIVIDER = ('<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="20" '
               'w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>')
SIGNING_HEIGHT = 851
REGISTER_HEADERS = ('6.1', '6.3', '6.4')
EQUIPMENT_OPENING = 'VI. Mijloacele de apărare împotriva incendiilor'
INSTALLATION_LIST = 'Instalații de apărare împotriva incendiilor:'
PLACEMENT_LIST = 'Amplasarea mijloacelor de primă intervenție:'
WORKPLACE_HEADING = '{{name}} ({{activityRunOn}})'
UNIT_ACCESSORIES = 'Tabel 2. Lista dotării cu accesorii pentru trecerea apei a hidranților exteriori'
REFERENCE_TITLE = 'NUMĂR ORIENTATIV DE STINGĂTOARE PORTATIVE'
REFERENCE_ROOM = 400 * 20
ANNEX_CLOSING = 'după întreruperea curentului, examinează victima'
EXTINGUISHER_HEADING = '1. Producătorul stingătorului'
REPORT_EQUIPMENT = 'Mijlocul de apărareCantitateaUrmătoarea verificare'
REPORT_STATUS = 'DocumentulStarea'
ACKNOWLEDGEMENT = 'Nr. crt.Numele și prenumeleFuncțiaDataSemnătura'
ROSTER = 'Nr. crt.Numele și prenumeleFirmaFuncția sau activitateaSemnătura'
PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
FOLLOW_UP_FIELDS = {
    '6.7': ('Alte reguli și pericole prezentate',),
    '7.2': ('Calitatea și funcționarea', 'Controalele efectuate'),
}


def split_table(table, at, separator=ROW_DIVIDER):
    table = edit_properties(table, 'tblPr', marked_house)
    rows = ROW.findall(table)
    return (rebuilt(table, rows, rows[:at] + [''] * (len(rows) - at)) + separator
            + rebuilt(table, rows, [''] * at + rows[at:]))


def marked_house(inner):
    return put(inner, 'tblStyle', f'<w:tblStyle w:val="{HOUSE_TABLE}"/>', TBL_PR_ORDER)


def spanning_row(paragraph, columns, header=False):
    span = f'<w:gridSpan w:val="{columns}"/>' if columns > 1 else ''
    properties = '<w:trPr><w:tblHeader/></w:trPr>' if header else ''
    return f'<w:tr>{properties}<w:tc><w:tcPr>{span}</w:tcPr>{paragraph}</w:tc></w:tr>'


def compact_line(paragraph):
    return set_paragraph(paragraph, lambda inner: put(
        inner, 'spacing', '<w:spacing w:before="0" w:after="0"/>', P_PR_ORDER))


def named_table(table, heading):
    widths = grid_of(table)
    row = with_cells(spanning_row(compact_line(heading), len(widths), header=True),
                     lambda column, cell: with_widths(cell, column, widths))
    return table.replace('</w:tblGrid>', '</w:tblGrid>' + row, 1)


def installation_table(heading, item, width):
    title = with_text(heading, INSTALLATION_LIST + ' {{name}}')
    item = with_text(heading, '{{-w:tr installations}}' + text_of(item).removeprefix('–')
                     + '{{/installations}}')
    table = (f'<w:tbl><w:tblPr><w:tblStyle w:val="{HOUSE_TABLE}"/></w:tblPr>'
             f'<w:tblGrid><w:gridCol w:w="{width}"/></w:tblGrid>'
             + spanning_row(compact_line(item), 1) + '</w:tbl>')
    return ROW_DIVIDER + named_table(table, title)


def name_list_tables(xml, number):
    blocks = list(body_blocks(xml))
    texts = [text_of(xml[start:end]).strip() for _, start, end in blocks]
    edits = []

    def block(index):
        _, start, end = blocks[index]
        return xml[start:end]

    def replace(start_index, end_index, value):
        edits.append((blocks[start_index][1], blocks[end_index][2], value))

    workplace = block(texts.index(WORKPLACE_HEADING)) if WORKPLACE_HEADING in texts else None
    for index, (tag, start, end) in enumerate(blocks):
        said = texts[index]
        if number == '5.1':
            if tag == 'tbl' and said.startswith('Mijloc de primă intervențieU/M'):
                table = PARAGRAPH.sub(lambda p: with_text(p.group(), 'Mijloc de primă intervenție – {{name}}'),
                                      block(index), count=1)
                replace(index, index, table)
            if tag == 'tbl' and said.startswith('AmplasamentMijloc') and texts[index - 1] == PLACEMENT_LIST:
                heading = with_text(block(index - 1), PLACEMENT_LIST + ' {{name}}')
                replace(index - 1, index, ROW_DIVIDER + named_table(block(index), heading))
            if tag == 'p' and said == INSTALLATION_LIST:
                inventory = next(block(i) for i in range(index) if blocks[i][0] == 'tbl')
                width = sum(grid_of(inventory))
                replace(index, index + 3, installation_table(block(index), block(index + 2), width))
            if tag == 'p' and said == UNIT_ACCESSORIES:
                replace(index, index, with_text(block(index), UNIT_ACCESSORIES + ' la nivelul unității'))
            if tag == 'tbl' and said.startswith('Nr. crt.Denumirea accesoriului'):
                replace(index, index, block(index).replace('în role de 20 m</w:t>', 'în role de 20\u00a0m</w:t>'))
            if tag == 'tbl' and said.startswith('Categorii de construcții') and grid_of(block(index)) != [10970, 3600]:
                replace(index, index, regrid_table(block(index), [10970, 3600]))
        if number == '5.3' and tag == 'p' and said.startswith('Substanța {{$index}}: '):
            replace(index, index + 1, ROW_DIVIDER + named_table(block(index + 1), block(index)))
        if number == '5.4' and tag == 'p' and said == WORKPLACE_HEADING and texts[index + 1] == '{{#empty}}':
            replace(index, index + 1, block(index + 1) + block(index))
        if number == '5.4' and tag == 'tbl' and said.startswith('Ce se verificăPeriodicitatea'):
            table = regrid_table(xml[start:end], [2500, 2450, 2175, 2230])
            replace(index, index, ROW_DIVIDER + named_table(table, workplace))
    for start, end, value in reversed(edits):
        xml = xml[:start] + value + xml[end:]
    return xml


def regrid_table(table, widths):
    grid = '<w:tblGrid>' + ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths) + '</w:tblGrid>'
    table = re.sub(r'<w:tblGrid>.*?</w:tblGrid>', grid, table, count=1, flags=re.S)
    return ROW.sub(lambda row: with_cells(row.group(0),
                    lambda column, cell: with_widths(cell, column, widths)), table)


def repeat_band(table, paragraphs):
    span = len(grid_of(table))
    row = (f'<w:tr><w:trPr><w:tblHeader/></w:trPr><w:tc><w:tcPr><w:gridSpan w:val="{span}"/>'
           f'</w:tcPr>{"".join(paragraphs)}</w:tc></w:tr>')
    at = table.index('</w:tblGrid>') + len('</w:tblGrid>')
    return table[:at] + row + table[at:]


def regrid(table, widths):
    if widths == grid_of(table):
        return table
    table = re.sub(r'<w:tblGrid>.*?</w:tblGrid>',
                   '<w:tblGrid>' + ''.join(f'<w:gridCol w:w="{width}"/>' for width in widths) + '</w:tblGrid>',
                   table, count=1, flags=re.S)
    rows = ROW.findall(table)
    return rebuilt(table, rows, [with_cells(row, lambda column, cell: with_widths(cell, column, widths))
                                for row in rows])


def separate_fire_tables(xml, number):
    edits = []
    blocks = list(body_blocks(xml))
    for index, (tag, start, end) in enumerate(blocks):
        if tag != 'tbl':
            continue
        table = xml[start:end]
        if number == '5.1' and text_of(table).startswith('Aria utilă ') and 'Mijloc de primă intervenție' in text_of(table):
            edits.append((start, end, split_table(table, 2)))
        if number == '6.2' and text_of(table).startswith('Se eliberează'):
            _, before, after = blocks[index - 1]
            if not text_of(xml[before:after]).strip():
                edits.append((before, after, ROW_DIVIDER))
        if number == '6.2' and len(ROW.findall(table)) > 1:
            rows = ROW.findall(table)
            header = next((i for i, row in enumerate(rows)
                           if text_of(row) == 'ResponsabiliNumele și prenumeleSemnătura'), None)
            if header:
                edits.append((start, end, split_table(table, header)))
            item = next((i for i, row in enumerate(rows) if text_of(row).startswith('7. În zona de lucru')), None)
            if item and header is None:
                permit = rebuilt(table, rows, [
                    row.replace('<w:trHeight w:val="386" w:hRule="atLeast"/>',
                                '<w:trHeight w:val="340" w:hRule="atLeast"/>') if i < item else row
                    for i, row in enumerate(rows)
                ])
                continuation = ('<w:p><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:after="120"/>'
                                '</w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>'
                                'Permis de lucru cu foc nr. __________ – {{client.legalName}}</w:t></w:r></w:p>')
                edits.append((start, end, split_table(permit, item, continuation)))
        if number == '6.3' and index > 0 and text_of(table).startswith('Nr. crt.DataLoculEvenimentul'):
            _, before, after = blocks[index - 1]
            title = xml[before:after]
            if text_of(title) == 'Date evenimente':
                title = title.replace('<w:r><w:br w:type="page"/></w:r>', '')
                title = set_paragraph(title, lambda inner: put(inner, 'spacing', '<w:spacing w:before="0" w:after="0"/>', P_PR_ORDER))
                identity = with_text(
                    title, 'Fișa nr. {{number}}{{#blank}}______{{/blank}} – '
                    '{{name}}{{#blank}}____________________{{/blank}}{{#place}} – {{place}}{{/place}}')
                edits.append((before, end, PAGE_BREAK + repeat_band(table, [title, identity])))
        if number == '6.4' and text_of(table).startswith(EXTINGUISHER_HEADING):
            widths = [1450, 2530, 2850, *([400] * 16)]
            edits.append((start, end, regrid(table, widths + [sum(grid_of(table)) - sum(widths)])))
        if number == '7.2' and text_of(table).startswith(REPORT_STATUS):
            edits.append((start, end, regrid(table, [sum(grid_of(table)) - 4300, 4300])))
        if number == '7.1' and text_of(table).startswith('Date constructive'):
            _, before, after = blocks[index - 1]
            title = xml[before:after]
            if re.match(r'1\.2\..*?Clădirea', text_of(title)):
                table = edit_properties(table, 'tblPr', marked_house)
                row = ('<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>'
                       + title + '</w:tc></w:tr>')
                at = table.index('</w:tblGrid>') + len('</w:tblGrid>')
                edits.append((before, end, table[:at] + row + table[at:] + ROW_DIVIDER))
        if number == '7.1' and text_of(table).startswith('{{#fire.siteSheet.organization}}'):
            edits.append((start, end, regrid(table, [3045, sum(grid_of(table)) - 3045])))
        if text_of(table).startswith(FOLLOW_UP_FIELDS.get(number, ())):
            if not xml[:start].endswith(ROW_DIVIDER):
                edits.append((start, start, ROW_DIVIDER))
    for start, end, new in reversed(edits):
        xml = xml[:start] + new + xml[end:]
    return xml


def fire_table_sizes(table, size, preserve_hints):
    def resize(inner):
        current = size_of(inner)
        if preserve_hints and current == 16 and 'w:val="595959"' in inner:
            return inner
        return sized(size)(inner)

    table = set_paragraphs_marks(table, resize)
    return RUN.sub(lambda match: edit_properties(match.group(0), 'rPr', resize)
                   if text_of(match.group(0)) else match.group(0), table)


def fire_table(table, number, following):
    rows = ROW.findall(table)
    first = text_of(rows[0]).strip()
    header = header_count(rows)
    form = header == 0 or number == '5.3'
    if number == '5.2' and first.startswith('I. Prevenirea'):
        form, header = True, 0
    if number == '7.1' and first.startswith('1.2.'):
        form, header = True, 1
    if first == 'ResponsabiliNumele și prenumeleSemnătura':
        header = 1
        form = False
    signed = is_signed_list(rows, header) or any(
        re.search(r'(?:Numele, semnătura|Numele în clar.*Semnătura)', text_of(row), re.I)
        for row in rows[:header]
    )
    columns = text_of(rows[header - 1]).strip() if header else ''
    if first.startswith(('Întocmit', 'Nume și prenume:')):
        for index, row in enumerate(rows[header:], header):
            if text_of(row).startswith('Semnătura'):
                rows[index] = edit_row_properties(row, at_least(SIGNING_HEIGHT))
        table = rebuilt(table, ROW.findall(table), rows)
        form = True

    register = bool(header) and number in REGISTER_HEADERS
    size = 16 if register or len(grid_of(table)) > 6 else 20
    table = fire_table_sizes(table, size, preserve_hints=number in ('5.3', '7.1', '7.2'))
    reference = number == '5.1' and first.startswith('Categorii de construcții')
    extinguisher_grid = number == '6.4' and first.startswith(EXTINGUISHER_HEADING)
    trailing = (first.startswith((EXTINGUISHER_HEADING, 'Categorii de construcții',
                                 'Aria utilă ', '{{#fire.siteSheet.organization}}',
                                 'ConcluziiDE COMPLETAT'))
                or number == '6.2' and text_of(rows[-1]).startswith('15. Personalul')
                or (number, columns) in (('6.6', ACKNOWLEDGEMENT), ('6.7', ROSTER), ('7.2', REPORT_STATUS)))
    equipment_tail = number == '7.2' and first == REPORT_EQUIPMENT
    breakable = number == '6.6' and first == 'Nr. crt.ConstatareaLocul de muncă'
    closing_four = extinguisher_grid or (number == '6.7' and columns == ROSTER)
    pauses = number == '3.1'
    introductory_plan = (pauses and header < len(rows) and first.startswith('Nr. crt.Conținutul')
                         and 'IPSU art. 1–6' in text_of(rows[header]))
    opening = number == '1.6' and first.startswith('Nr. crt.TipAgent de stingere')
    date_tail = number in ('5.3', '5.4')
    rubrics = number == '5.3'
    free_tail = rubrics or (signed and number in ('6.1', '6.3'))
    spare_tail = signed and number in ('1.5', '1.6') and '{{#fire.designated}}' in table
    trailing_room = following_keep_height(following, sum(grid_of(table)), date_only=date_tail) \
        if trailing or date_tail else 0
    room = REFERENCE_ROOM if reference else page_room(following)
    table = house_table(table, 'house', 14 if register else size, snap=False, keep_room=room,
                        header=header, fire=True, form=form, signed=signed, pauses=pauses,
                        free_tail=free_tail, trailing_room=trailing_room, date_tail=date_tail, rubrics=rubrics,
                        breakable=breakable, tail_rows=4 if closing_four else 2)
    if introductory_plan:
        rows = ROW.findall(table)
        grid = grid_of(table)
        start = next(index for index, row in enumerate(rows) if text_of(row).startswith('11.'))
        if sum(estimated_height(row, grid) for row in rows[:header] + rows[start:]) <= room:
            kept = [apply_keep(row, True, True) for row in rows[start:-1]]
            table = rebuilt(table, rows, rows[:start] + kept + rows[-1:])
    flags = ['FireHouseTable']
    flags += [name for name, enabled in (('form', form), ('signed', signed), ('tail', trailing),
                                        ('pauses', pauses), ('opening', opening), ('date-tail', date_tail),
                                        ('free-tail', free_tail), ('rubrics', rubrics), ('reference', reference),
                                        ('spare-tail', spare_tail), ('equipment-tail', equipment_tail),
                                        ('breakable', breakable), ('closing-four', closing_four),
                                        ('introductory-plan', introductory_plan),
                                        ('training-months', number == '3.2' and len(grid_of(table)) == 16))
              if enabled]
    return edit_properties(table, 'tblPr', lambda inner: put(
        inner, 'tblCaption', f'<w:tblCaption w:val="{" ".join(flags)}"/>', TBL_PR_ORDER))


def fire_table_leads(xml, number):
    changes = {}
    in_equipment = False
    in_annex_closing = False
    previous_paragraph = None
    orientative_notes = False
    for tag, start, end in body_blocks(xml):
        if tag != 'p':
            in_equipment = False
            in_annex_closing = False
            previous_paragraph = None
            orientative_notes = False
            continue
        paragraph = xml[start:end]
        said = text_of(paragraph).strip()
        if number == '1.6':
            in_equipment = in_equipment or said.startswith(EQUIPMENT_OPENING)
            in_annex_closing = in_annex_closing or said.startswith(ANNEX_CLOSING)
            if in_equipment or in_annex_closing:
                changes[start] = (end, keep_next(paragraph, True))
            if in_annex_closing:
                changes[start] = (end, set_paragraph(changes[start][1], lambda inner: put(
                    inner, 'keepLines', '<w:keepLines/>', P_PR_ORDER)))
        if number == '2.1':
            if said.startswith(('d)ori de câte ori se constată scăderea masei', '(Preluare din OMAI 135/2023 – art. 19) Durata')):
                changes[start] = (end, set_paragraph(paragraph, lambda inner: put(
                    inner, 'keepNext', '<w:keepNext w:val="false"/>', P_PR_ORDER)))
                if said.startswith('d)') and previous_paragraph:
                    prev_start, prev_end = previous_paragraph
                    changes[prev_start] = (prev_end, keep_next(xml[prev_start:prev_end], True))
            previous_paragraph = (start, end) if said.startswith('c)la cel mult 3 ani') else None
        if number == '5.1':
            if said.startswith(REFERENCE_TITLE):
                changes[start] = (end, set_spacing(paragraph, before=120))
            if said.startswith('*) Performanța de stingere'):
                orientative_notes = True
                changes[start] = (end, keep_next(set_spacing(paragraph, after=0), True))
            elif orientative_notes:
                changes[start] = (end, keep_next(set_spacing(paragraph, after=0), True) if said else '')
        if number == '6.7' and said.startswith(('Instructajul se efectuează, după caz', 'Nr. __________ din')):
            changes[start] = (end, keep_next(paragraph, False))
        if number == '7.2' and said.startswith(('Documentația nu cuprinde o decizie privind controlul propriu',
                                               'Controalele se planifică prin decizia privind controlul propriu')):
            changes[start] = (end, keep_next(paragraph, True))
    for start, (end, paragraph) in sorted(changes.items(), reverse=True):
        xml = xml[:start] + paragraph + xml[end:]
    return xml


def fire_tables(xml, file_name):
    number = file_name.split('_', 1)[0]
    xml = separate_fire_tables(xml, number)
    if number in ('5.1', '5.3', '5.4'):
        xml = name_list_tables(xml, number)
    for tag, start, end in reversed(list(body_blocks(xml))):
        if tag != 'tbl':
            continue
        table = xml[start:end]
        if kind_of(table) == 'house':
            xml = xml[:start] + fire_table(table, number, xml[end:]) + xml[end:]
    return in_schema_order(fire_table_leads(around_tables(xml), number))


def fire_tables_part(name, xml, house, file_name):
    if name == 'word/document.xml':
        return fire_tables(xml, file_name)
    if name == 'word/styles.xml' and house:
        return with_house_style(xml)
    return xml
