"""One signing space for every signature in the two sets, without an office.

Each signer gets the line saying who signs, then 25 mm of free space for a signature, and a
stamp for whoever still uses one, labelled small and grey at its foot, then the name in bold.
The label asks for the signature alone: no law obliges an employer to stamp (O.G. 17/2015, art.
V). The decisions' block is a run of paragraphs (the client, the role, the name); a hand-over
block is a table of two columns without lines, one for each side, which this lays out in rows:
what the side confirms, the role, the space and the name, the date. Each row starts at the same
height on both sides, so the two spaces line up when one side's role wraps. Safe to run again.
"""

import re

from table_style import (LOOP_TAGS_ONLY, P_PR_ORDER, PARAGRAPH, R_PR_ORDER, RUN, TC_PR_ORDER,
                         at_least, body_blocks, bold, edit_cell, edit_row_properties, edit_runs,
                         element, is_signature_date, keep_next, put, rebuilt, text_of, with_cells)

SIGNING_ROOM = 1417  # twips, 25 mm
LABEL = 'semnătura'
LABEL_SIZE = 16  # half-points
LABEL_COLOUR = '8A8A8A'
# The label's line, 8 pt Arial at single spacing: the space above it and the line make 25 mm.
LABEL_LINE = 184
NAME_ABOVE = 40
ROLE_ABOVE = 240
DATE_ABOVE = 240
BLOCK_BELOW = 240
DATE_LINE = 'Data: ____________________'

NAME = re.compile(r'\{\{[\w.]+\.(?:representativeName|name)\}\}')
DECISION_BLOCK = ('{{client.legalName}}', '{{client.representativeRole}}', '{{client.representativeName}}')
TABLE = re.compile(r'<w:tbl>.*?</w:tbl>', re.S)
ROW = re.compile(r'<w:tr\b[^>]*>.*?</w:tr>', re.S)
CELL = re.compile(r'<w:tc\b[^>]*>.*?</w:tc>', re.S)
WRITE_IN = 'Numele, funcția și semnătura'
TEST_SIGNATURE_ROW = 'Semnătura persoanei testate:Semnătura examinatorului:'
TEST_SIGNING_ROOM = 851


def paragraph_properties(paragraph):
    return element(paragraph, 'pPr') or '<w:pPr></w:pPr>'


def with_properties(paragraph, change):
    properties = paragraph_properties(paragraph)
    inner = properties[len('<w:pPr>'):-len('</w:pPr>')] if properties != '<w:pPr/>' else ''
    changed = f'<w:pPr>{change(inner)}</w:pPr>'
    if element(paragraph, 'pPr'):
        return paragraph.replace(properties, changed, 1)
    return re.sub(r'^<w:p\b[^>]*>', lambda match: match.group(0) + changed, paragraph, count=1)


def spaced(paragraph, before=None, after=None, keep=True):
    """`paragraph` with the room above and under it set where given, kept with the next or not."""
    def change(inner):
        spacing = element(inner, 'spacing') or '<w:spacing/>'
        for name, value in (('before', before), ('after', after)):
            if value is not None:
                spacing = re.sub(rf' w:{name}(?:Autospacing)?="[^"]*"', '', spacing)
                spacing = spacing.replace('<w:spacing', f'<w:spacing w:{name}="{value}"', 1)
        inner = put(inner, 'spacing', spacing, P_PR_ORDER)
        return put(inner, 'keepNext', f'<w:keepNext w:val="{"true" if keep else "false"}"/>', P_PR_ORDER)
    return with_properties(paragraph, change)


def label_run_properties(properties):
    inner = (properties or '<w:rPr></w:rPr>')[len('<w:rPr>'):-len('</w:rPr>')]
    for tag in ('b', 'bCs', 'i', 'iCs'):
        inner = put(inner, tag, f'<w:{tag} w:val="false"/>', R_PR_ORDER)
    inner = put(inner, 'color', f'<w:color w:val="{LABEL_COLOUR}"/>', R_PR_ORDER)
    inner = put(inner, 'sz', f'<w:sz w:val="{LABEL_SIZE}"/>', R_PR_ORDER)
    inner = put(inner, 'szCs', f'<w:szCs w:val="{LABEL_SIZE}"/>', R_PR_ORDER)
    return f'<w:rPr>{inner}</w:rPr>'


def with_text(paragraph, text, run_properties=None):
    """`paragraph` holding one run of `text`, with the first run's properties or the ones given."""
    first = RUN.search(paragraph)
    properties = run_properties(element(first.group(0), 'rPr') if first else None) if run_properties else (
        element(first.group(0), 'rPr') if first else '') or ''
    head = paragraph[:paragraph.index('</w:pPr>') + len('</w:pPr>')] if '</w:pPr>' in paragraph else \
        re.match(r'<w:p\b[^>]*>', paragraph).group(0)
    escaped = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
    return f'{head}<w:r>{properties}<w:t xml:space="preserve">{escaped}</w:t></w:r></w:p>'


def label(like, padding=0, caption=LABEL):
    """The label at the foot of the signing space, in the place and alignment of `like`;
    `padding` is the cells' own room above and below, which counts towards the space."""
    paragraph = with_text(like, caption, label_run_properties)
    paragraph = with_properties(paragraph, lambda inner: put(
        inner, 'rPr', label_run_properties(element(inner, 'rPr')), P_PR_ORDER))
    return spaced(paragraph, SIGNING_ROOM - LABEL_LINE - padding, 0)


def plain(paragraph):
    """`paragraph` without bold, for a line made from the name's paragraph."""
    return re.sub(r'<w:b(?:Cs)?(?: w:val="[^"]*")?/>', '', paragraph)


def paragraphs_with_positions(xml):
    return [(match.start(), match.end(), match.group(0)) for match in PARAGRAPH.finditer(xml)]


def decision_blocks(xml, *, fire=False):
    found = [(start, end, xml[start:end]) for _, start, end in body_blocks(xml)] if fire else paragraphs_with_positions(xml)
    texts = [text_of(paragraph).strip() for _, _, paragraph in found]
    edits = []
    for index, text in enumerate(texts):
        if text != DECISION_BLOCK[1] or index == 0 or texts[index - 1] != DECISION_BLOCK[0]:
            continue
        following = index + 1
        if following < len(texts) and texts[following] == LABEL:
            following += 1
        if following >= len(texts) or texts[following] != DECISION_BLOCK[2]:
            continue
        start, _, role = found[index]
        _, end, name = found[following]
        if fire:
            name = edit_runs(name, bold(True))
        client = found[index - 1]
        block = spaced(role, after=0) + label(role) + spaced(name, NAME_ABOVE, keep=False)
        # The last article goes with the signature: a decision is not signed on a page of its own.
        # A loop's tags leave nothing behind once merged, so the line they repeat is the one kept.
        before = index - 2
        while before >= 0 and (LOOP_TAGS_ONLY.fullmatch(texts[before]) or (fire and not texts[before])):
            before -= 1
        if before >= 0:
            article = found[before]
            kept = keep_with_signers(article[2]) if fire else spaced(article[2])
            edits.append((article[0], article[1], kept))
        edits.append((client[0], client[1], spaced(client[2])))
        edits.append((start, end, block))
    for start, end, replacement in reversed(edits):
        xml = xml[:start] + replacement + xml[end:]
    return xml


def column_paragraphs(table, column):
    paragraphs = []
    for row in ROW.findall(table):
        cells = CELL.findall(row)
        if column < len(cells):
            paragraphs += PARAGRAPH.findall(cells[column])
    return paragraphs


def has_lines(table):
    return bool(re.search(r'<w:(?:top|left|bottom|right|insideH|insideV)\b[^>]*w:val="(?!nil|none)', table))


def sides(table):
    """For each column: what the side confirms, its role, its name and its date line, or None
    when `table` is not a hand-over block."""
    if has_lines(table) or 'HouseTable' in table or len(re.findall(r'<w:gridCol\b', table)) != 2:
        return None
    found = []
    for column in range(2):
        paragraphs = [(text_of(paragraph).strip(), paragraph) for paragraph in column_paragraphs(table, column)]
        paragraphs = [(text, paragraph) for text, paragraph in paragraphs if text and text != LABEL]
        names = [at for at, (text, _) in enumerate(paragraphs) if NAME.fullmatch(text)]
        if len(names) != 1 or not paragraphs[0][0].startswith('Am '):
            return None
        at = names[0]
        others = [(index, paragraph) for index, (text, paragraph) in enumerate(paragraphs)
                  if index != at and not text.startswith('Data:')]
        after = [paragraph for index, paragraph in others if index > at]
        before = [paragraph for index, paragraph in others if index < at]
        if len(after) > 1 or (not after and len(before) < 2):
            return None
        role = after[0] if after else before.pop()
        dates = [paragraph for text, paragraph in paragraphs if text.startswith('Data:')]
        found.append({'lines': before, 'role': role, 'name': paragraphs[at][1],
                      'date': dates[0] if dates else None})
    return found


def cell_properties(table, column):
    cells = CELL.findall(ROW.search(table).group(0))
    properties = element(cells[column], 'tcPr') or '<w:tcPr></w:tcPr>'
    return properties


def aligned_cell(properties, value):
    inner = properties[len('<w:tcPr>'):-len('</w:tcPr>')]
    inner = put(inner, 'vAlign', f'<w:vAlign w:val="{value}"/>', TC_PR_ORDER)
    return f'<w:tcPr>{inner}</w:tcPr>'


def handover_table(table):
    found = sides(table)
    if found is None:
        return table
    head = table[:table.index('</w:tblGrid>') + len('</w:tblGrid>')]
    margins = element(head, 'tblCellMar') or ''
    padding = sum(int(width) for width in re.findall(r'<w:(?:top|bottom) w:w="(\d+)"', margins))
    columns = [cell_properties(table, column) for column in range(2)]

    def row(contents, align='top'):
        cells = ''.join(f'<w:tc>{aligned_cell(columns[column], align)}{contents[column]}</w:tc>' for column in range(2))
        return f'<w:tr><w:trPr><w:cantSplit/></w:trPr>{cells}</w:tr>'

    lines, roles, signing, dates = [], [], [], []
    for side in found:
        lines.append(''.join(spaced(line, 0, 0) for line in side['lines']))
        roles.append(spaced(side['role'], ROLE_ABOVE, 0))
        signing.append(label(side['role'], padding) + spaced(side['name'], NAME_ABOVE, 0))
        date = side['date'] or with_text(plain(side['role']), DATE_LINE)
        dates.append(spaced(date, DATE_ABOVE, BLOCK_BELOW, keep=False))
    return (head + row(lines) + row(roles, 'bottom') + row(signing) + row(dates)
            + '</w:tbl>')


def top_level_tables(xml):
    spans, depth, start = [], 0, 0
    for match in re.finditer(r'<(/?)w:tbl>', xml):
        if not match.group(1):
            if depth == 0:
                start = match.start()
            depth += 1
        else:
            depth -= 1
            if depth == 0:
                spans.append((start, match.end()))
    return spans


def signers(table):
    """For each column of a block of two signers, each a heading, a name and a role (15's
    "Angajator" and "Întocmit"), those three paragraphs; None for any other table."""
    if has_lines(table) or 'HouseTable' in table or len(re.findall(r'<w:gridCol\b', table)) != 2:
        return None
    found = []
    for column in range(2):
        paragraphs = [(text_of(paragraph).strip(), paragraph) for paragraph in column_paragraphs(table, column)]
        paragraphs = [(text, paragraph) for text, paragraph in paragraphs if text and text != LABEL]
        # A hand-over block of one line a side ("Am primit și aprobat", 13's) has three too.
        if (len(paragraphs) != 3 or '{{' in paragraphs[0][0] or not paragraphs[0][0][:1].isupper()
                or paragraphs[0][0].startswith('Am ')):
            return None
        names = [paragraph for text, paragraph in paragraphs[1:] if NAME.fullmatch(text)]
        roles = [paragraph for text, paragraph in paragraphs[1:] if not NAME.fullmatch(text) and text.startswith('{{')]
        if len(names) != 1 or len(roles) != 1:
            return None
        found.append({'heading': paragraphs[0][1], 'role': roles[0], 'name': names[0]})
    return found


def signers_table(table, found):
    head = table[:table.index('</w:tblGrid>') + len('</w:tblGrid>')]
    columns = [cell_properties(table, column) for column in range(2)]

    def row(contents, align='top'):
        cells = ''.join(f'<w:tc>{aligned_cell(columns[column], align)}{contents[column]}</w:tc>' for column in range(2))
        return f'<w:tr><w:trPr><w:cantSplit/></w:trPr>{cells}</w:tr>'

    # The name keeps with what follows: the line for the employees' representative signs too.
    return (head + row([spaced(side['heading'], ROLE_ABOVE, 0) for side in found])
            + row([spaced(side['role'], 0, 0) for side in found], 'bottom')
            + row([label(side['role']) + spaced(side['name'], NAME_ABOVE, 0) for side in found]) + '</w:tbl>')


def handover_tables(xml):
    for start, end in reversed(top_level_tables(xml)):
        table = xml[start:end]
        found = signers(table)
        if found is None:
            xml = xml[:start] + handover_table(table) + xml[end:]
            continue
        before = list(PARAGRAPH.finditer(xml[:start]))
        # The last article goes with the signatures, never a signature alone on a page; the
        # articles before it are left free.
        article = before[-1] if before and xml[before[-1].end():start].strip() == '' else None
        block = signers_table(table, found)
        replaced = xml[:start] + block + xml[end:]
        following = PARAGRAPH.match(replaced, start + len(block))
        if following:
            line = spaced(following.group(0), ROLE_ABOVE, keep=False)
            replaced = replaced[:following.start()] + line + replaced[following.end():]
        if article:
            replaced = replaced[:article.start()] + spaced(article.group(0)) + replaced[article.end():]
        xml = replaced
    return xml


def signing_space(xml):
    return handover_tables(decision_blocks(xml))


def signing_padding(table):
    margins = element(table, 'tblCellMar') or ''
    return sum(int(width) for width in re.findall(r'<w:(?:top|bottom) w:w="(\d+)"', margins))


def fire_side(table, column):
    paragraphs = [(text_of(p).strip(), p) for p in column_paragraphs(table, column)]
    if all(not text and not re.search(r'<w:(?:drawing|object|pict)\b|<m:oMath', p) for text, p in paragraphs):
        return [], None, None, None, None
    paragraphs = [(text, p) for text, p in paragraphs if text and text != LABEL]
    if len(paragraphs) == 2 and paragraphs[1][0] == WRITE_IN:
        return [paragraphs[0][1]], None, None, None, paragraphs[1][1]

    date = paragraphs.pop()[1] if paragraphs and is_signature_date(paragraphs[-1][1]) else None
    names = [index for index, (text, _) in enumerate(paragraphs) if NAME.fullmatch(text)]
    if len(names) != 1 or len(paragraphs) < 3 or '{{' in paragraphs[0][0]:
        return None
    name = paragraphs.pop(names[0])[1]
    role_text, role = paragraphs.pop()
    if not role_text.startswith(('Cadru tehnic PSI al {{provider.legalName}}', '{{client.representativeRole}}')):
        return None
    return [p for _, p in paragraphs], role, name, date, None


def fire_signer_table(table):
    if has_lines(table) or 'HouseTable' in table or len(re.findall(r'<w:gridCol\b', table)) != 2:
        return None
    if not all(len(CELL.findall(row)) == 2 for row in ROW.findall(table)):
        return None
    sides = [fire_side(table, column) for column in range(2)]
    if any(side is None for side in sides) or not any(side[0] for side in sides):
        return None
    columns = [cell_properties(table, column) for column in range(2)]
    padding = signing_padding(table)
    has_roles = any(role for _, role, _, _, _ in sides)
    has_dates = any(date for _, _, _, date, _ in sides)
    lines, roles, signing, dates = [], [], [], []
    for headings, role, name, date, write_in in sides:
        lines.append(''.join(spaced(line, 0, 0) for line in headings) or '<w:p/>')
        if has_roles:
            roles.append(spaced(role, ROLE_ABOVE if has_dates else 0, 0) if role else
                         '<w:p><w:pPr><w:keepNext/></w:pPr></w:p>' if write_in else '<w:p/>')
        caption = label(role, padding) if role else label(write_in, padding, WRITE_IN) if write_in else None
        name_line = spaced(edit_runs(name, bold(True)), NAME_ABOVE, 0, keep=has_dates) if name else ''
        signing.append(spaced(caption, keep=bool(name)) + name_line if caption else '<w:p/>')
        if has_dates:
            dates.append(spaced(date, DATE_ABOVE, BLOCK_BELOW, keep=False) if date else '<w:p/>')

    def row(contents, align='top'):
        cells = ''.join(f'<w:tc>{aligned_cell(properties, align)}{content}</w:tc>'
                        for properties, content in zip(columns, contents))
        return f'<w:tr><w:trPr><w:cantSplit/></w:trPr>{cells}</w:tr>'

    head = table[:table.index('</w:tblGrid>') + len('</w:tblGrid>')]
    return (head + row(lines) + (row(roles, 'bottom') if has_roles else '') + row(signing)
            + (row(dates) if has_dates else '') + '</w:tbl>')


def annex_matrix(table):
    rows = ROW.findall(table)
    if len(rows) != 5 or text_of(rows[0]) != 'ÎntocmitVerificatAprobat':
        return None
    if text_of(rows[2]) == LABEL * 3:
        # The house table sizes every cell again on each sweep, the caption with them.
        captions = PARAGRAPH.sub(lambda match: with_properties(
            with_text(match.group(), LABEL, label_run_properties),
            lambda inner: put(inner, 'rPr', label_run_properties(element(inner, 'rPr')), P_PR_ORDER)), rows[2])
        return rebuilt(table, rows, rows[:2] + [captions] + rows[3:])
    if text_of(rows[-1]) != 'Semnătura:' * 3:
        return None
    headings, names, roles, dates, signing = rows
    padding = signing_padding(table)
    roles = with_cells(roles, lambda _, cell: edit_cell(cell, lambda inner: put(
        inner, 'vAlign', '<w:vAlign w:val="bottom"/>', TC_PR_ORDER)))
    signing = PARAGRAPH.sub(lambda match: label(match.group(), padding), signing)
    signing = edit_row_properties(signing, at_least(SIGNING_ROOM))
    names = PARAGRAPH.sub(lambda match: edit_runs(match.group(), bold(True)), names)
    kept = [PARAGRAPH.sub(lambda match: spaced(match.group()), row)
            for row in (headings, roles, signing, names)]
    return rebuilt(table, rows, kept + [dates])


def fire_test_signing(table):
    def signing_row(match):
        row = match.group()
        if text_of(row) != TEST_SIGNATURE_ROW:
            return row
        top = lambda inner: put(inner, 'vAlign', '<w:vAlign w:val="top"/>', TC_PR_ORDER)
        return with_cells(edit_row_properties(row, at_least(TEST_SIGNING_ROOM)),
                          lambda _, cell: edit_cell(cell, top))

    return ROW.sub(signing_row, table)


def keep_with_signers(block):
    if block.startswith('<w:tbl'):
        rows = list(ROW.finditer(block))
        if rows:
            last = rows[-1]
            row = PARAGRAPH.sub(lambda match: keep_next(match.group(), True), last.group())
            return block[:last.start()] + row + block[last.end():]
        return block
    return spaced(block)


def fire_signing_space(xml):
    xml = decision_blocks(xml, fire=True)
    blocks = list(body_blocks(xml))
    edits = {}
    for index, (kind, start, end) in enumerate(blocks):
        if kind != 'tbl':
            continue
        table = xml[start:end]
        signed = annex_matrix(table) or fire_signer_table(table)
        if signed:
            before = index - 1
            while before >= 0:
                prev_kind, prev_start, prev_end = blocks[before]
                previous = edits.get(prev_start, (prev_end, xml[prev_start:prev_end]))[1]
                said = text_of(previous).strip()
                before -= 1
                if prev_kind == 'p' and (not said or LOOP_TAGS_ONLY.fullmatch(said)):
                    continue
                if prev_kind == 'p' and is_signature_date(previous):
                    edits[prev_start] = (prev_end, spaced(previous, 120, 80))
                else:
                    edits[prev_start] = (prev_end, keep_with_signers(previous))
                    break
        signed = signed or fire_test_signing(table)
        if signed != table:
            edits[start] = (end, signed)
    for start, (end, replacement) in sorted(edits.items(), reverse=True):
        xml = xml[:start] + replacement + xml[end:]
    return xml
