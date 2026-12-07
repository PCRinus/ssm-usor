"""The fire-safety set's own part of the house typography, over a template's saved XML, after
the passes it shares with the occupational safety set (`typography`). Its headings take the
chapter and subchapter look without reaching an outline, its typed lists hang from their
labels, and a document that closes with a table keeps the 1 pt paragraph Word needs after it.
Its labels stay as the originals print them, since the text cites them. Safe to run again."""

import math
import re
from itertools import takewhile

from table_style import P_PR_ORDER, RUN, bold_width, edit_properties, element, keep_next, put
from typography import (BOLD_ON, CELL_HANG, CHAPTER, HANG, ITEM_GAP, ROOM, STEP, SUBCHAPTER, body_blocks, bold, edit_run, is_loop_tags,
                        Styles, own_properties, replace_text_range, scaled_heading, set_indent, set_spacing, sized, spacing_of, text_of,
                        unescaped)

TITLE = 24  # half-points
WORKPLACE = r'^\{\{name\}\} \(\{\{activityRunOn\}\}\)$'
SUBSTANCE = r'^Substanța \{\{\$index\}\}: '
# None reaches the outline: of the fire-safety set, only 2.1 has contents.
HEADINGS = {
    '1.5_fire_decision_technician.docx': [(r'^OBLIGAȚIILE PRINCIPALE ALE CADRULUI TEHNIC ', 'title')],
    '1.6_fire_decision_instructions.docx': [(r'^[IVX]+\. \S', 'chapter')],
    '5.1_fire_means_list.docx': [(WORKPLACE, 'subchapter')],
    '5.3_fire_substances_list.docx': [(SUBSTANCE, 'subchapter')],
    '5.4_fire_maintenance_schedules.docx': [(WORKPLACE, 'subchapter')],
    '7.1_fire_site_sheet.docx': [(r'^\d\. ', 'chapter'), (r'^\d\.\d\. ', 'subchapter'), (SUBSTANCE, 'subchapter')],
    '7.2_fire_annual_report.docx': [(r'^\d\. ', 'chapter'), (r'^\d\.\{\{\$index\}\}\. ', 'subchapter')],
}
SCALES = {'chapter': CHAPTER, 'subchapter': SUBCHAPTER}
# A title the page would break before its last word: the break goes where the sense does.
BALANCED_TITLES = {
    '7.2_fire_annual_report.docx': ('RAPORTUL DE EVALUARE A CAPACITĂȚII DE APĂRARE', ' ÎMPOTRIVA'),
}
# 1.2's seven kinds of training, lettered A. to G., were underlined like links; they are the
# headings of the outline.
TOPIC_LEAD_INS = {'1.2_fire_decision_training.docx'}
CONFIRMATION_LISTS = (
    'Fișa individuală de instructaj în domeniul situațiilor de urgență va fi utilizată pentru:',
    'Registrul de predare-primire a schimbului va fi utilizat pentru:',
    'Procesele-verbale de instruire vor fi utilizate pentru:',
)
OPEN_FIRE_CITATION = 'securitate la incendiu (Legea 307/2006 – art. 19 alin. (1) lit. r16)).'
NUMBERED_CELLS = {'5.2_fire_workplace_organization.docx'}
FIRE_INSTRUCTIONS = '2.1_fire_own_instructions.docx'
PREFACE_LEGAL_ACTS = 'Actele normative de bază în domeniul situațiilor de urgență, avute în vedere la elaborarea acestui'
PREFACE_BIBLIOGRAPHY = ('Actele normative de bază în domeniul situațiilor de urgență, avute în vedere la elaborarea '
                        'prezentului document, sunt menționate în bibliografia de la finalul instrucțiunilor.')
NUMBER_HANG = 227  # 4 mm, a bold "5." and the room after it
MERGED_LINES = {'7.1_fire_site_sheet.docx'}
TRAINING_THEMES = '3.1_fire_training_themes.docx'
THEME_RUBRICS = (
    ('LOCUL DE MUNCĂ:', 'Locul de muncă:'),
    ('FUNCȚIA:', 'Funcția:'),
    ('CINE EFECTUEAZĂ INSTRUIREA:', 'Cine efectuează instruirea:'),
    ('CONȚINUTUL MATERIALULUI DE INSTRUIRE:', 'Conținutul materialului de instruire:'),
    ('PERIODICITATE: LA ', 'Periodicitate: la '),
)
DASH_LINES = 'DashLines'
TYPED_LABEL = re.compile(r'^([a-z]\)|\d{1,2}\.)(?= \S)')
TYPED_DASH = re.compile(r'^[–-] (?=\S)')
CLOSING = ('<w:p><w:pPr><w:pStyle w:val="Normal"/><w:spacing w:before="0" w:after="0" w:line="20" '
           'w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/><w:lang w:val="ro-RO"/>'
           '</w:rPr></w:pPr></w:p>')


def fire_typography(document, styles, name):
    document = headings(document, HEADINGS.get(name, []))
    if name in BALANCED_TITLES:
        document = balanced_title(document, *BALANCED_TITLES[name])
    if name in TOPIC_LEAD_INS:
        document = keep_confirmation_list_tails(topic_lead_ins(document))
    if name == '1.3_fire_decision_open_fire.docx':
        document = keep_open_fire_citation(document)
    if name in NUMBERED_CELLS:
        document = numbers_in_cells(document)
    if name in MERGED_LINES:
        document, styles = dash_lines_marked(document, styles)
    if name == TRAINING_THEMES:
        document = training_theme_rubrics(document)
    if name == FIRE_INSTRUCTIONS:
        document = breakable_instructions_title(keep_instruction_tails(document))
    return closed(tagged_dashes_in_cells(document)), styles


def fire_instructions_preface(document):
    preface = document.split('docPartGallery w:val="Table of Contents"', 1)[0]
    lead = None
    for kind, start, end in body_blocks(preface):
        if kind != 'p':
            continue
        paragraph = document[start:end]
        said = unescaped(text_of(paragraph))
        if said.startswith(PREFACE_LEGAL_ACTS) and said.endswith('sunt:'):
            lead = (start, paragraph, len(said))
        if lead and said.startswith('Prezentul document este completat cu informații utile'):
            begin, introduction, length = lead
            reference = replace_text_range(introduction, 0, length, PREFACE_BIBLIOGRAPHY)
            reference = edit_properties(reference, 'pPr', lambda inner: put(
                inner, 'keepNext', '<w:keepNext w:val="false"/>', P_PR_ORDER))
            return document[:begin] + set_spacing(reference, 0, 120) + document[start:]
    return document


INSTRUCTION_TAIL_LEADS = (
    '(1) Utilajele folosite pentru descărcarea sau încărcarea mărfurilor',
    '(2) Instalațiile electrice se verifică și se întrețin numai',
    '(1) Raportul de analiză conține următoarele:',
)
INSTRUCTION_TAIL_ARTICLE = 'Este interzisă amplasarea pe căile de evacuare a ușilor false'


def keep_instruction_tails(document):
    edits = []
    for kind, start, end in body_blocks(document):
        if kind != 'p':
            continue
        paragraph = document[start:end]
        said = unescaped(text_of(paragraph))
        if said.startswith(INSTRUCTION_TAIL_LEADS):
            edits.append((start, end, edit_properties(
                paragraph, 'pPr', lambda inner: put(inner, 'keepNext', '<w:keepNext/>', P_PR_ORDER))))
        elif said.startswith(INSTRUCTION_TAIL_ARTICLE):
            edits.append((start, end, edit_properties(
                paragraph, 'pPr', lambda inner: put(inner, 'keepLines', '<w:keepLines/>', P_PR_ORDER))))
    for start, end, paragraph in reversed(edits):
        document = document[:start] + paragraph + document[end:]
    return document


def breakable_instructions_title(document):
    word = 'echipamentelor'
    for kind, start, end in body_blocks(document):
        if kind != 'p':
            continue
        paragraph = document[start:end]
        said = unescaped(text_of(paragraph))
        if not said.startswith('Capitolul XXIV.') or word not in said or '<w:softHyphen/>' in paragraph:
            continue
        at = said.index(word)
        title = replace_text_range(paragraph, at, at + len(word), 'echipa\u00admentelor')
        title = title.replace('\u00ad', '</w:t><w:softHyphen/><w:t xml:space="preserve">', 1)
        return document[:start] + title + document[end:]
    return document


def training_theme_rubrics(document):
    technician = '{{provider.legalName}} – {{fireSafetyTechnician.name}} (cadru tehnic PSI)'
    edits = []
    for kind, start, end in body_blocks(document):
        if kind != 'p':
            continue
        paragraph = document[start:end]
        said = unescaped(text_of(paragraph))
        value = said
        for original, styled in THEME_RUBRICS:
            if said.startswith(original):
                value = styled + said[len(original):]
                break
        for trainers, connector in (
            ('workplaceTrainers', '; pentru conducătorii locurilor de muncă și reprezentantul legal, '),
            ('periodicTrainers', ' sau, după caz, '),
        ):
            if f'{{{{#{trainers}}}}}' not in said:
                continue
            managers = f'{trainers}.workplaceManagers'
            has_technician = f'{trainers}.technician'
            value = (
                'Cine efectuează instruirea: '
                f'{{{{#{managers}}}}}{{{{{managers}}}}}{{{{/{managers}}}}}'
                f'{{{{#{has_technician}}}}}{{{{#{managers}}}}}{connector}{{{{/{managers}}}}}'
                f'{technician}{{{{/{has_technician}}}}}'
            )
        if value != said:
            edits.append((start, end, replace_text_range(paragraph, 0, len(said), value)))
    for start, end, paragraph in reversed(edits):
        document = document[:start] + paragraph + document[end:]
    return document


def numbers_in_cells(document):
    """A number typed at the head of a table cell's line hangs from it, a tab after it."""
    def paragraph(match):
        xml = match.group(0)
        said = unescaped(text_of(xml))
        number = re.match(r'\d{1,2}\.(?= \S)', said)
        if not number:
            return xml
        return replace_text_range(set_indent(xml, NUMBER_HANG, NUMBER_HANG, tab=False), number.end(), number.end() + 1, '\t')

    def cell(match):
        return re.sub(r'<w:p\b[^>]*>(?:(?!</w:p>).)*</w:p>', paragraph, match.group(0), flags=re.S)
    return re.sub(r'<w:tc\b[^>]*>.*?</w:tc>', cell, document, flags=re.S)


def dash_lines_marked(document, styles):
    """The values the merge joins with line breaks, in a style the merge hangs their dash lines
    by (`src/dash-lines.ts`)."""
    document = re.sub(r'<w:p\b[^>]*>(?:(?!</w:p>).)*\{\{value\}\}(?:(?!</w:p>).)*</w:p>', lambda match: match.group(0).replace(
        '<w:pStyle w:val="TableContents"/>', f'<w:pStyle w:val="{DASH_LINES}"/>', 1), document, flags=re.S)
    if f'w:styleId="{DASH_LINES}"' not in styles:
        styles = styles.replace('</w:styles>', f'<w:style w:type="paragraph" w:customStyle="1" w:styleId="{DASH_LINES}">'
                                '<w:name w:val="Dash lines"/><w:basedOn w:val="TableContents"/></w:style></w:styles>')
    return document, styles


def is_centred(paragraph):
    return '<w:jc w:val="center"/>' in own_properties(paragraph)


def all_bold(paragraph):
    runs = [run.group(0) for run in RUN.finditer(paragraph) if text_of(run.group(0)).strip()]
    return bool(runs) and all(BOLD_ON.search(element(run, 'rPr') or '') for run in runs)


def headings(document, patterns):
    """Each heading of `patterns` at its scale, a subchapter right under its chapter only the
    chapter's room below it. The paragraph before a heading keeps no more than a paragraph's
    room under it: LibreOffice adds it to the heading's own."""
    if not patterns:
        return document
    edits, previous, last = {}, None, None
    for kind, start, end in body_blocks(document):
        xml = document[start:end]
        if kind == 'p' and is_loop_tags(xml):
            continue
        said = unescaped(text_of(xml)).strip() if kind == 'p' else ''
        level = next((level for pattern, level in patterns if re.search(pattern, said)), None) \
            if kind == 'p' and all_bold(xml) else None
        if level == 'title':
            edits[(start, end)] = title_sized(xml)
        elif level:
            scale = SCALES[level]
            before = 0 if level == 'subchapter' and previous == 'chapter' else scale['before']
            heading = scaled_heading(xml, scale, before)
            edits[(start, end)] = edit_properties(heading, 'pPr', lambda inner: put(
                inner, 'keepNext', '<w:keepNext/>', P_PR_ORDER))
            if last and last not in edits and previous is None and spacing_of(document[slice(*last)], Styles(''))[1] > ROOM:
                edits[last] = set_spacing(document[slice(*last)], after=ROOM)
        previous = level
        last = (start, end) if kind == 'p' else None
    for (start, end), changed in sorted(edits.items(), reverse=True):
        document = document[:start] + changed + document[end:]
    return document


def title_sized(paragraph):
    paragraph = edit_properties(paragraph, 'pPr', lambda inner: put(
        inner, 'rPr', f'<w:rPr>{sized(TITLE)(rpr_of(inner))}</w:rPr>', P_PR_ORDER))
    return RUN.sub(lambda run: edit_run(run.group(0), sized(TITLE)), paragraph)


def rpr_of(inner):
    mark = element(inner, 'rPr')
    return mark[len('<w:rPr>'):-len('</w:rPr>')] if mark and mark != '<w:rPr/>' else ''


def text_width(document):
    size = re.search(r'<w:pgSz\b[^>]*w:w="(\d+)"', document)
    margins = re.search(r'<w:pgMar\b[^>]*/>', document)
    left = re.search(r'w:left="(\d+)"', margins.group(0))
    right = re.search(r'w:right="(\d+)"', margins.group(0))
    return int(size.group(1)) - int(left.group(1)) - int(right.group(1))


def balanced_title(document, first_line, next_word):
    """The title indented on both sides as far as its first line holds `first_line` and not
    `next_word` too."""
    width = text_width(document)
    short, long = bold_width(first_line, TITLE), bold_width(first_line + next_word, TITLE)
    indent = math.ceil((width - (short + long) / 2) / 2)
    for kind, start, end in body_blocks(document):
        xml = document[start:end]
        if kind == 'p' and unescaped(text_of(xml)).startswith(first_line):
            changed = edit_properties(xml, 'pPr', lambda inner: put(
                inner, 'ind', f'<w:ind w:left="{indent}" w:right="{indent}" w:hanging="0"/>', P_PR_ORDER))
            return document[:start] + changed + document[end:]
    raise RuntimeError(f'balanced title: {first_line!r} not found')


def topic_lead_ins(document):
    def paragraph(match):
        xml = match.group(0)
        underlined = re.search(r'<w:u w:val="(?!none)', xml)
        if '<w:numPr>' not in own_properties(xml) or not unescaped(text_of(xml)).strip().endswith(':') \
                or not (underlined or all_bold(xml)):
            return xml
        xml = re.sub(r'<w:u w:val="\w+"/>', '', xml)
        xml = RUN.sub(lambda run: edit_run(run.group(0), bold(True)), xml)
        xml = set_spacing(xml, before=ROOM)
        return edit_properties(xml, 'pPr', lambda inner: put(inner, 'keepNext', '<w:keepNext/>', P_PR_ORDER))
    return re.sub(r'<w:p\b[^>]*>(?:(?!</w:p>).)*</w:p>', paragraph, document, flags=re.S)


def keep_confirmation_list_tails(document):
    edits = []
    paragraphs = [(start, end, document[start:end]) for kind, start, end in body_blocks(document) if kind == 'p']

    def numbering(block):
        return element(own_properties(block[2]), 'numPr')

    for index, (_, _, paragraph) in enumerate(paragraphs[:-1]):
        if unescaped(text_of(paragraph)).strip() not in CONFIRMATION_LISTS:
            continue
        following = paragraphs[index + 1:]
        number = numbering(following[0])
        if not number:
            continue
        items = list(takewhile(lambda block: numbering(block) == number, following))
        if len(items) < 2:
            continue
        for index, (start, end, item) in enumerate(items[-2:]):
            item = edit_properties(item, 'pPr', lambda inner: put(inner, 'keepLines', '<w:keepLines/>', P_PR_ORDER))
            edits.append((start, end, keep_next(item, True) if index == 0 else item))
    for start, end, item in reversed(edits):
        document = document[:start] + item + document[end:]
    return document


def keep_open_fire_citation(document):
    for kind, start, end in body_blocks(document):
        if kind != 'p':
            continue
        paragraph = document[start:end]
        text = unescaped(text_of(paragraph))
        if not text.replace('\u00a0', ' ').endswith(OPEN_FIRE_CITATION):
            continue
        citation = len(text) - len(OPEN_FIRE_CITATION)
        for at in reversed(range(citation, len(text))):
            if text[at] == ' ':
                paragraph = replace_text_range(paragraph, at, at + 1, '\u00a0')
        return document[:start] + paragraph + document[end:]
    return document


def typed_lists(document):
    """A dash, a number or a letter typed with a space at the head of a body paragraph that is
    not a heading hangs from it like a list's label, a tab after it: a dash one tier in, a
    number or a letter on the margin. Its room is under it, so a loop that repeats it sets its
    copies 2 pt apart."""
    edits = []
    for kind, start, end in body_blocks(document):
        xml = document[start:end]
        if kind != 'p' or is_centred(xml) or '<w:numPr>' in own_properties(xml) or all_bold(xml):
            continue
        said = unescaped(text_of(xml))
        lead = len(said) - len(said.lstrip())
        dash = TYPED_DASH.match(said[lead:])
        label = TYPED_LABEL.match(said[lead:])
        if not dash and not label:
            continue
        mark = len((dash or label).group(0).rstrip())
        changed = replace_text_range(xml, lead + mark, lead + mark + 1, '\t')
        changed = set_indent(changed, STEP + HANG if dash else HANG, HANG)
        edits.append((start, end, set_spacing(changed, before=0, after=ITEM_GAP)))
    for start, end, changed in reversed(edits):
        document = document[:start] + changed + document[end:]
    return document


def tagged_dashes_in_cells(document):
    """A dash typed before a merge tag in a table cell ("– {{text}}") hangs from it, as a dash
    before a word does (`dash_lines_in_cells`)."""
    def paragraph(match):
        xml = match.group(0)
        said = unescaped(text_of(xml))
        dash = re.match(r'\s*– (?=\{\{[^#/^])', said)
        if not dash:
            return xml
        return replace_text_range(set_indent(xml, CELL_HANG, CELL_HANG, tab=False), 0, dash.end(), '–\t')

    def cell(match):
        return re.sub(r'<w:p\b[^>]*>(?:(?!</w:p>).)*</w:p>', paragraph, match.group(0), flags=re.S)
    return re.sub(r'<w:tc\b[^>]*>.*?</w:tc>', cell, document, flags=re.S)


def closed(document):
    """The 1 pt paragraph Word needs after a closing table, so it cannot add an empty page."""
    section = document.rindex('<w:sectPr')
    if not document[:section].rstrip().endswith('</w:tbl>'):
        return document
    return document[:section] + CLOSING + document[section:]
