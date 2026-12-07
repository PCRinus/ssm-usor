import re

from table_style import (HOUSE_TABLE, P_PR_ORDER, ROW, RUN, TBL_PR_ORDER, around_tables,
                         at_least, body_blocks, edit_properties, edit_row_properties, following_keep_height, grid_of,
                         header_count, house_table, in_schema_order, is_signed_list, keep_next, kind_of,
                         page_room, put, rebuilt, set_paragraph, set_paragraphs_marks, size_of, sized,
                         text_of, with_house_style)

TRAINING_SHEET = 'fisa_instructaj_su.docx'
ROW_DIVIDER = ('<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="20" '
               'w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>')
SIGNING_HEIGHT = 851
REGISTER_HEADERS = ('6.1', '6.3', '6.4')
EQUIPMENT_OPENING = 'VI. Mijloacele de apărare împotriva incendiilor'
FOLLOW_UP_FIELDS = {
    '6.7': ('Alte reguli și pericole prezentate',),
    '7.2': ('Calitatea și funcționarea', 'Controalele efectuate'),
}


def split_table(table, at):
    table = edit_properties(table, 'tblPr', marked_house)
    rows = ROW.findall(table)
    return (rebuilt(table, rows, rows[:at] + [''] * (len(rows) - at)) + ROW_DIVIDER
            + rebuilt(table, rows, [''] * at + rows[at:]))


def marked_house(inner):
    return put(inner, 'tblStyle', f'<w:tblStyle w:val="{HOUSE_TABLE}"/>', TBL_PR_ORDER)


def separate_fire_tables(xml, number):
    edits = []
    blocks = list(body_blocks(xml))
    for index, (tag, start, end) in enumerate(blocks):
        if tag != 'tbl':
            continue
        table = xml[start:end]
        if number == '5.1' and text_of(table).startswith('Aria utilă ') and 'Mijloc de primă intervenție' in text_of(table):
            edits.append((start, end, split_table(table, 2)))
        if number == '6.2' and len(ROW.findall(table)) > 1:
            rows = ROW.findall(table)
            header = next((i for i, row in enumerate(rows)
                           if text_of(row) == 'ResponsabiliNumele și prenumeleSemnătura'), None)
            if header:
                edits.append((start, end, split_table(table, header)))
        if number == '7.1' and text_of(table).startswith('Date constructive'):
            _, before, after = blocks[index - 1]
            title = xml[before:after]
            if re.match(r'1\.2\..*?Clădirea', text_of(title)):
                table = edit_properties(table, 'tblPr', marked_house)
                row = ('<w:tr><w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr>'
                       + title + '</w:tc></w:tr>')
                at = table.index('</w:tblGrid>') + len('</w:tblGrid>')
                edits.append((before, end, table[:at] + row + table[at:] + ROW_DIVIDER))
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
    form = header == 0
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
    if first.startswith(('Întocmit', 'Nume și prenume:')):
        for index, row in enumerate(rows[header:], header):
            if text_of(row).startswith('Semnătura'):
                rows[index] = edit_row_properties(row, at_least(SIGNING_HEIGHT))
        table = rebuilt(table, ROW.findall(table), rows)
        form = True

    register = bool(header) and number in REGISTER_HEADERS
    size = 16 if register or len(grid_of(table)) > 6 else 20
    table = fire_table_sizes(table, size, preserve_hints=number in ('5.3', '7.1', '7.2'))
    trailing = (first.startswith(('1. Producătorul stingătorului', 'Categorii de construcții',
                                 'Aria utilă ', '{{#fire.siteSheet.organization}}',
                                 'ConcluziiDE COMPLETAT'))
                or number == '6.2' and text_of(rows[-1]).startswith('15. Personalul')
                or (number, first) in (('6.6', 'Nr. crt.Numele și prenumeleFuncțiaDataSemnătura'),
                                       ('6.7', 'Nr. crt.Numele și prenumeleFirmaFuncția sau activitateaSemnătura')))
    pauses = number == '3.1'
    opening = number == '1.6' and first.startswith('Nr. crt.TipAgent de stingere')
    date_tail = number == '5.4'
    free_tail = signed and number in ('6.1', '6.3')
    trailing_room = following_keep_height(following, sum(grid_of(table)), date_only=date_tail) \
        if trailing or date_tail else 0
    table = house_table(table, 'house', 14 if register else size, snap=False, keep_room=page_room(following),
                        header=header, fire=True, form=form, signed=signed, pauses=pauses,
                        free_tail=free_tail, trailing_room=trailing_room)
    flags = ['FireHouseTable']
    flags += [name for name, enabled in (('form', form), ('signed', signed), ('tail', trailing),
                                        ('pauses', pauses), ('opening', opening), ('date-tail', date_tail),
                                        ('free-tail', free_tail))
              if enabled]
    return edit_properties(table, 'tblPr', lambda inner: put(
        inner, 'tblCaption', f'<w:tblCaption w:val="{" ".join(flags)}"/>', TBL_PR_ORDER))


def fire_table_leads(xml, number):
    changes = {}
    in_equipment = False
    previous_paragraph = None
    orientative_notes = False
    for tag, start, end in body_blocks(xml):
        if tag != 'p':
            in_equipment = False
            previous_paragraph = None
            orientative_notes = False
            continue
        paragraph = xml[start:end]
        said = text_of(paragraph).strip()
        if number == '1.6':
            in_equipment = in_equipment or said.startswith(EQUIPMENT_OPENING)
            if in_equipment:
                changes[start] = (end, keep_next(paragraph, True))
        if number == '2.1':
            if said.startswith(('d)ori de câte ori se constată scăderea masei', '(Preluare din OMAI 135/2023 – art. 19) Durata')):
                changes[start] = (end, set_paragraph(paragraph, lambda inner: put(
                    inner, 'keepNext', '<w:keepNext w:val="false"/>', P_PR_ORDER)))
                if said.startswith('d)') and previous_paragraph:
                    prev_start, prev_end = previous_paragraph
                    changes[prev_start] = (prev_end, keep_next(xml[prev_start:prev_end], True))
            previous_paragraph = (start, end) if said.startswith('c)la cel mult 3 ani') else None
        if number == '5.1' and (orientative_notes or said.startswith('*) Performanța de stingere')):
            orientative_notes = True
            changes[start] = (end, keep_next(paragraph, True))
        if number == '6.7' and said.startswith(('Instructajul se efectuează, după caz', 'Nr. __________ din')):
            changes[start] = (end, keep_next(paragraph, False))
    for start, (end, paragraph) in sorted(changes.items(), reverse=True):
        xml = xml[:start] + paragraph + xml[end:]
    return xml


def fire_tables(xml, file_name):
    number = file_name.split('_', 1)[0]
    xml = separate_fire_tables(xml, number)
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
