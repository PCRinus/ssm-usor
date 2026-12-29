"""Makes the built-in templates from the provider's original Word files (ADR 005).

Runs inside the Gotenberg image, which ships LibreOffice with its Python bindings, so nothing
is installed on the host:

    pnpm --filter @ssm-usor/document-engine import-templates [name ...]

For every spec in `originals/` (git-ignored: the originals and their specs quote real people)
it opens the original as a document, not as XML, and:

  1. replaces the text that varies with `{{ }}` placeholders, as the spec says;
  2. applies the shared wording pass (`wording.ro.json`): diacritics, typos, neutral phrasing;
  3. typesets it to the house style: real spacing instead of empty paragraphs and leading
     spaces, one font and size, one page setup, Romanian as the language, blocks that stay
     together across pages.

The result in `templates/` is the source of truth from then on. This script is a one-time
import, not part of the product; the engine in `src/` only fills placeholders.
"""

import glob
import json
import os
import collections
import re
import zipfile
import subprocess
import sys
import time
import traceback

import uno
from com.sun.star.beans import PropertyValue
from com.sun.star.lang import Locale
from com.sun.star.style.BreakType import NONE as NO_BREAK
from com.sun.star.style.BreakType import PAGE_AFTER, PAGE_BEFORE
from com.sun.star.style.PageStyleLayout import ALL as ALL_PAGES
from com.sun.star.style.ParagraphAdjust import CENTER, LEFT
from com.sun.star.table import BorderLine2
from com.sun.star.text.ControlCharacter import PARAGRAPH_BREAK
from com.sun.star.text.HoriOrientation import FULL as FULL_WIDTH

from bookmarks import hidden_bookmarks
from chapters import (articles_from_chapter_one, chapters_on_new_pages, contents_on_its_own_page,
                      in_sentence_case, titled_contents)
from citation_notes import citation_notes
from contents import column_style, column_style_id, label_columns
from decision_pages import decision_pages
from fire_tables import TRAINING_SHEET, fire_tables_part
from fire_typography import fire_instructions_preface, fire_typography, typed_lists
from fonts import arial_part, in_arial_alone
from languages import romanian_part
from signatures import fire_signing_space, signing_space
from landscape_binding import landscape_bound_on_top
from risk_assessment import NAME as RISK_ASSESSMENT, risk_assessment, sized_breaks
from event_registers import register_rows
from table_style import (P_PR_ORDER, R_PR_ORDER, draws_house_tables, edit_properties, house_tables_part, in_schema_order,
                         in_schema_values,
                         marked_for_content_widths, put)
from typography import house_heading_style, paragraph_styles, replace_text_range, typography, without_headings
from word_layout import OUTSIDE_FILES, lays_out_as_word_2013, word_2013_part

ROOT = '/work'
PORT = 2002
# One folder per documentation set (ADR 016), the same under `originals/` and `templates/`: a
# spec in `originals/fire/` reads its original there and writes to `templates/fire/`.
SET_FOLDERS = ('', 'fire')
COPIED_PASSAGES = 'copied-passages.json'

# The house style. Lengths are in 1/100 mm, as LibreOffice counts them; 35 is about a point.
FONT = 'Arial'
BODY_SIZE = 10.0
TITLE_SIZE = 12.0
POINT = 35.28
MARGINS = {'LeftMargin': 2500, 'RightMargin': 2000, 'TopMargin': 2000, 'BottomMargin': 2000}
ROMANIAN = Locale('ro', 'RO', '')

# What counts as a title or a heading, per kind of document. Matched on a whole paragraph.
KINDS = {
    # The training materials: chapters of articles, no title of their own (the cover has it).
    'material': {
        'title': [r'^PLANUL DE PREVENIRE', r'^LISTA INTERN[AĂ]', r'^EVALUAREA\s+RISCURILOR\s+DE\s+ACCIDENTARE'],
        'subtitle': [r'^DIN CADRUL', r'^PENTRU$', r'^\{\{client\.legalName\}\}$'],
        'headings': [r'^(Capitolul|CAPITOLUL|Subcapitolul|SUBCAPITOLUL|Cuprins|CUPRINS)', r'^TABEL \d+\.',
                     r'^Tabel(ul)? \d+', r'^Loc de munc[aă] / Post de lucru:'],
        'answers': [r'^[a-z]\)\s'],
    },
    'briefing': {
        'title': [r'^MATERIAL DE INFORMARE'],
        'subtitle': [],
        'headings': [r'^Capitolul', r'^Subcapitolul', r'^Cuprins ', r'^TABEL \d+\.'],
        # Items of a list typed with their letter, inside an article.
        'answers': [r'^[a-z]\)\s'],
    },
    # A form drawn from its spec, on an empty document.
    'form': {'title': [], 'subtitle': [], 'headings': []},
    'register': {
        # A second title opens a second part, on a new page.
        'titleOpensPart': True,
        'title': [r'^REGISTRUL UNIC'],
        'subtitle': [r'^PENTRU '],
        'headings': [],
    },
    'test': {
        # A second title opens a second part, on a new page.
        'titleOpensPart': True,
        'title': [r'^TESTARE DE VERIFICARE'],
        'subtitle': [r'^\((ANGAJARE|PERIODIC)'],
        'headings': [r'^SPECIMEN'],
        # A question, typed with its number, and an answer typed with its letter, its lines
        # broken with the Enter key.
        'questions': [r'^\d+\. '],
        'answers': [r'^[a-z]\)\s'],
        'joinWrapped': True,
    },
    'regulation': {
        'title': [r'^REGULAMENT INTERN'],
        'subtitle': [],
        'headings': [r'^Tabel \d+\.'],
    },
    'decision': {
        'title': [r'^DECIZIA$'],
        'subtitle': [r'^Nr\. ?:'],
        'headings': [r'^DECIDE ?:?$', r'^PROCES[ -]VERBAL'],
    },
}

# The hand-over block most documents open with: who prepared and handed over the document, who
# received it. The originals lay it out with tabs and runs of spaces, five lines deep.
HANDOVER = (
    (['Am întocmit și predat un exemplar', 'Am informat angajatorul'],
     '{{provider.representativeName}}', '{{provider.representativeRole}} al {{provider.legalName}}'),
    (['Am primit un exemplar', 'Am luat cunoștință'],
     '{{client.representativeName}}', '{{client.representativeRole}} al {{client.legalName}}'),
)
# Who signs for the provider, where a spec names someone other than the legal representative:
# the fire-safety set is signed by the technician (ADR 016).
PROVIDER_SIGNERS = {
    'representative': ('{{provider.representativeName}}', '{{provider.representativeRole}} al {{provider.legalName}}'),
    'fireSafetyTechnician': ('{{fireSafetyTechnician.name}}', 'Cadru tehnic PSI al {{provider.legalName}}'),
}
# Tables wider than this are set in the small print: a register with twenty columns does not
# fit at 10 pt.
WIDE_TABLE_COLUMNS = 6
# ParaAdjust reads back as a number: justified, and justified with a stretched last line.
JUSTIFIED = (2, 4)
ADJUSTED_LEFT = 0
SMALL_PRINT = 8.0
# A table drawn from a definition has the sizes it was given.
DRAWN = 'Drawn'
DRAWN_SIZES = {}
# The room above and under a drawn table, in points, where a table's own `above` or `below`
# asks for more than the paragraph's distance.
DRAWN_ABOVE = {}
DRAWN_BELOW = {}

SIGNATURE_BLOCK = [
    '{{client.legalName}}',
    '{{client.representativeRole}}',
    '{{client.representativeName}}',
]

LETTER = r'\p{L}'

# The last line of every footer. The engine removes it when the merge data has no `branding`,
# or an empty one, which is how a plan without it would be served. It is text in the Word file
# on purpose: nothing is stamped onto a PDF, least of all onto one a user uploaded.
BRANDING = '{{#branding}}Document generat cu SSM Ușor · ssmusor.ro{{/branding}}'
BRANDING_SIZE = 7.5
BRANDING_COLOR = 0x7A7A7A

# Where list items sit, whatever list they came from: numbered items, lettered items under
# them, dashes under those. The originals build one hierarchy out of a dozen unrelated lists,
# some with paragraph indents on top, so each level drifts. The label hangs 6.35 mm to the left.
LIST_TIERS = [1270, 1905, 3175]
LIST_HANG = -635
# Wider than a dash at the body's size, or the tab after it jumps to the next default stop.
CELL_HANG = 300
TYPED_DASH = re.compile(r'^[–-][ \t]')
NUMBERED_PARAGRAPH = re.compile(r'^\(\d+\)\s')
LOOP_TAGS_ONLY = re.compile(r'(\{\{[#/^][^}]*\}\})+')
BULLET = 6  # NumberingType: a character, not a number
TEXT_BULLETS = '-–•'
# The bold face the PDFs are made with lacks ⁰ and ⁴ to ⁹, so a label such as "r¹⁶)" mixed
# fonts; digits set as superscript read the same in every face.
SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹'
SUPERSCRIPT_RAISE = 33
SUPERSCRIPT_HEIGHT = 58
ITEM_LABEL = 'ItemLabel'
DASH_LABEL = 'DashLabel'
DASHES = 'Dashes'


def prop(name, value):
    item = PropertyValue()
    item.Name = name
    item.Value = value
    return item


def start_office():
    process = subprocess.Popen(
        ['soffice', '--headless', '--invisible', '--norestore', '--nologo',
         f'--accept=socket,host=localhost,port={PORT};urp;'],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    local = uno.getComponentContext()
    resolver = local.ServiceManager.createInstanceWithContext(
        'com.sun.star.bridge.UnoUrlResolver', local)
    for _ in range(120):
        try:
            context = resolver.resolve(
                f'uno:socket,host=localhost,port={PORT};urp;StarOffice.ComponentContext')
            desktop = context.ServiceManager.createInstanceWithContext(
                'com.sun.star.frame.Desktop', context)
            return process, desktop
        except Exception:
            time.sleep(0.5)
    raise RuntimeError('LibreOffice did not start.')


def paragraphs(text, in_table=False):
    """Every paragraph of a text, with the tables' cells, in reading order."""
    elements = text.createEnumeration()
    while elements.hasMoreElements():
        element = elements.nextElement()
        if element.supportsService('com.sun.star.text.Paragraph'):
            yield element, in_table
        elif element.supportsService('com.sun.star.text.TextTable'):
            for name in element.getCellNames():
                yield from paragraphs(element.getCellByName(name), True)


def frame_texts(document):
    """What Word calls a floating table arrives inside a text frame, outside the body's flow."""
    frames = document.TextFrames
    # A frame is a text itself; its getText() is the text it is anchored in.
    return [frames.getByIndex(index) for index in range(frames.getCount())]


def all_paragraphs(document):
    """The body's paragraphs, then the frames', which are set like the inside of a table."""
    yield from paragraphs(document.Text)
    for text in frame_texts(document):
        yield from paragraphs(text, True)


def set_text(paragraph, text):
    """Replaces a paragraph's text, keeping the formatting it starts with."""
    cursor = paragraph.getText().createTextCursorByRange(paragraph.getStart())
    cursor.gotoEndOfParagraph(True)
    cursor.setString(text)


def descriptor(document, replacement):
    search = document.createReplaceDescriptor()
    search.SearchCaseSensitive = True
    if 'pattern' in replacement:
        search.SearchRegularExpression = True
        search.SearchString = replacement['pattern']
        # "$" and "&" mean something in a regular expression replacement.
        # `groups` lets the replacement name what the pattern captured ("$1").
        search.ReplaceString = replacement['replace'] if replacement.get('groups') else \
            replacement['replace'].replace('\\', '\\\\').replace('$', '\\$').replace('&', '\\&')
    else:
        search.SearchString = replacement['find']
        search.ReplaceString = replacement['replace']
    return search


def python_pattern(replacement):
    if 'pattern' in replacement:
        return re.compile(replacement['pattern'])
    return re.compile(re.escape(replacement['find']))


def apply(document, replacement):
    if replacement.get('whole'):
        # A paragraph that holds nothing else: a table cell with just a name.
        pattern = python_pattern(replacement)
        count = 0
        for paragraph, _ in all_paragraphs(document):
            if pattern.fullmatch(paragraph.getString().strip()):
                set_text(paragraph, replacement['replace'])
                count += 1
        return count

    loop = replacement.get('loopParagraph')
    if not loop:
        return document.replaceAll(descriptor(document, replacement))

    # Loop tags in paragraphs of their own are what makes the engine repeat the paragraph. The
    # new paragraphs inherit a list number, which does not matter: the engine removes them.
    search = descriptor(document, replacement)
    count = 0
    match = document.findFirst(search)
    while match is not None:
        count += 1
        match.setString(replacement['replace'])
        text = match.getText()
        cursor = text.createTextCursorByRange(match)
        cursor.gotoStartOfParagraph(False)
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
        cursor.gotoPreviousParagraph(False)
        cursor.setString(f'{{{{#{loop}}}}}')
        cursor.gotoNextParagraph(False)
        cursor.gotoEndOfParagraph(False)
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
        cursor.setString(f'{{{{/{loop}}}}}')
        cursor.gotoEndOfParagraph(False)
        match = document.findNext(cursor, search)
    return count


def document_words(document):
    """Every word of the document, lowercased, to apply only the corrections it needs. The
    dictionary holds thousands; a document uses a few hundred of them."""
    chunks = []
    roots = [document.Text] + frame_texts(document)
    page_styles = document.StyleFamilies.getByName('PageStyles')
    for name in page_styles.getElementNames():
        style = page_styles.getByName(name)
        roots += [style.HeaderText] if style.HeaderIsOn else []
        roots += [style.FooterText] if style.FooterIsOn else []
    for root in roots:
        # Paragraph by paragraph: a frame that holds only a table has no string of its own.
        chunks.extend(paragraph.getString() for paragraph, _ in paragraphs(root))
    # As the letters will read once the old code-page ones are replaced.
    text = ' '.join(chunks).translate(str.maketrans('şţŞŢãÃ', 'șțȘȚăĂ'))
    return {word.lower() for word in re.findall(r"[^\W\d_]+", text)}


# A word that is right both with and without its diacritics is decided by what stands beside
# it. The rules are written against the original text, where the neighbours may or may not have
# their diacritics yet.
WORD_START = rf'(?<![{LETTER}{{.])'
WORD_END = rf'(?![{LETTER}}}])'
AUXILIARIES = ('va|vor|a|ar|poate|pot|putea|poată|poata|putut|puteți|puteti|putem|voi|vom|vă|va fi|se va|se vor|se poate|se pot|nu va|nu vor|își va|isi va|'
               'le va|îl va|il va|o va|a se|a le|a-și|a-si|a-i|a-l|de a|nu se va')
INDEFINITE_BEFORE = 'o|nicio|nici o|orice|fiecare|aceasta|această|aceeasi|aceeași|alta|altă|vreo|cate o|câte o'
PREPOSITIONS = ('de|în|in|la|pe|cu|din|prin|pentru|sub|fără|fara|după|dupa|ca|spre|către|catre|peste|între|intre|'
                'fata de|față de')
NOT_A_NOUN = ('către|catre|după|dupa|fără|fara|despre|între|intre|asupra|împotriva|impotriva|contra|dintre|printre|'
              'care|este|trebuie|poate|spre')


def grammar_replacements(grammar, present):
    rules = []
    for source, target in grammar.get('verbs', {}).items():
        if source in present:
            # The infinitive after an auxiliary ("va asigura"); the present tense otherwise.
            rules.append({'pattern': rf'(?<!(?<!{LETTER})(?:{AUXILIARIES}) ){WORD_START}{source}{WORD_END}',
                          'replace': target})
    for source, target in grammar.get('adjectives', {}).items():
        if source in present:
            # After its noun an adjective never takes the article, so never ends in "-a".
            for find, replace in ((source, target), (source.upper(), target.upper())):
                rules.append({'pattern': rf'{WORD_START}{find}{WORD_END}', 'replace': replace})
    for source, target in grammar.get('adjectivesAfterNoun', {}).items():
        if source in present:
            # Also a noun ("tehnica securității"): an adjective only right after a feminine noun.
            rules.append({'pattern': rf'(?<!(?<!{LETTER})(?:{NOT_A_NOUN}) )(?<={LETTER}{{3}}[aăe] ){source}{WORD_END}',
                          'replace': target})
    for source, (definite, indefinite) in grammar.get('nouns', {}).items():
        if source not in present:
            continue
        rules.append({'pattern': rf'(?<=(?<!{LETTER})(?:{INDEFINITE_BEFORE}) ){source}{WORD_END}', 'replace': indefinite})
        # "în perioadă." is wrong less often than "în perioada." is: a noun after a preposition,
        # with nothing after it to make it definite.
        rules.append({'pattern': rf'(?<=(?<!{LETTER})(?:{PREPOSITIONS}) ){source}(?=[.,;:)!?]|$| (?:și|si|sau|ori)(?!{LETTER}))',
                      'replace': indefinite})
        if definite != source:
            rules.append({'pattern': rf'{WORD_START}{source}{WORD_END}', 'replace': definite})
    return [dict(rule, min=0) for rule in rules]


def wording_replacements(wording, present):
    """Phrases first, written against the original text; then the rules that need context;
    then whole words in three cases; then what the context rules kept from them."""
    replacements = [dict(phrase, min=0) for phrase in wording['phrases']]
    replacements += [dict(rule, min=0) for rule in wording.get('context', [])]
    replacements += grammar_replacements(wording.get('grammar', {}), present)
    for source, target in wording['words'].items():
        if source not in present:
            continue
        variants = {source: target, source.capitalize(): target[0].upper() + target[1:]}
        # "II" is a number before it is the word "îi" in capitals.
        if not re.fullmatch(r'[IVXLCDM]+', source.upper()):
            variants[source.upper()] = target.upper()
        for find, replace in variants.items():
            replacements.append({
                # Never the inside of a longer word or of a placeholder's dotted name.
                'pattern': rf'(?<![{LETTER}{{])(?<![A-Za-z]\.){re.escape(find)}(?![{LETTER}}}])(?!\.[A-Za-z])',
                'replace': replace,
                'min': 0,
            })
    replacements += [dict(rule, min=0) for rule in wording.get('restore', [])]
    return replacements


def write_paragraph(text, cursor, content, *, size=BODY_SIZE, bold=False, italic=False,
                    adjust=CENTER, above=0, below=6, keep=False, first=False):
    if not first:
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
    text.insertString(cursor, content, False)
    # Over the text once it is there: what is set on an empty cursor does not reach it.
    cursor.gotoStartOfParagraph(True)
    cursor.CharFontName = FONT
    cursor.CharFontNameAsian = FONT
    cursor.CharFontNameComplex = FONT
    cursor.CharHeight = size
    cursor.CharWeight = 150 if bold else 100
    cursor.CharPosture = 2 if italic else 0
    cursor.CharLocale = ROMANIAN
    cursor.CharColor = -1
    cursor.ParaAdjust = adjust
    cursor.ParaTopMargin = round(above * POINT)
    cursor.ParaBottomMargin = round(below * POINT)
    cursor.ParaLeftMargin = 0
    cursor.ParaFirstLineIndent = 0
    cursor.ParaKeepTogether = keep
    cursor.gotoEndOfParagraph(False)


def insert_handover(document, text, cursor, sides, signing_room=42):
    table = document.createInstance('com.sun.star.text.TextTable')
    table.initialize(1, 2)
    text.insertTextContent(cursor, table, False)
    table.Split = False
    table.HoriOrient = FULL_WIDTH
    border = table.TableBorder2
    for side in ('TopLine', 'BottomLine', 'LeftLine', 'RightLine', 'HorizontalLine', 'VerticalLine'):
        setattr(border, side, BorderLine2())
    table.TableBorder2 = border
    for cell_name, (lines, name, role) in zip(('A1', 'B1'), sides):
        cell = table.getCellByName(cell_name)
        cell_cursor = cell.createTextCursor()
        for index, line in enumerate(lines):
            write_paragraph(cell, cell_cursor, line, below=0, first=index == 0)
        write_paragraph(cell, cell_cursor, name, bold=True, above=signing_room, below=0)
        write_paragraph(cell, cell_cursor, role, below=0)
    table.BottomMargin = round(12 * POINT)
    return table


def rebuild_table(document, definition, following=None):
    """Replaces a table of the body with one drawn from a definition, where the original is
    beyond tidying: columns a letter wide, cells aligned with tabs. `rows` holds the cells as
    text or as {text, colspan, rowspan}; a cell another one spans over is an empty string.
    With `following`, draws the table before that paragraph instead."""
    body = list(_elements(document.Text))
    if following is not None:
        pass
    elif 'replaceTable' in definition:
        tables = [item for item in body if item.supportsService('com.sun.star.text.TextTable')]
        old = tables[definition['replaceTable']]
        if definition.get('remove'):
            # A table the document does not get at all: the grid of risks against body parts,
            # copy-pasted unchanged between clients (ADR 011).
            old.dispose()
            return None
        following = body[body.index(old) + 1]
        if 'rows' not in definition:
            # The original's own text, in columns that fit it. `number` writes the first column
            # out, where the original numbered its rows with a list.
            names = old.getCellNames()
            width = len(definition['widths']) + len(definition.get('dropColumns', []))
            rows_read = {}
            for cell_name in names:
                column = ord(cell_name[0]) - ord('A')
                row = int(cell_name[1:]) - 1
                rows_read.setdefault(row, [None] * width)[column] = old.getCellByName(cell_name).getString().strip()
            counts = collections.Counter(int(cell_name[1:]) - 1 for cell_name in names)
            definition = dict(definition)
            if definition.get('headingFromColumn') is not None:
                # A column with one value for the whole table says it once, above the table:
                # "Loc de muncă / Post de lucru: …". Drop the column with `dropColumns`.
                column = definition['headingFromColumn']
                values = [row[column] for index, row in sorted(rows_read.items())
                          if index >= definition.get('headerRows', 1) and row[column]
                          and index not in definition.get('dropRows', [])]
                lines = [line.strip() for line in values[0].split('\n') if line.strip()]
                value = re.sub(definition.get('headingStrip', '^$'), '', ', '.join(lines).replace(', /, ', ' / '))
                definition['heading'] = f'{rows_read[0][column]}: {value}'
            for dropped in sorted(definition.get('dropColumns', []), reverse=True):
                # A column that cannot stay true: page numbers typed by hand.
                for row in rows_read.values():
                    del row[dropped]
            for dropped in definition.get('dropRows', []):
                # A row that numbers the columns means nothing once one of them is gone.
                del rows_read[dropped]
            definition['rows'] = [rows_read[index] for index in sorted(rows_read)]
            if definition.get('keepRows') is not None:
                definition['rows'] = definition['rows'][:definition['keepRows']] + definition.get('addRows', [])
            if counts[0] == 1 and width > 1:
                # A first row merged across the table is its caption: a heading above it.
                definition['heading'] = definition['rows'].pop(0)[0]
            # A cell the original does not have is covered by the one above it.
            for row_index, row in enumerate(definition['rows']):
                for column_index, content in enumerate(row):
                    if content is not None:
                        continue
                    row[column_index] = ''
                    above = next((index for index in range(row_index - 1, -1, -1)
                                  if definition['rows'][index][column_index] != ''), None)
                    if above is not None:
                        cell = definition['rows'][above][column_index]
                        cell = cell if isinstance(cell, dict) else {'text': cell}
                        cell['rowspan'] = row_index - above + 1
                        definition['rows'][above][column_index] = cell
            if definition.get('number'):
                for index, row in enumerate(definition['rows'][definition.get('headerRows', 1):]):
                    row[0] = f'{index + 1}.'
        old.dispose()
    elif 'replaceFrame' in definition:
        frame = frame_texts(document)[definition['replaceFrame']]
        anchor = frame.getAnchor()
        following = next(item for item in body if item.supportsService('com.sun.star.text.Paragraph')
                         and document.Text.compareRegionStarts(item.getStart(), anchor.getStart()) >= 0
                         and document.Text.compareRegionEnds(item.getEnd(), anchor.getEnd()) <= 0)
        frame.dispose()
    else:
        # A table of its own, at the end.
        following = body[-1]

    text = document.Text
    cursor = text.createTextCursorByRange(following.getStart())
    if definition.get('loop'):
        # Loop tags alone in paragraphs of their own, around the heading and the table, are what
        # makes the engine repeat both per item: one section per job position.
        text.insertString(cursor, f'{{{{#{definition["loop"]}}}}}', False)
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
    if definition.get('heading'):
        text.insertString(cursor, definition['heading'], False)
        text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
        heading = list(_elements(text))[list(_elements(text)).index(following) - 1]
        heading.CharWeight = 150
        heading.ParaAdjust = CENTER
        heading.ParaKeepTogether = True
        heading.NumberingIsNumber = False
        if definition.get('pageBreak'):
            heading.BreakType = PAGE_BEFORE
        following.CharWeight = 100

    rows = definition['rows']
    columns = len(definition['widths'])
    table = document.createInstance('com.sun.star.text.TextTable')
    table.initialize(len(rows), columns)
    text.insertTextContent(text.createTextCursorByRange(following.getStart()), table, False)
    table.HoriOrient = FULL_WIDTH
    if definition.get('loop'):
        closing = text.createTextCursorByRange(following.getStart())
        text.insertString(closing, f'{{{{/{definition["loop"]}}}}}', False)
        text.insertControlCharacter(closing, PARAGRAPH_BREAK, False)
    if definition.get('after'):
        # Said once after the table, and after every repetition of it: a note that would be
        # left alone on a page as a last row of the table.
        trailing = text.createTextCursorByRange(following.getStart())
        write_paragraph(text, trailing, definition['after'], adjust=LEFT, above=6, first=True)
        text.insertControlCharacter(trailing, PARAGRAPH_BREAK, False)
    # A register may run over pages; a form stays whole. A heading with cells merged downwards
    # is not repeated on the next page: LibreOffice draws the repeat over the rows under it.
    spans_rows = any(isinstance(cell, dict) and cell.get('rowspan', 1) > 1 for row in definition['rows'] for cell in row)
    flags = ('Split' if definition.get('split') else '') + \
        ('Once' if spans_rows or not definition.get('headerRows', 1) else '') + \
        ('Loop' if definition.get('loop') else '')
    table.Name = f"{DRAWN}{flags}{definition.get('replaceTable', len(DRAWN_SIZES) + 100)}"
    DRAWN_SIZES[table.Name] = definition.get('size', BODY_SIZE)
    if definition.get('above'):
        DRAWN_ABOVE[table.Name] = definition['above']
    if definition.get('below'):
        DRAWN_BELOW[table.Name] = definition['below']
    total, position = sum(definition['widths']), 0
    separators = table.TableColumnSeparators
    for separator, width in zip(separators, definition['widths']):
        position += width
        separator.Position = round(position / total * table.TableColumnRelativeSum)
    table.TableColumnSeparators = separators

    size = definition.get('size', BODY_SIZE)
    header_rows = definition.get('headerRows', 1)
    left = set(definition.get('left', []))
    bold_columns = set(definition.get('boldColumns', []))
    merges = []
    for row_index, row in enumerate(rows):
        for column_index, content in enumerate(row):
            cell_definition = content if isinstance(content, dict) else {'text': content}
            cell = table.getCellByPosition(column_index, row_index)
            # Centred in its row, or from the top where a row of long text runs over pages.
            cell.VertOrient = 1 if definition.get('top') and row_index >= definition.get('headerRows', 1) else 2
            lines = cell_definition['text'].split('\n')
            cell_cursor = cell.createTextCursor()
            for index, line in enumerate(lines):
                aligned = cell_definition.get('align')
                write_paragraph(cell, cell_cursor, line, size=size,
                                bold=row_index < header_rows or column_index in bold_columns
                                or cell_definition.get('bold', False),
                                # A row whose paragraphs keep with the next stays on the page of
                                # the row below it: with every row but the last marked, a short
                                # table stays whole and a long one never leaves its last row alone.
                                keep=row_index in definition.get('keepWithNext', []),
                                adjust={'left': LEFT, 'center': CENTER}[aligned] if aligned else
                                LEFT if column_index in left and row_index >= header_rows
                                and not re.fullmatch(r'-+', line) else CENTER,
                                below=0, first=index == 0)
            spans = (cell_definition.get('colspan', 1), cell_definition.get('rowspan', 1))
            if spans != (1, 1):
                merges.append((column_index, row_index, *spans))
    # From the end, so a merge never renames a cell still to be merged.
    for column_index, row_index, colspan, rowspan in reversed(merges):
        merge = table.createCursorByCellName(table.getCellByPosition(column_index, row_index).CellName)
        if colspan > 1:
            merge.goRight(colspan - 1, True)
        if rowspan > 1:
            merge.goDown(rowspan - 1, True)
        merge.mergeRange()
    if header_rows > 1 and not spans_rows:
        table.HeaderRowCount = header_rows
    if definition.get('wholeRows'):
        # A row of a few lines reads better moved to the next page than cut in two.
        for row in table.getRows():
            row.IsSplitAllowed = False
    if definition.get('rowHeight'):
        # Room to write by hand, as padding: a row's least height is not something the API
        # offers, and padding reads the same in every viewer.
        padding = max(0, round((definition['rowHeight'] * 100 - size * POINT * 1.2) / 2))
        for cell_name in table.getCellNames():
            if int(re.sub(r'^[A-Za-z]+', '', cell_name).split('.')[0]) <= header_rows:
                continue
            cell = table.getCellByName(cell_name)
            cell.TopBorderDistance = padding
            cell.BottomBorderDistance = padding
    for row_number, height in definition.get('rowHeights', {}).items():
        # After `rowHeight`, which it overrides for one row: the blank space of a form, or a
        # line to write on.
        padding = max(0, round((height * 100 - size * POINT * 1.2) / 2))
        for cell_name in table.getCellNames():
            if re.sub(r'^[A-Za-z]+', '', cell_name).split('.')[0] == row_number:
                cell = table.getCellByName(cell_name)
                cell.TopBorderDistance = padding
                cell.BottomBorderDistance = padding
    return table


def replace_handover(document, sides=None):
    """Returns whether it found the hand-over lines."""
    body = list(_elements(document.Text))
    for index, element in enumerate(body):
        if not element.supportsService('com.sun.star.text.Paragraph'):
            continue
        if not re.match(r'\s*Am ([iî]ntocmit|predat)', element.getString()):
            continue
        # The opening line and what follows it, up to the line with the two names.
        block = [element]
        for following in body[index + 1:index + 8]:
            if not following.supportsService('com.sun.star.text.Paragraph'):
                break
            block.append(following)
            if len([item for item in block if item.getString().strip()]) == 5:
                break
        cursor = document.Text.createTextCursorByRange(block[0].getStart())
        insert_handover(document, document.Text, cursor, sides or HANDOVER)
        if index and body[index - 1].supportsService('com.sun.star.text.Paragraph'):
            # The title above: a Word file has no space around a table.
            body[index - 1].ParaBottomMargin = round(12 * POINT)
            if LOOP_TAGS_ONLY.fullmatch(body[index - 1].getString().strip()):
                # Loop tags leave nothing behind once merged, nor the room under them: the
                # table the loop repeats would touch the block. An empty line keeps the room.
                end = document.Text.createTextCursorByRange(body[index - 1].getEnd())
                document.Text.insertControlCharacter(end, PARAGRAPH_BREAK, False)
                spacer = list(_elements(document.Text))[index]
                set_text(spacer, '')
                spacer.CharHeight = 1.0
                spacer.ParaTopMargin = 0
                spacer.ParaBottomMargin = round(12 * POINT)
        after = body[index + len(block)] if index + len(block) < len(body) else None
        if after is not None and after.supportsService('com.sun.star.text.TextTable'):
            # Straight into a table: one line stays between them, or they are saved as one.
            spacer = block.pop()
            set_text(spacer, '')
            spacer.CharHeight = 6.0
            spacer.ParaTopMargin = 0
            spacer.ParaBottomMargin = 0
        for paragraph in block:
            document.Text.removeTextContent(paragraph)
        return True
    return False


# The box of document details the provider prints at the head of every page. Rebuilt, because
# the originals fill it with runs of spaces and a page number typed by hand.
HEADER_COLUMNS = (2000, 5000, 8000)  # separators, out of 10000
HEADER_PARTIES = {
    'provider': ['{{provider.legalName}}', '{{provider.representativeRole}}', '{{provider.representativeName}}'],
    'specialist': ['{{provider.legalName}}', '{{specialist.professionalTitle}}', '{{specialist.name}}'],
    'fireSafetyTechnician': ['{{provider.legalName}}', 'Cadru tehnic PSI', '{{fireSafetyTechnician.name}}'],
    'client': ['{{client.legalName}}', '{{client.representativeRole}}', '{{client.representativeName}}'],
}


def build_header(document, details):
    page_styles = document.StyleFamilies.getByName('PageStyles')
    for style_name in page_styles.getElementNames():
        style = page_styles.getByName(style_name)
        # Off and on again empties it, tables included.
        style.HeaderIsOn = False
        style.HeaderIsOn = True
        for shared in ('HeaderIsShared', 'FirstIsShared'):
            setattr(style, shared, True)
        header = style.HeaderText
        table = document.createInstance('com.sun.star.text.TextTable')
        table.initialize(2, 4)
        header.insertTextContent(header.createTextCursor(), table, False)
        table.HoriOrient = FULL_WIDTH
        border = uno.createUnoStruct('com.sun.star.table.TableBorder2')
        for side in ('TopLine', 'BottomLine', 'LeftLine', 'RightLine', 'HorizontalLine', 'VerticalLine'):
            setattr(border, side, BorderLine2(Color=0, OuterLineWidth=round(POINT), LineWidth=round(POINT)))
            setattr(border, f'Is{side}Valid', True)
        # A fresh struct zeroes the cells' padding; 0.97 mm is LibreOffice's default.
        border.Distance, border.IsDistanceValid = 97, True
        table.TableBorder2 = border
        separators = table.TableColumnSeparators
        for separator, position in zip(separators, HEADER_COLUMNS):
            separator.Position = position
        table.TableColumnSeparators = separators

        cells = {
            'A1': ['Data întocmirii documentului:', '{{issueDate}}'],
            'B1': ['Întocmit de:'] + HEADER_PARTIES[details.get('preparedBy', 'provider')],
            'C1': ['Întocmit pentru:'] + HEADER_PARTIES['client'],
            'D1': ['Cod document:', details['code']],
            'A2': ['Denumire document:', details['title']],
        }
        for cell_name, lines in cells.items():
            cell = table.getCellByName(cell_name)
            cursor = cell.createTextCursor()
            for index, line in enumerate(lines):
                write_paragraph(cell, cursor, line, size=SMALL_PRINT, bold=index == 1,
                                adjust=LEFT if cell_name == 'A2' else CENTER, below=0, first=index == 0)
        page = table.getCellByName('D2')
        cursor = page.createTextCursor()
        write_paragraph(page, cursor, 'Pag. ', size=SMALL_PRINT, below=0, first=True)
        for service, after in (('PageNumber', ' din '), ('PageCount', '')):
            field = document.createInstance(f'com.sun.star.text.TextField.{service}')
            field.NumberingType = 4  # Arabic numerals
            if service == 'PageNumber':
                field.SubType = uno.Enum('com.sun.star.text.PageNumberType', 'CURRENT')
            page.insertTextContent(cursor, field, False)
            page.insertString(cursor, after, False)
        page.VertOrient = 2  # centred in the height of the row
        merge = table.createCursorByCellName('A2')
        merge.gotoCellByName('C2', True)
        merge.mergeRange()

        # The paragraph a header keeps after its table is the gap down to the text.
        closing = [item for item in _elements(header) if item.supportsService('com.sun.star.text.Paragraph')][-1]
        closing.CharHeight = 2.0
        closing.ParaTopMargin = 0
        closing.ParaBottomMargin = 0


def join_typed_answers(document, rules):
    """A test typed by hand: "a) …" with the letter typed, and a long answer broken into lines
    with the Enter key. The lines go back into their answer and the letter gets a tab, so the
    typesetting can hang the answer from it."""
    previous = None
    for element in list(_elements(document.Text)):
        if not element.supportsService('com.sun.star.text.Paragraph'):
            previous = None
            continue
        text = element.getString().strip()
        listed = element.NumberingIsNumber and element.ListLabelString
        if not text or listed:
            previous = None
        elif matches(text, rules['answers']):
            previous = element
        elif matches(text, rules.get('questions', []) + rules['title'] + rules['subtitle'] + rules['headings']):
            previous = None
        elif previous is not None and rules.get('joinWrapped'):
            end = document.Text.createTextCursorByRange(previous.getEnd())
            document.Text.insertString(end, ' ' + text, False)
            document.Text.removeTextContent(element)
    for element in _elements(document.Text):
        if element.supportsService('com.sun.star.text.Paragraph') and not element.ListLabelString \
                and matches(element.getString(), rules['answers']):
            cursor = document.Text.createTextCursorByRange(element.getStart())
            cursor.goRight(len(typed_label(element.getString())), False)
            cursor.goRight(1, True)
            cursor.setString('\t')


def typed_label(text):
    """The letter an answer or a quoted list item was typed with: "a)", or "r¹⁶)" for a letter
    the law inserted later."""
    return re.match(r'[^\s)]*\)', text).group(0)


def strip_spacing(document):
    """Spaces were doing the work of alignment and of spacing. Without them a paragraph of
    spaces is an empty one, which the typesetting removes with the rest."""
    for pattern in (r'^[ \x{00A0}\t]+', r'[ \x{00A0}\t]+$'):
        document.replaceAll(descriptor(document, {'pattern': pattern, 'replace': ''}))


def texts(document):
    """The body and every table cell: each is a text of its own to a cursor."""
    yield document.Text
    for element in _elements(document.Text):
        if element.supportsService('com.sun.star.text.TextTable'):
            for name in element.getCellNames():
                yield element.getCellByName(name)


def column_count(table):
    """The cells of the fullest row. A table with merged cells reports the columns of its first
    row only."""
    rows = {}
    for name in table.getCellNames():
        row = re.sub(r'^[A-Za-z]+', '', name)
        rows[row] = rows.get(row, 0) + 1
    return max(rows.values())


def normalise_characters(document):
    """One font, one size, one language, no colour, over everything including the paragraph
    marks, which keep formatting of their own that a paragraph's properties do not reach. A
    wide table is set smaller, like the small print of a header or footer."""
    def apply(text, size):
        cursor = text.createTextCursor()
        cursor.gotoStart(False)
        cursor.gotoEnd(True)
        cursor.CharFontName = FONT
        cursor.CharFontNameAsian = FONT
        cursor.CharFontNameComplex = FONT
        if size:
            cursor.CharHeight = size
            cursor.CharHeightAsian = size
            cursor.CharHeightComplex = size
        cursor.CharLocale = ROMANIAN
        cursor.CharColor = -1
        # Letters spread apart or squeezed to make a line fit.
        cursor.CharKerning = 0
        cursor.CharScaleWidth = 100

    def apply_tables(text, size):
        for element in _elements(text):
            if element.supportsService('com.sun.star.text.TextTable'):
                wide = column_count(element) > WIDE_TABLE_COLUMNS
                # The cursor over the body reaches into the tables, so a drawn one is set again.
                drawn = DRAWN_SIZES.get(element.Name)
                for name in element.getCellNames():
                    apply(element.getCellByName(name), drawn or (SMALL_PRINT if wide else size))
                    # A table inside a cell.
                    apply_tables(element.getCellByName(name), SMALL_PRINT if wide else size)

    apply(document.Text, BODY_SIZE)
    apply_tables(document.Text, BODY_SIZE)
    for text in frame_texts(document):
        try:
            apply(text, BODY_SIZE)
        except Exception:  # noqa: BLE001 - a frame that starts with a table gives no cursor
            pass
        apply_tables(text, BODY_SIZE)
    page_styles = document.StyleFamilies.getByName('PageStyles')
    for name in page_styles.getElementNames():
        style = page_styles.getByName(name)
        for enabled, part in ((style.HeaderIsOn, 'HeaderText'), (style.FooterIsOn, 'FooterText')):
            if enabled:
                apply(getattr(style, part), SMALL_PRINT)
                apply_tables(getattr(style, part), SMALL_PRINT)

    # The dead internal links ("#") of the originals, one portion at a time. Writing an empty
    # address over everything does the opposite: it is saved as a link to nowhere around all
    # the text, which some viewers then draw as links.
    for paragraph, _ in all_paragraphs(document):
        portions = paragraph.createEnumeration()
        while portions.hasMoreElements():
            portion = portions.nextElement()
            if portion.HyperLinkURL or portion.HyperLinkName or portion.HyperLinkTarget:
                for name in ('HyperLinkURL', 'HyperLinkName', 'HyperLinkTarget',
                             'UnvisitedCharStyleName', 'VisitedCharStyleName', 'CharStyleName'):
                    portion.setPropertyToDefault(name)
                portion.CharUnderline = 0


def has_content(text):
    """Text or a table: a header holding only a table reads as an empty string."""
    return any(element.supportsService('com.sun.star.text.TextTable') or element.getString().strip()
               for element in _elements(text))


def add_branding(page_style):
    """Ends the footer with the branding line: alone where the document had no footer, as one
    more paragraph under what a footer already holds."""
    page_style.FooterIsOn = True
    # The footer lives inside the 20 mm bottom margin of the house style: 12 mm from the edge
    # to the footer, then the line, then 4 mm to the text.
    page_style.BottomMargin = 1200
    page_style.FooterBodyDistance = 400
    # As tall as what it holds: an original's fixed height would push the text up or clip it.
    page_style.FooterIsDynamicHeight = True
    # At least the line and its distance to the text, so the text ends 20 mm from the edge.
    page_style.FooterHeight = 800
    footer = page_style.FooterText
    for paragraph in list(_elements(footer)):
        # Empty lines the original spaced its footer with.
        # And a page number of the original's: the box of document details has "Pag. X din Y".
        if paragraph.supportsService('com.sun.star.text.Paragraph') \
                and re.fullmatch(r'\d*', paragraph.getString().strip()) and len(list(_elements(footer))) > 1:
            footer.removeTextContent(paragraph)
    if BRANDING in footer.getString():
        return
    cursor = footer.createTextCursor()
    cursor.gotoEnd(False)
    if has_content(footer):
        footer.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
    else:
        footer.setString('')
        cursor = footer.createTextCursor()
    footer.insertString(cursor, BRANDING, False)
    cursor.gotoStartOfParagraph(True)
    cursor.CharFontName = FONT
    cursor.CharHeight = BRANDING_SIZE
    cursor.CharHeightComplex = BRANDING_SIZE
    cursor.CharColor = BRANDING_COLOR
    cursor.CharWeight = 100
    cursor.CharLocale = ROMANIAN
    cursor.ParaAdjust = CENTER
    cursor.ParaTopMargin = round(3 * POINT)
    cursor.ParaBottomMargin = 0
    cursor.ParaLeftMargin = 0
    cursor.ParaRightMargin = 0
    cursor.ParaFirstLineIndent = 0


def snap_list_indent(paragraph, tier=None):
    """Moves a list item to the nearest tier, or to `tier`, in the list's own definition, and
    drops the paragraph indents laid over it. Articles ("Art. 1.") keep their flush-left form."""
    if paragraph.ListLabelString.startswith('Art.'):
        return
    numbering = paragraph.NumberingRules
    level = paragraph.NumberingLevel
    properties = list(numbering.getByIndex(level))
    current = paragraph.ParaLeftMargin or next(
        (item.Value for item in properties if item.Name == 'IndentAt'), 0)
    if tier is None:
        tier = min(LIST_TIERS, key=lambda candidate: abs(candidate - current)) if current <= 2500 else LIST_TIERS[2]
    for item in properties:
        if item.Name in ('IndentAt', 'ListtabStopPosition'):
            item.Value = tier
        elif item.Name == 'FirstLineIndent':
            item.Value = LIST_HANG
        elif item.Name == 'LabelFollowedBy':
            item.Value = 0  # a tab, to the tier
        elif item.Name == 'PositionAndSpaceMode':
            item.Value = 1  # position by alignment and indent; the older mode ignores IndentAt
    uno.invoke(numbering, 'replaceByIndex',
               (level, uno.Any('[]com.sun.star.beans.PropertyValue', tuple(properties))))
    paragraph.NumberingRules = numbering
    # Indents laid over the list, and tab stops of the paragraph's own that would catch the
    # label's tab before it reaches the tier.
    for name in ('ParaLeftMargin', 'ParaFirstLineIndent', 'ParaTabStops'):
        paragraph.setPropertyToDefault(name)
    # Its style's too: the originals' "HTML Preformatted" sets one every 16 mm.
    stops = paragraph.ParaTabStops
    if any(0 < stop.Position < tier for stop in stops):
        paragraph.ParaTabStops = tuple(stop for stop in stops if stop.Position >= tier)


def set_list_level(paragraph, changes):
    """Changes properties of the paragraph's list level, in the list's own definition."""
    numbering = paragraph.NumberingRules
    level = paragraph.NumberingLevel
    properties = {item.Name: item for item in numbering.getByIndex(level)}
    for name, value in changes.items():
        properties[name] = prop(name, value)
    uno.invoke(numbering, 'replaceByIndex',
               (level, uno.Any('[]com.sun.star.beans.PropertyValue', tuple(properties.values()))))
    paragraph.NumberingRules = numbering


def list_level(paragraph):
    return {item.Name: item.Value for item in paragraph.NumberingRules.getByIndex(paragraph.NumberingLevel)}


def is_bullet(paragraph):
    return bool(paragraph.NumberingIsNumber and paragraph.NumberingRules is not None
                and list_level(paragraph).get('NumberingType') == BULLET)


def is_list_paragraph(paragraph):
    """A list item, numbered, bulleted or typed and hung from its label; an article is not."""
    if paragraph.NumberingIsNumber and paragraph.ListLabelString:
        return not paragraph.ListLabelString.startswith('Art.')
    return is_bullet(paragraph) or (paragraph.ParaFirstLineIndent == LIST_HANG
                                    and paragraph.ParaLeftMargin in LIST_TIERS)


def hang_typed_dash(paragraph, hang=None):
    """A dash typed by hand hangs from the nearest tier like a list's label, a tab after it, so
    a long item's lines run under its text and not back under the dash. With `hang`, from the
    left edge: in a table cell, which has no room for the body's tiers."""
    if hang:
        paragraph.ParaLeftMargin = hang
        paragraph.ParaFirstLineIndent = -hang
    else:
        paragraph.ParaLeftMargin = min(LIST_TIERS, key=lambda tier: abs(tier - paragraph.ParaLeftMargin))
        paragraph.ParaFirstLineIndent = LIST_HANG
    paragraph.setPropertyToDefault('ParaTabStops')
    cursor = paragraph.getText().createTextCursorByRange(paragraph.getStart())
    cursor.goRight(1, False)
    cursor.goRight(1, True)
    cursor.setString('\t')


def label_style(document, name, bold):
    characters = document.StyleFamilies.getByName('CharacterStyles')
    if not characters.hasByName(name):
        style = document.createInstance('com.sun.star.style.CharacterStyle')
        characters.insertByName(name, style)
        style.CharWeight = 150 if bold else 100
        style.CharFontName = FONT
        style.CharHeight = BODY_SIZE
    return name


def format_superscripts(document):
    search = document.createSearchDescriptor()
    search.SearchRegularExpression = True
    # "m²" stays the character, which every face has: the merge data prints the unit so.
    search.SearchString = f'(?<!m)[{SUPERSCRIPT_DIGITS}]+'
    found = document.findAll(search)
    for index in range(found.getCount()):
        match = found.getByIndex(index)
        cursor = match.getText().createTextCursorByRange(match)
        digits = cursor.getString().translate(str.maketrans(SUPERSCRIPT_DIGITS, '0123456789'))
        cursor.setString(digits)
        cursor.CharEscapement = SUPERSCRIPT_RAISE
        cursor.CharEscapementHeight = SUPERSCRIPT_HEIGHT


def matches(text, patterns):
    return any(re.search(pattern, text) for pattern in patterns)


def kind_rules(spec):
    """The rules of the spec's kind, with the patterns the spec adds to them."""
    rules = dict(KINDS[spec.get('kind', 'decision')])
    for key, plural in (('title', 'titles'), ('subtitle', 'subtitles'), ('headings', 'headings'),
                        ('answers', 'answers')):
        if plural in spec:
            rules[key] = rules.get(key, []) + spec[plural]
    for key in ('titleBelow', 'subtitleBelow'):
        if key in spec:
            rules[key] = spec[key]
    return rules


def typeset(document, rules, shrink_empty=False, subheadings=()):
    page_styles = document.StyleFamilies.getByName('PageStyles')
    # Every page style, not only the ones in use: an unused one still exports its footer.
    for name in page_styles.getElementNames():
        if name:
            style = page_styles.getByName(name)
            # A4, whichever way it is turned: some originals are on Letter.
            long_side, short_side = 29700, 21000
            style.Width, style.Height = (long_side, short_side) if style.IsLandscape else (short_side, long_side)
            # The same margins on every page: mirrored ones move the text from side to side.
            style.PageStyleLayout = ALL_PAGES
            for margin, value in MARGINS.items():
                setattr(style, margin, value)
            # An empty header or footer still takes its height off every page.
            # Shared, or the first and the even pages keep a header and footer of their own.
            for shared in ('HeaderIsShared', 'FooterIsShared', 'FirstIsShared'):
                setattr(style, shared, True)
            if style.HeaderIsOn and not has_content(style.HeaderText):
                style.HeaderIsOn = False
            if style.HeaderIsOn:
                # Like the footer, a header lives inside its margin: 12 mm, the box, then 4 mm.
                style.TopMargin = 1200
                style.HeaderBodyDistance = 400
            add_branding(style)

    # Boxes drawn behind a title for decoration. One that holds text stays.
    page = document.DrawPage
    shapes = [page.getByIndex(index) for index in range(page.getCount())]
    for shape in shapes:
        try:
            if shape.ShapeType in ('com.sun.star.drawing.CustomShape', 'com.sun.star.drawing.RectangleShape') \
                    and not shape.getString().strip():
                page.remove(shape)
        except Exception:  # noqa: BLE001 - a shape that went with its group
            pass

    # Empty paragraphs were the spacing. Paragraph margins replace them. One that carries a
    # page break hands it to the paragraph after it.
    body = []
    elements = document.Text.createEnumeration()
    while elements.hasMoreElements():
        body.append(elements.nextElement())
    removed = 0
    for index, element in enumerate(body[:-1]):
        if element is None or not element.supportsService('com.sun.star.text.Paragraph') or element.getString().strip():
            continue
        if element.createContentEnumeration('com.sun.star.text.TextContent').hasMoreElements():
            # It anchors a picture or a frame, so it stays; where empties are shrunk, so is it.
            if shrink_empty:
                element.CharHeight = 1.0
                element.ParaTopMargin = 0
                element.ParaBottomMargin = 0
            continue
        following = body[index + 1]
        before = next((item for item in reversed(body[:index]) if item is not None), None)
        if before is not None and before.supportsService('com.sun.star.text.TextTable') \
                and following.supportsService('com.sun.star.text.TextTable'):
            # Two tables with nothing between them are saved as one.
            element.CharHeight = 4.0
            element.ParaTopMargin = 0
            element.ParaBottomMargin = 0
            continue
        if shrink_empty:
            # Where removing them breaks the file (LibreOffice then fails to save one original,
            # for no reason it gives): left in place at 1 pt, where they take no room.
            element.CharHeight = 1.0
            element.ParaTopMargin = 0
            element.ParaBottomMargin = 0
            continue
        if element.PageDescName:
            # It switches the page style, to landscape and back: what follows takes that over,
            # and where it cannot, the paragraph stays.
            try:
                following.PageDescName = element.PageDescName
            except Exception:  # noqa: BLE001
                continue
        elif element.BreakType != NO_BREAK and following.supportsService('com.sun.star.text.Paragraph'):
            following.BreakType = element.BreakType
        document.Text.removeTextContent(element)
        body[index] = None
        removed += 1

    body = [item for item in body if item is not None]
    previous = None
    for element in [item for item in _elements(document.Text)]:
        if element.supportsService('com.sun.star.text.TextTable'):
            # A short table moves to the next page whole, with the paragraph that introduces it.
            element.RepeatHeadline = 'Once' not in element.Name
            element.HoriOrient = FULL_WIDTH
            # Up to a dozen rows; a longer one kept whole leaves most of a page empty before it.
            if element.getRows().getCount() <= 12 and not element.Name.startswith(f'{DRAWN}Split'):
                element.Split = False
            element.TopMargin = round(6 * POINT)
            element.BottomMargin = round(6 * POINT)
            if not element.Name.startswith(DRAWN):
                # Text that touches the rules of its cell: some originals have no padding at all.
                for cell_name in element.getCellNames():
                    cell = element.getCellByName(cell_name)
                    for side, least in (('Left', 80), ('Right', 80), ('Top', 30), ('Bottom', 30)):
                        if getattr(cell, f'{side}BorderDistance') < least:
                            setattr(cell, f'{side}BorderDistance', least)
            if previous is not None:
                previous.ParaKeepTogether = True
        previous = element if element.supportsService('com.sun.star.text.Paragraph') else None

    normalise_characters(document)
    # A list label takes its colour from a character style, out of a cursor's reach.
    character_styles = document.StyleFamilies.getByName('CharacterStyles')
    for name in character_styles.getElementNames():
        character_styles.getByName(name).setPropertyToDefault('CharColor')

    # A list of one item is not a list: the lone "1." in front of it goes.
    items = {}
    for paragraph, _ in all_paragraphs(document):
        if paragraph.NumberingIsNumber and paragraph.ListLabelString:
            items.setdefault(paragraph.ListId, []).append(paragraph)
    for listed in items.values():
        if len(listed) == 1 and not listed[0].ListLabelString.startswith('Art.'):
            listed[0].NumberingIsNumber = False
            listed[0].ParaLeftMargin = 0
            listed[0].ParaFirstLineIndent = 0

    # What the document opens with, past loop tags and page breaks: a page's first line.
    opening = next((element for element in _elements(document.Text)
                    if not element.supportsService('com.sun.star.text.Paragraph')
                    or element.getString().strip() not in ('', PAGE_BREAK_MARKER)
                    and not LOOP_TAGS_ONLY.fullmatch(element.getString().strip())), None)
    seen_title = False
    after_question = False
    under_number = False
    letter_tier = None
    for paragraph, in_table in all_paragraphs(document):
        text = paragraph.getString().strip()
        if not in_table and after_question and paragraph.NumberingIsNumber and paragraph.ListLabelString:
            # Each question's answers start again from a): the originals run one list through
            # the whole test, so the specimen's answers read d), e), f).
            paragraph.ParaIsNumberingRestart = True
            paragraph.NumberingStartValue = 1
        if not in_table:
            after_question = False
        # Again on the paragraph: its end mark keeps formatting of its own, out of a cursor's
        # reach, and that is where a stray language or size survives.
        paragraph.CharFontName = FONT
        if is_bullet(paragraph) and list_level(paragraph).get('BulletChar') in TEXT_BULLETS \
                and paragraph.NumberingStyleName != DASHES:
            # The originals ask for Times New Roman, which the PDFs print in a serif face.
            font = list_level(paragraph)['BulletFont']
            font.Name = FONT
            changes = {'BulletFont': font, 'BulletFontName': FONT}
            if list_level(paragraph)['BulletChar'] == '-':
                changes['BulletChar'] = '–'
            set_list_level(paragraph, changes)
        if not in_table:
            # In a table the size went on with the rest of the characters: a wide one is smaller.
            paragraph.CharHeight = BODY_SIZE
        paragraph.CharLocale = ROMANIAN
        paragraph.CharColor = -1
        paragraph.ParaWidows = 2
        paragraph.ParaOrphans = 2
        try:
            # What the paragraph's end mark was formatted with, kept apart from the paragraph's
            # own attributes: a font and a language nothing else reaches.
            paragraph.setPropertyToDefault('ListAutoFormat')
        except Exception:  # noqa: BLE001 - older LibreOffice has no such property
            pass
        for name in ('LeftBorder', 'RightBorder', 'TopBorder', 'BottomBorder', 'ParaShadowFormat',
                     'ParaBackColor', 'ParaBackTransparent'):
            paragraph.setPropertyToDefault(name)
        if in_table:
            paragraph.ParaTopMargin = 0
            paragraph.ParaBottomMargin = 0
            if paragraph.ParaAdjust in JUSTIFIED:
                paragraph.ParaAdjust = LEFT
            if TYPED_DASH.match(text) and paragraph.ParaAdjust == ADJUSTED_LEFT and not paragraph.NumberingIsNumber:
                hang_typed_dash(paragraph, CELL_HANG)
            continue

        paragraph.ParaTopMargin = 0
        paragraph.ParaBottomMargin = round(6 * POINT)
        # Running text and list items are left-aligned, never justified: without hyphenation a
        # justified line opens uneven gaps between words. Titles, headings and the signature
        # block centre below.
        paragraph.ParaAdjust = LEFT
        if not (paragraph.NumberingIsNumber and paragraph.ListLabelString) or paragraph.ListLabelString.startswith('Art.'):
            under_number = False
            letter_tier = None
        listed = paragraph.NumberingIsNumber and paragraph.NumberingRules is not None and (
            paragraph.ListLabelString or paragraph.ParaLeftMargin
            or any(item.Name == 'IndentAt' and item.Value for item in
                   paragraph.NumberingRules.getByIndex(paragraph.NumberingLevel)))
        if listed and paragraph.ListLabelString.startswith('Art.'):
            # An article gets air above it; what is listed under it sits close together.
            paragraph.ParaTopMargin = round(6 * POINT)
            paragraph.ParaBottomMargin = round(3 * POINT)
        elif listed:
            snap_list_indent(paragraph)
            paragraph.ParaBottomMargin = round(2 * POINT)
            label = paragraph.ListLabelString
            if re.fullmatch(r'\d+[.)]', label):
                under_number = True
                letter_tier = None
            elif re.fullmatch(r'[a-z][.)]', label):
                # Letters under a numbered point: one tier in, which the originals leave flush
                # with the numbers. On the paragraph, because both may share one list.
                letter_tier = 1 if under_number else 0
                if under_number:
                    # In the list's definition, not on the paragraph: an indent laid over a list
                    # leaves its tab behind the label, which then touches the text.
                    snap_list_indent(paragraph, LIST_TIERS[1])
            elif letter_tier is not None and not re.search(r'[\w]', label):
                # Dashes under a letter: one tier further in.
                paragraph.ParaLeftMargin = LIST_TIERS[letter_tier + 1]
                paragraph.ParaFirstLineIndent = LIST_HANG
        elif paragraph.ParaLeftMargin and TYPED_DASH.match(text):
            hang_typed_dash(paragraph)
            paragraph.ParaBottomMargin = round(2 * POINT)
        elif paragraph.ParaLeftMargin:
            # A note inside a list: "(Preluare din H.G. 1425/2006 – Art. 98)".
            paragraph.ParaBottomMargin = round(2 * POINT)
        else:
            paragraph.ParaFirstLineIndent = 0

        if matches(text, rules['title']):
            paragraph.CharHeight = TITLE_SIZE
            paragraph.CharWeight = 150
            paragraph.ParaAdjust = CENTER
            paragraph.ParaBottomMargin = round(rules['titleBelow'] * POINT) if 'titleBelow' in rules \
                else 0 if rules['subtitle'] else round(12 * POINT)
            paragraph.ParaKeepTogether = True
            if seen_title and rules.get('titleOpensPart'):
                # A second title opens a second part: the specimen of a test.
                paragraph.BreakType = PAGE_BEFORE
            seen_title = True
        elif matches(text, rules.get('questions', [])) and not listed:
            paragraph.CharWeight = 150
            paragraph.ParaTopMargin = round(6 * POINT)
            paragraph.ParaBottomMargin = round(2 * POINT)
            paragraph.ParaKeepTogether = True
            after_question = True
            continue
        elif matches(text, rules.get('answers', [])) and not listed:
            paragraph.ParaLeftMargin = LIST_TIERS[0]
            paragraph.ParaFirstLineIndent = LIST_HANG
            paragraph.ParaBottomMargin = round(2 * POINT)
            paragraph.setPropertyToDefault('ParaTabStops')
            label = paragraph.getText().createTextCursorByRange(paragraph.getStart())
            label.goRight(len(typed_label(text)), True)
            label.CharWeight = 150
        elif matches(text, subheadings):
            paragraph.CharWeight = 150
            paragraph.ParaTopMargin = round(12 * POINT)
            paragraph.ParaKeepTogether = True
        elif matches(text, rules['subtitle']):
            paragraph.ParaAdjust = CENTER
            paragraph.ParaBottomMargin = round(rules.get('subtitleBelow', 12) * POINT)
        elif matches(text, rules['headings']):
            paragraph.CharWeight = 150
            paragraph.ParaAdjust = CENTER
            paragraph.ParaTopMargin = round(12 * POINT)
            paragraph.ParaKeepTogether = True
        elif text in SIGNATURE_BLOCK:
            # Centred, so a long name grows both ways instead of drifting off a column of spaces.
            position = SIGNATURE_BLOCK.index(text)
            paragraph.ParaAdjust = CENTER
            paragraph.ParaLeftMargin = 0
            paragraph.ParaRightMargin = 0
            paragraph.ParaFirstLineIndent = 0
            # A client's name that opens a page is a title block, not a signature: LibreOffice
            # drops space above it after a page break, and the first page would sit lower.
            opens = opening is not None and opening.supportsService('com.sun.star.text.Paragraph') \
                and document.Text.compareRegionStarts(opening.getStart(), paragraph.getStart()) == 0
            paragraph.ParaTopMargin = round(24 * POINT) if position == 0 and not opens else 0
            # Little room under the name, so the acknowledgement after it, kept whole, fits on
            # the signature's page more often.
            paragraph.ParaBottomMargin = [0, round(12 * POINT), round(6 * POINT)][position]
            paragraph.ParaKeepTogether = position < 2
            if position == 2:
                name = paragraph.getText().createTextCursorByRange(paragraph.getStart())
                name.gotoEndOfParagraph(True)
                name.CharWeight = 150

    # A list sits close under the paragraph that introduces it, and what follows a list starts
    # at a paragraph's distance. Loop tags leave nothing behind once merged, so the paragraphs on
    # either side of them meet.
    flow = list(_elements(document.Text))
    tags = [element.supportsService('com.sun.star.text.Paragraph')
            and LOOP_TAGS_ONLY.fullmatch(element.getString().strip()) is not None for element in flow]
    # Where the office adds a paragraph's room to the one above it rather than taking the larger.
    adds = document.createInstance('com.sun.star.text.DocumentSettings').AddParaTableSpacing

    # An article's numbered paragraphs, "(1)" with its label and "(2)" on, are a paragraph's
    # distance apart, and the last as far from the next article as a one-paragraph article is.
    for index, element in enumerate(flow):
        if tags[index] or not element.supportsService('com.sun.star.text.Paragraph') \
                or is_list_paragraph(element):
            continue
        after = next((position for position in range(index + 1, len(flow)) if not tags[position]), None)
        if after is None or not flow[after].supportsService('com.sun.star.text.Paragraph'):
            continue
        following = flow[after]
        if NUMBERED_PARAGRAPH.match(following.getString().strip()) and not is_list_paragraph(following) \
                and not (following.NumberingIsNumber and following.ListLabelString):
            element.ParaBottomMargin = round(6 * POINT)
        elif NUMBERED_PARAGRAPH.match(element.getString().strip()) \
                and following.ParaTopMargin >= round(6 * POINT):
            element.ParaBottomMargin = round(3 * POINT)

    for index, element in enumerate(flow):
        if tags[index] or not element.supportsService('com.sun.star.text.Paragraph'):
            continue
        after = next((position for position in range(index + 1, len(flow)) if not tags[position]), None)
        if after is None or not flow[after].supportsService('com.sun.star.text.Paragraph'):
            continue
        following = flow[after]
        if not is_list_paragraph(element) and is_list_paragraph(following) \
                and element.ParaBottomMargin > round(3 * POINT):
            element.ParaBottomMargin = round(3 * POINT)
        elif is_list_paragraph(element) and not is_list_paragraph(following) and following.getString().strip():
            if after > index + 1:
                # An item a loop repeats would carry the room after the list to every repetition.
                room = round(6 * POINT)
                following.ParaTopMargin = following.ParaTopMargin + room - element.ParaBottomMargin if adds \
                    else max(following.ParaTopMargin, room)
            else:
                element.ParaBottomMargin = round(6 * POINT)

    # A Word file has no space around a table: it comes from the paragraphs beside it.
    elements = list(_elements(document.Text))
    for index, element in enumerate(elements):
        if not element.supportsService('com.sun.star.text.TextTable'):
            continue
        if index and elements[index - 1].supportsService('com.sun.star.text.Paragraph'):
            before = elements[index - 1]
            if before.getString().strip():
                above = DRAWN_ABOVE.get(element.Name, 6)
                before.ParaBottomMargin = max(before.ParaBottomMargin, round(above * POINT))
                if 'Loop' in element.Name:
                    # Repeated per item, the heading comes right after the previous item's table.
                    before.ParaTopMargin = round(12 * POINT)
        if index + 1 < len(elements) and elements[index + 1].supportsService('com.sun.star.text.Paragraph'):
            after = elements[index + 1]
            if after.getString().strip():
                after.ParaTopMargin = max(after.ParaTopMargin, round(DRAWN_BELOW.get(element.Name, 6) * POINT))
            # A loop's closing tag leaves no trace when merged: the paragraph after it is what
            # follows the table, and gets the room.
            if after.getString().strip().startswith('{{/') and index + 2 < len(elements) \
                    and elements[index + 2].supportsService('com.sun.star.text.Paragraph'):
                elements[index + 2].ParaTopMargin = max(elements[index + 2].ParaTopMargin, round(12 * POINT))

    # From a heading to the table it introduces, everything moves to the next page together.
    block = []
    for element in _elements(document.Text):
        if element.supportsService('com.sun.star.text.TextTable'):
            for paragraph in block:
                paragraph.ParaKeepTogether = True
            block = []
        elif matches(element.getString().strip(), rules['headings']):
            block = [element]
        elif block:
            block.append(element)

    if shrink_empty:
        # Last, so nothing above gives them their size and spacing back.
        for element in _elements(document.Text):
            if element.supportsService('com.sun.star.text.Paragraph') and not element.getString().strip():
                cursor = document.Text.createTextCursorByRange(element.getStart())
                cursor.gotoEndOfParagraph(True)
                cursor.CharHeight = 1.0
                element.CharHeight = 1.0
                element.ParaTopMargin = 0
                element.ParaBottomMargin = 0

    # Word wants a paragraph after a closing table. Small, it cannot be what spills onto an
    # empty last page.
    last = body[-1]
    closing = [item for item in _elements(document.Text)]
    if len(closing) > 1 and closing[-2].supportsService('com.sun.star.text.Paragraph') \
            and last.supportsService('com.sun.star.text.Paragraph') and not last.getString().strip():
        # An empty last line after text, not after a table, has no reason to stay.
        document.Text.removeTextContent(last)
    elif last.supportsService('com.sun.star.text.Paragraph') and not last.getString().strip():
        last.CharHeight = 1.0
        last.ParaTopMargin = 0
        last.ParaBottomMargin = 0
    closing = list(_elements(document.Text))
    if len(closing) > 1 and closing[-1].getString().strip().startswith('{{/'):
        # Merged, loop tags leave nothing behind, and a table inside or before them would end
        # the file.
        cursor = document.Text.createTextCursorByRange(closing[-1].getEnd())
        document.Text.insertControlCharacter(cursor, PARAGRAPH_BREAK, False)
        end = list(_elements(document.Text))[-1]
        end.CharHeight = 1.0
        end.ParaTopMargin = 0
        end.ParaBottomMargin = 0
        end.ParaKeepTogether = False
    format_superscripts(document)
    return removed


def _elements(text):
    elements = text.createEnumeration()
    while elements.hasMoreElements():
        yield elements.nextElement()


# Fonts LibreOffice writes as the defaults of every file it saves. No text uses them, and a
# viewer that lacks them warns about substitutes.
OFFICE_DEFAULT_FONTS = re.compile(r'"(Liberation (Serif|Sans)|Noto (Serif|Sans)( Mono)? CJK SC|Noto Sans Devanagari)"')


def inline_drawing(match):
    """A picture that floats above and below the text stands on a line of its own anyway. As
    a character it stays where it is, and the in-app editor can lay the page out."""
    anchor = match.group(0)
    if '<wp:wrapTopAndBottom' not in anchor:
        return anchor
    # Only one that already sits at the left of its column, or it would jump there.
    horizontal = re.search(r'<wp:positionH\b.*?</wp:positionH>', anchor, flags=re.S).group(0)
    offset = re.search(r'<wp:posOffset>(-?\d+)</wp:posOffset>', horizontal)
    if not offset or abs(int(offset.group(1))) > 360000:  # 10 mm, in EMU
        return anchor
    extent = re.search(r'<wp:extent [^>]*/>', anchor).group(0)
    rest = anchor[anchor.index('<wp:docPr'):].replace('</wp:anchor>', '</wp:inline>')
    return f'<wp:inline distT="0" distB="0" distL="0" distR="0">{extent}<wp:effectExtent l="0" t="0" r="0" b="0"/>{rest}'


# A heading, the paragraph that introduces a table, and a loop tag between them that disappears
# once merged. A longer run kept together moves to the next page whole: the import kept
# everything from a heading to its table, and left pages two thirds empty before a long one.
KEEP_CHAIN = 3
# A longer run of short lines takes little room and stays whole: a staff category's heading
# and the lines naming its place, posts and trainer, with the table they introduce. In
# characters of the template's text, merge tags left out.
KEEP_CHAIN_TEXT = 400
MERGE_TAG = re.compile(r'\{\{[^}]*\}\}')

BLOCK_TAG = re.compile(r'<(/?)w:(p|tbl)\b[^>]*?(/?)>')
KEEP_NEXT = re.compile(r'<w:keepNext(?: w:val="(\w+)")?/>')
KEEP_NEXT_OFF = '<w:keepNext w:val="false"/>'
KEEP_NEXT_ON = '<w:keepNext/>'
LOOP_TAG_OR_NOTHING = re.compile(r'(\{\{[#/^][^}]*\}\})?')
CHAPTER = re.compile(r'(sub)?capitolul\b', re.I)
TYPED_LIST_ITEM = re.compile(r'([a-z]\)|\d{1,2}[.)]\s|[-–•]\s)')


def keeps_next(properties):
    """True or False where `properties` say so, None where they leave it to the style."""
    match = KEEP_NEXT.search(properties)
    return None if match is None else match.group(1) not in ('false', '0', 'off')


def styles_keeping_next(styles):
    """The paragraph styles that keep with the next paragraph, through what they are based on,
    and the one a paragraph without a style takes."""
    definitions, default = {}, None
    for match in re.finditer(r'<w:style\b([^>]*)>(.*?)</w:style>', styles, flags=re.S):
        attributes, body = match.groups()
        if 'w:type="paragraph"' not in attributes:
            continue
        name = re.search(r'w:styleId="([^"]+)"', attributes).group(1)
        based_on = re.search(r'<w:basedOn w:val="([^"]+)"', body)
        properties = re.search(r'<w:pPr>.*?</w:pPr>', body, flags=re.S)
        definitions[name] = (based_on and based_on.group(1),
                             keeps_next(properties.group(0)) if properties else None)
        if re.search(r'w:default="(1|true)"', attributes):
            default = name
    defaults = re.search(r'<w:pPrDefault>.*?</w:pPrDefault>', styles, flags=re.S)

    def resolve(name, seen=()):
        if name not in definitions or name in seen:
            return bool(defaults and keeps_next(defaults.group(0)))
        based_on, own = definitions[name]
        if own is not None:
            return own
        return resolve(based_on, seen + (name,)) if based_on else resolve(None)

    return {name for name in definitions if resolve(name)}, default


def body_blocks(xml):
    """The top-level paragraphs and tables of a part, as (kind, start, end). A paragraph inside
    a table or a text box belongs to the block around it."""
    depth, start, kind = 0, 0, None
    for match in BLOCK_TAG.finditer(xml):
        closing, name, empty = match.groups()
        if empty:
            if depth == 0:
                yield name, match.start(), match.end()
        elif closing:
            depth -= 1
            if depth == 0:
                yield kind, start, match.end()
        else:
            if depth == 0:
                start, kind = match.start(), name
            depth += 1


def own_properties(paragraph):
    """A paragraph's own `w:pPr`, not one of a text box inside it, or ''."""
    match = re.match(r'<w:p\b[^>]*>\s*(<w:pPr>.*?</w:pPr>)', paragraph, flags=re.S)
    return match.group(1) if match else ''


def set_keep_next(paragraph, element):
    properties = own_properties(paragraph)
    if paragraph.endswith('/>') and '</w:p>' not in paragraph:
        return f'{paragraph[:-2]}><w:pPr>{element}</w:pPr></w:p>'
    if not properties:
        opening = re.match(r'<w:p\b[^>]*>', paragraph).group(0)
        return f'{opening}<w:pPr>{element}</w:pPr>{paragraph[len(opening):]}'
    if KEEP_NEXT.search(properties):
        changed = KEEP_NEXT.sub(element, properties, count=1)
    else:
        # Second in the schema's order, after the style.
        style = re.match(r'<w:pPr>(<w:pStyle\b[^>]*/>)?', properties)
        changed = properties[:style.end()] + element + properties[style.end():]
    return paragraph.replace(properties, changed, 1)


def paragraph_keeps_next(paragraph, keeping, default):
    """Counts what the paragraph says and, where it says nothing, what its style says: the
    Heading styles of the imported files keep every article with the next one."""
    properties = own_properties(paragraph)
    own = keeps_next(properties)
    style = re.search(r'<w:pStyle w:val="([^"]+)"', properties)
    return own if own is not None else (style.group(1) if style else default) in keeping


def paragraph_text(paragraph):
    return ''.join(re.findall(r'<w:t\b[^>]*>([^<]*)</w:t>', paragraph)).strip()


def is_list_item(paragraph):
    # The originals typed many of their lists' letters and dashes by hand.
    return '<w:numPr>' in own_properties(paragraph) or TYPED_LIST_ITEM.match(paragraph_text(paragraph)) is not None


def keep_lead_ins(xml, styles, ssm_style=False):
    """A line that introduces a list ("Tipuri de pansamente:") keeps with the list's first item.
    In the occupational safety set it looks through the loop tags that stand between them, which
    the merge removes, and reads a dash typed with a tab ("–⇥") or an alineat ("(1) …") as an item."""
    keeping, default = styles_keeping_next(styles)
    blocks = list(body_blocks(xml))
    lead_ins = []
    for index, (kind, start, end) in enumerate(blocks):
        if kind != 'p' or not paragraph_text(xml[start:end]).endswith(':') \
                or paragraph_keeps_next(xml[start:end], keeping, default):
            continue
        following = blocks[index + 1:]
        if ssm_style:
            following = [block for block in following
                         if not (block[0] == 'p' and LOOP_TAGS_ONLY.fullmatch(paragraph_text(xml[block[1]:block[2]])))]
        if not following or following[0][0] != 'p':
            continue
        item = xml[following[0][1]:following[0][2]]
        if is_list_item(item) or ssm_style and (TYPED_DASH.match(spoken_text(item).lstrip())
                                                or re.match(r'\(\d{1,3}\)\s', paragraph_text(item))):
            lead_ins.append((start, end))
    for start, end in reversed(lead_ins):
        xml = xml[:start] + set_keep_next(xml[start:end], KEEP_NEXT_ON) + xml[end:]
    return xml


def cap_keep_chains(xml, styles):
    keeping, default = styles_keeping_next(styles)
    run, cuts = [], []

    def close():
        said = [paragraph_text(xml[start:end]) for start, end in run]
        if len(run) > KEEP_CHAIN and sum(len(MERGE_TAG.sub('', text)) for text in said) > KEEP_CHAIN_TEXT:
            kept = [False] * len(run)

            def keep(index):
                left = next((count for count in range(index) if not kept[index - 1 - count]), index)
                after = len(run) - 1 - index
                right = next((count for count in range(after) if not kept[index + 1 + count]), after)
                if kept[index] or left + 1 + right > KEEP_CHAIN:
                    return
                kept[index] = True
                # It takes no room, and the keep reaches the paragraph after it only through it.
                if index < len(run) - 1 and LOOP_TAG_OR_NOTHING.fullmatch(said[index + 1]):
                    keep(index + 1)

            # Cut down to its last three, the run left a chapter heading, a line that introduces
            # a list ("Dacă victima prezintă:") or the article that opens it ("(1) Mijloacele de
            # semnalizare rutieră sunt") alone at the foot of a page.
            last = len(run) - 1
            for index in [index for index, text in enumerate(said) if text.endswith(':') or CHAPTER.match(text)] \
                    + [0, last, last - 1, last - 2, 1]:
                keep(index)
            cuts.extend(span for span, keeps in zip(run, kept) if not keeps)
        run.clear()

    for kind, start, end in body_blocks(xml):
        if kind == 'p' and paragraph_keeps_next(xml[start:end], keeping, default):
            run.append((start, end))
        else:
            close()
    close()
    for start, end in reversed(cuts):
        xml = xml[:start] + set_keep_next(xml[start:end], KEEP_NEXT_OFF) + xml[end:]
    return xml


RUN_PROPERTIES = R_PR_ORDER
BRANDING_RUN = {
    'color': f'<w:color w:val="{BRANDING_COLOR:06X}"/>',
    'sz': f'<w:sz w:val="{round(BRANDING_SIZE * 2)}"/>',
    'szCs': f'<w:szCs w:val="{round(BRANDING_SIZE * 2)}"/>',
}


def set_run_property(properties, name, element):
    """Writes one child of a `w:rPr`, where the schema orders it: Word refuses a file whose
    run properties are out of order."""
    existing = re.compile(rf'<w:{name}\b[^>]*/>')
    if existing.search(properties):
        return existing.sub(element, properties, count=1)
    rank = RUN_PROPERTIES.index(name)
    for child in re.finditer(r'<w:(\w+)\b', properties):
        if child.group(1) in RUN_PROPERTIES and RUN_PROPERTIES.index(child.group(1)) > rank:
            return properties[:child.start()] + element + properties[child.start():]
    return properties + element


def style_branding_properties(match):
    inner = match.group(1)
    for name, element in BRANDING_RUN.items():
        inner = set_run_property(inner, name, element)
    return f'<w:rPr>{inner}</w:rPr>'


def style_branding_run(match):
    run = match.group(0)
    if '<w:rPr>' in run:
        return re.sub(r'<w:rPr>(.*?)</w:rPr>', style_branding_properties, run, count=1, flags=re.S)
    opening = re.match(r'<w:r\b[^>]*>', run).group(0)
    return f'{opening}<w:rPr>{"".join(BRANDING_RUN.values())}</w:rPr>{run[len(opening):]}'


def style_branding(xml):
    """The branding line is set small and grey; the import's pass over every character of a
    footer sets it back to the footer's size and to no colour."""
    def paragraph(match):
        text = ''.join(re.findall(r'<w:t\b[^>]*>([^<]*)</w:t>', match.group(0)))
        if '{{#branding}}' not in text:
            return match.group(0)
        styled = re.sub(r'<w:pPr>.*?</w:pPr>',
                        lambda mark: re.sub(r'<w:rPr>(.*?)</w:rPr>', style_branding_properties,
                                            mark.group(0), flags=re.S),
                        match.group(0), count=1, flags=re.S)
        return re.sub(r'<w:r\b[^>]*>(?:(?!</w:r>).)*</w:r>', style_branding_run, styled, flags=re.S)
    return re.sub(r'<w:p(?:\s[^>]*)?(?<!/)>(?:(?!</w:p>).)*</w:p>', paragraph, xml, flags=re.S)


PARAGRAPH = re.compile(r'<w:p(?:\s[^>]*)?(?<!/)>(?:(?!</w:p>).)*</w:p>', re.S)
TEXT_RUN = re.compile(r'<w:r\b[^>]*>(?:(?!</w:r>).)*?<w:t\b[^>]*>[^<]+</w:t>', re.S)
SIZE = re.compile(r'<w:sz w:val="(\d+)"/>')
COMPLEX_SIZE = re.compile(r'<w:szCs w:val="(\d+)"/>')
BOLD_ON = re.compile(r'<w:b(?: w:val="(?:true|1|on)")?/>')
LEVEL = re.compile(r'<w:lvl w:ilvl="(\d)"[^>]*>.*?</w:lvl>', re.S)
DASH_BULLETS = ('-', '–')
WIDE_HANG = 567  # twips, 1 cm


def run_properties(xml):
    properties = re.search(r'<w:rPr>(.*?)</w:rPr>', xml, flags=re.S)
    return properties.group(1) if properties else None


def size_of(properties):
    size = SIZE.search(properties or '')
    return size and size.group(1)


def style_sizes(styles):
    """The size a paragraph or character style gives its text, through what it is based on, as
    a function of the style's id and kind; a paragraph without a style takes the default one."""
    definitions, default = {}, None
    for match in re.finditer(r'<w:style\b([^>]*)>(.*?)</w:style>', styles, flags=re.S):
        attributes, body = match.groups()
        kind = re.search(r'w:type="(\w+)"', attributes)
        name = re.search(r'w:styleId="([^"]+)"', attributes)
        if not kind or not name:
            continue
        based_on = re.search(r'<w:basedOn w:val="([^"]+)"', body)
        definitions[(kind.group(1), name.group(1))] = (based_on and based_on.group(1), size_of(run_properties(body)))
        if kind.group(1) == 'paragraph' and re.search(r'w:default="(1|true)"', attributes):
            default = name.group(1)
    defaults = re.search(r'<w:rPrDefault>(.*?)</w:rPrDefault>', styles, flags=re.S)
    fallback = defaults and size_of(defaults.group(1))

    def resolve(kind, name, seen=()):
        if kind == 'paragraph' and name is None:
            name = default
        if (kind, name) not in definitions or name in seen:
            return fallback if kind == 'paragraph' else None
        based_on, own = definitions[(kind, name)]
        if own:
            return own
        return resolve(kind, based_on, seen + (name,)) if based_on else \
            (fallback if kind == 'paragraph' else None)

    return resolve


def with_level_properties(level, properties):
    if run_properties(level) is None:
        return level.replace('</w:lvl>', f'<w:rPr>{properties}</w:rPr></w:lvl>')
    return re.sub(r'<w:rPr>.*?</w:rPr>', lambda _: f'<w:rPr>{properties}</w:rPr>', level, count=1, flags=re.S)


def with_mark_size(paragraph, size, complex_size):
    properties = own_properties(paragraph)
    mark = re.search(r'<w:rPr>(.*?)</w:rPr>', properties, flags=re.S)
    inner = mark.group(1) if mark else ''
    inner = set_run_property(inner, 'sz', f'<w:sz w:val="{size}"/>')
    inner = set_run_property(inner, 'szCs', f'<w:szCs w:val="{complex_size}"/>')
    if mark:
        changed = properties[:mark.start()] + f'<w:rPr>{inner}</w:rPr>' + properties[mark.end():]
    else:
        # Word refuses paragraph properties out of the schema's order, which puts these last.
        tail = re.search(r'<w:sectPr\b|<w:pPrChange\b|</w:pPr>$', properties)
        changed = properties[:tail.start()] + f'<w:rPr>{inner}</w:rPr>' + properties[tail.start():]
    return paragraph.replace(properties, changed, 1)


def widen_hang(level):
    """At the body size a label of two numbers in bold ("1.1.") fills the list's 6.35 mm hang
    and touches its text: it hangs 1 cm instead, from where it stood."""
    indent = re.search(r'<w:ind\b[^>]*/>', level)
    hanging = indent and re.search(r'w:hanging="(\d+)"', indent.group(0))
    left = indent and re.search(r'w:left="(-?\d+)"', indent.group(0))
    if not hanging or not left or int(hanging.group(1)) >= WIDE_HANG:
        return level
    more = WIDE_HANG - int(hanging.group(1))
    widened = indent.group(0).replace(hanging.group(0), f'w:hanging="{WIDE_HANG}"') \
        .replace(left.group(0), f'w:left="{int(left.group(1)) + more}"')
    level = level.replace(indent.group(0), widened)
    return re.sub(r'(<w:tab w:val="num" w:pos=")(\d+)"', lambda tab: f'{tab.group(1)}{int(tab.group(2)) + more}"', level)


def size_list_labels(xml, numbering, styles):
    """Prints every list label at the size of its item's text, and a dash bullet as a plain en
    dash. Word and LibreOffice size a label by its list level, or without one by its paragraph's
    end mark, which the originals left at 9 pt under 10 pt text and the import does not reach."""
    style_size = style_sizes(styles)
    abstracts = {match.group(1): match.group(0) for match in
                 re.finditer(r'<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>.*?</w:abstractNum>', numbering, re.S)}
    nums = {match.group(1): match.group(0) for match in
            re.finditer(r'<w:num w:numId="(\d+)"[^>]*>.*?</w:num>', numbering, re.S)}

    def level_key(num_id, ilvl):
        num = nums.get(num_id)
        if num is None:
            return None
        if re.search(rf'<w:lvlOverride w:ilvl="{ilvl}">(?:(?!</w:lvlOverride>).)*?<w:lvl\b', num, re.S):
            return ('num', num_id, ilvl)
        abstract = re.search(r'<w:abstractNumId w:val="(\d+)"', num)
        return abstract and abstract.group(1) in abstracts and ('abstract', abstract.group(1), ilvl)

    def level_of(key):
        container = nums[key[1]] if key[0] == 'num' else abstracts[key[1]]
        return next((level.group(0) for level in LEVEL.finditer(container) if level.group(1) == key[2]), None)

    items = collections.defaultdict(list)
    for match in PARAGRAPH.finditer(xml):
        paragraph = match.group(0)
        properties = own_properties(paragraph)
        num_id = re.search(r'<w:numId w:val="(\d+)"', properties)
        # A paragraph that holds a text box holds other paragraphs, and a match would end inside it.
        if not num_id or re.search(r'<w:p[ >]', paragraph[4:]):
            continue
        ilvl = re.search(r'<w:ilvl w:val="(\d)"', properties)
        key = level_key(num_id.group(1), ilvl.group(1) if ilvl else '0')
        if not key or level_of(key) is None:
            continue
        style = re.search(r'<w:pStyle w:val="([^"]+)"', properties)
        paragraph_size = style_size('paragraph', style and style.group(1))
        run = TEXT_RUN.search(paragraph, paragraph.index(properties) + len(properties))
        text = run and run_properties(run.group(0))
        size = size_of(text) or paragraph_size
        complex_size = COMPLEX_SIZE.search(text or '')
        mark = run_properties(properties)
        items[key].append({
            'span': match.span(),
            'size': size if run else None,
            'complexSize': complex_size.group(1) if complex_size else size,
            'mark': size_of(mark) or paragraph_size,
            'markBold': bool(mark and BOLD_ON.search(mark)),
        })

    levels, marks = {}, []
    for key, group in items.items():
        level = original = level_of(key)
        if '<w:numFmt w:val="none"/>' in level or '<w:lvlText w:val=""/>' in level:
            continue
        properties = run_properties(level) or ''
        if '<w:numFmt w:val="bullet"/>' in level \
                and re.search(r'<w:lvlText w:val="([^"]*)"/>', level).group(1) in DASH_BULLETS:
            level = level.replace('<w:lvlText w:val="-"/>', '<w:lvlText w:val="–"/>')
            if BOLD_ON.search(properties) or ('<w:b ' not in properties and any(item['markBold'] for item in group)):
                properties = set_run_property(properties, 'b', '<w:b w:val="false"/>')
            font = re.search(r'<w:rFonts [^>]*w:ascii="([^"]+)"', properties)
            if font and font.group(1) != FONT:
                properties = set_run_property(properties, 'rFonts', f'<w:rFonts w:ascii="{FONT}" w:hAnsi="{FONT}" w:cs="{FONT}"/>')
        character = re.search(r'<w:rStyle w:val="([^"]+)"', properties)
        own = size_of(properties) or (character and style_size('character', character.group(1)))
        text_sizes = {item['size'] for item in group}
        if any(item['size'] and (own or item['mark']) != item['size'] for item in group):
            if re.search(r'<w:lvlText w:val="[^"]*%\d[^"]*%\d', level):
                level = widen_hang(level)
            if not own:
                marks += [item for item in group if item['size'] and item['mark'] != item['size']]
            elif len(text_sizes) == 1:
                properties = set_run_property(properties, 'sz', f'<w:sz w:val="{group[0]["size"]}"/>')
                properties = set_run_property(properties, 'szCs', f'<w:szCs w:val="{group[0]["complexSize"]}"/>')
            elif None not in text_sizes and size_of(properties):
                properties = COMPLEX_SIZE.sub('', SIZE.sub('', properties))
                marks += [item for item in group if item['mark'] != item['size']]
        if properties != (run_properties(level) or ''):
            level = with_level_properties(level, properties)
        if level != original:
            levels[key] = level

    for item in sorted(marks, key=lambda item: item['span'], reverse=True):
        start, end = item['span']
        xml = xml[:start] + with_mark_size(xml[start:end], item['size'], item['complexSize']) + xml[end:]

    def replace_levels(container, kind, identifier):
        return LEVEL.sub(lambda level: levels.get((kind, identifier, level.group(1)), level.group(0)), container)

    numbering = re.sub(r'<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>.*?</w:abstractNum>',
                       lambda match: replace_levels(match.group(0), 'abstract', match.group(1)), numbering, flags=re.S)
    numbering = re.sub(r'<w:num w:numId="(\d+)"[^>]*>.*?</w:num>',
                       lambda match: replace_levels(match.group(0), 'num', match.group(1)), numbering, flags=re.S)
    return xml, numbering


TEXT_WIDTH = round((21000 - MARGINS['LeftMargin'] - MARGINS['RightMargin']) * 1440 / 2540)  # twips
TOC_HANG = 1134  # twips: a wrapped entry's lines run 2 cm in, clear of its "Capitolul IV." label
TOC_NUMBER_ROOM = 567  # twips
# `\n`, no page numbers: the entries carry none, and an update of the numbers alone, which the
# in-app editor offers without it, would write them over the titles.
TOC_INSTRUCTION = r' TOC \o "1-2" \n \h \z \u '
TOC_PLACEHOLDER = (
    '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/>'
    '</w:docPartObj></w:sdtPr><w:sdtContent><w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr>'
    '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
    f'<w:r><w:instrText xml:space="preserve">{TOC_INSTRUCTION}</w:instrText></w:r>'
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>'
    '</w:p></w:sdtContent></w:sdt>')
# `end` is searched from the second entry on: a typed list may open with the first chapter's
# own title. The 3.1 and SU 2.1 annex lines are a loop of the client's annexes, issued as files
# of their own, so they stay typed under the table, without page numbers.
TABLES_OF_CONTENTS = {
    '11.1_employer_briefing': {
        'title': r'^Cuprins material informativ',
        'end': r'^Capitolul I\. ',
        'headings': [(1, r'^Capitolul [IVXLC]+\. '), (2, r'^Subcapitolul [IVXLC]+\.[IVXLC]+\. ')],
    },
    '2.1_general_training_material': {
        'title': r'^Cuprins:$',
        'end': r'^Notă:$',
        'headings': [(1, r'^Capitolul [IVXLC]+\. '), (2, r'^Subcapitolul [IVXLC]+\.[IVXLC]+\. ')],
    },
    '3.1_own_instructions': {
        'title': r'^CUPRINS IPSSM',
        'end': r'^\{\{#annexes\}\}$',
        'pageAfter': True,
        'headings': [(1, r'^Capitolul [IVXLC]+\. '), (2, r'^Subcapitolul [IVXLC]+\.[IVXLC]+\.')],
    },
    '9.1_risk_assessment': {
        'title': r'^Cuprins$',
        'end': r'^CAPITOLUL I\. ',
        'headings': [(1, r'^(?i:capitolul) [IVXLC]+\. '), (2, r'^(?i:subcapitolul) [IVXLC]+\.([IVXLC]+|\{\{roman\}\})\. '),
                     (1, r'^Anexa Nr\. \d\. '), (1, r'^(?i:bibliografie)$')],
        'joined': r'^Anexa Nr\. \d\.$',
    },
    '2.1_fire_own_instructions': {
        'title': r'^(?i:cuprins)(?: IPSU|$)',
        'end': r'^\{\{#annexes\}\}$',
        'fireInstructions': True,
        'headings': [(1, r'^Capitolul [IVXLC]+\. '), (1, r'^(?i:bibliografie)$')],
    },
}
PARAGRAPH_STYLE = re.compile(r'<w:pStyle w:val="([^"]+)"/>')


def style_definition(styles, style_id):
    return re.search(rf'<w:style\b[^>]*w:styleId="{re.escape(style_id)}"[^>]*>.*?</w:style>', styles, flags=re.S)


def with_style(paragraph, style_id):
    properties = own_properties(paragraph)
    element = f'<w:pStyle w:val="{style_id}"/>'
    if not properties:
        opening = re.match(r'<w:p\b[^>]*>', paragraph).group(0)
        return f'{opening}<w:pPr>{element}</w:pPr>{paragraph[len(opening):]}'
    changed = PARAGRAPH_STYLE.sub(element, properties, count=1) if PARAGRAPH_STYLE.search(properties) \
        else properties.replace('<w:pPr>', f'<w:pPr>{element}', 1)
    return paragraph.replace(properties, changed, 1)


def joined_with_next(paragraph, following):
    """One paragraph of the two, the second's text after a line break: "Anexa Nr. 1." over its
    title is one heading, which a table of contents can name whole."""
    runs = following[len(re.match(r'<w:p\b[^>]*>\s*(?:<w:pPr>.*?</w:pPr>)?', following, flags=re.S).group(0)):-len('</w:p>')]
    first = re.search(r'<w:rPr>.*?</w:rPr>', runs, flags=re.S)
    return f'{paragraph[:-len("</w:p>")]}<w:r>{first.group(0) if first else ""}<w:br/></w:r>{runs}</w:p>'


def heading_style(level):
    return (f'<w:style w:type="paragraph" w:styleId="Heading{level}"><w:name w:val="heading {level}"/>'
            '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>'
            f'<w:pPr><w:keepNext/><w:outlineLvl w:val="{level - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/></w:rPr></w:style>')


def contents_entry_style(level, ssm_style=False):
    left = (level - 1) * 567 + TOC_HANG
    # An entry's words stop short of the page numbers, or a long one runs into its number.
    right = f' w:right="{TOC_NUMBER_ROOM}"' if ssm_style else ''
    return (f'<w:style w:type="paragraph" w:styleId="TOC{level}"><w:name w:val="toc {level}"/>'
            '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="39"/><w:pPr>'
            f'<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="{TEXT_WIDTH}"/></w:tabs>'
            f'<w:spacing w:before="0" w:after="40"/><w:ind w:left="{left}"{right} w:hanging="{TOC_HANG}"/><w:jc w:val="left"/>'
            f'</w:pPr><w:rPr><w:rFonts w:ascii="{FONT}" w:hAnsi="{FONT}" w:cs="{FONT}"/>'
            f'<w:sz w:val="{round(BODY_SIZE * 2)}"/><w:szCs w:val="{round(BODY_SIZE * 2)}"/></w:rPr></w:style>')


def spoken_text(paragraph):
    """A paragraph's text with its line breaks and tabs as spaces, as a table of contents
    prints a heading."""
    parts = re.findall(r'<w:t\b[^>]*>([^<]*)</w:t>|<w:(?:br|tab)/>', paragraph)
    return re.sub(r'[^\S\u00a0\u202f]+', ' ', ''.join(part or ' ' for part in parts)).strip(' ')


def table_of_contents(xml, styles, spec, ssm_style=False):
    """The typed contents become a table of contents field, which the engine fills from the
    headings of the merged document. Chapter titles take the "heading N" styles; the body text
    the originals set in them ("Art. 1.", "(Preluare din …)") moves to a copy of the style under
    another name, so it keeps its look and leaves the outline, the PDF's bookmarks and the
    table. Safe to run again."""
    if 'docPartGallery w:val="Table of Contents"' not in xml:
        paragraphs = [(start, end) for kind, start, end in body_blocks(xml) if kind == 'p']
        texts = [paragraph_text(xml[start:end]) for start, end in paragraphs]
        title = next(index for index, text in enumerate(texts) if re.search(spec['title'], text))
        end = next(index for index in range(title + 2, len(texts)) if re.search(spec['end'], texts[index]))
        xml = xml[:paragraphs[title][1]] + TOC_PLACEHOLDER + xml[paragraphs[end][0]:]

    if spec.get('joined'):
        paragraphs = [(start, end) for kind, start, end in body_blocks(xml) if kind == 'p']
        for (start, end), (following, following_end) in reversed(list(zip(paragraphs, paragraphs[1:]))):
            if re.search(spec['joined'], paragraph_text(xml[start:end])):
                xml = xml[:start] + joined_with_next(xml[start:end], xml[following:following_end]) + xml[following_end:]

    xml = without_headings(xml)
    contents_end = xml.index('</w:sdt>', xml.index('docPartGallery w:val="Table of Contents"'))
    for kind, start, end in reversed(list(body_blocks(xml))):
        if kind == 'p' and start > contents_end:
            text = spoken_text(xml[start:end])
            level = next((level for level, pattern in spec['headings'] if re.search(pattern, text)), None)
            if level:
                heading = with_style(xml[start:end], f'Heading{level}')
                xml = xml[:start] + (in_sentence_case(heading) if ssm_style else heading) + xml[end:]
    if ssm_style:
        control = xml.rindex('<w:sdt>', 0, xml.index('docPartGallery w:val="Table of Contents"'))
        title_start, title_end = [(start, end) for kind, start, end in body_blocks(xml)
                                  if kind == 'p' and end <= control][-1]
        xml = xml[:title_start] + titled_contents(xml[title_start:title_end]) + xml[title_end:]
        contents_end = xml.index('</w:sdt>', xml.index('docPartGallery w:val="Table of Contents"'))
    xml, styles = paragraph_styles(xml, styles)
    fire_instructions = spec.get('fireInstructions', False)
    columns = label_columns(contents_labels(xml, contents_end), compact=fire_instructions) if ssm_style else {}
    if spec.get('pageAfter'):
        xml = contents_page(xml, contents_end, columns.get(1))
    if fire_instructions:
        xml = hung_annex_lines(xml, contents_end, columns.get(1))

    heading = house_heading_style if ssm_style else heading_style
    definitions = [('Heading1', heading(1)), ('Heading2', heading(2)),
                   ('TOC1', contents_entry_style(1, ssm_style)), ('TOC2', contents_entry_style(2, ssm_style))]
    definitions += [(column_style_id(level), column_style(level, column, TOC_NUMBER_ROOM)) for level, column in columns.items()]
    for style_id, definition in definitions:
        existing = style_definition(styles, style_id)
        styles = styles.replace(existing.group(0), definition) if existing \
            else styles.replace('</w:styles>', f'{definition}</w:styles>')
    return xml, styles


def contents_labels(xml, contents_end):
    labelled = []
    for kind, start, end in body_blocks(xml):
        if kind != 'p' or start < contents_end:
            continue
        paragraph = xml[start:end]
        level = re.search(r'<w:pStyle w:val="Heading([12])"/>', paragraph)
        if level:
            labelled.append((int(level.group(1)), spoken_text(paragraph)))
        elif ANNEX_LINE.match(spoken_text(paragraph)):
            labelled.append((1, spoken_text(paragraph)))
    return labelled


ANNEX_LINE = re.compile(r'^Anexa \{\{number\}\}\.')


def contents_page(xml, contents_end, column=None):
    """The contents on a page of their own, the first chapter on the next; the typed annex
    lines under them hang like the entries above, and in the occupational safety set their
    label is bold, as the entries' is."""
    hang = column or TOC_HANG
    edits = []
    for kind, start, end in body_blocks(xml):
        if kind != 'p' or start < contents_end:
            continue
        paragraph = xml[start:end]
        if '<w:pStyle w:val="Heading1"/>' in paragraph:
            edits.append((start, end, edit_properties(
                paragraph, 'pPr', lambda inner: put(inner, 'pageBreakBefore', '<w:pageBreakBefore/>', P_PR_ORDER))))
            break
        if not LOOP_TAGS_ONLY.fullmatch(paragraph_text(paragraph)):
            hung = re.sub(r'<w:ind\b[^>]*/>', f'<w:ind w:left="{hang}" w:hanging="{hang}"/>', paragraph, count=1)
            hung = re.sub(r'<w:tabs>.*?</w:tabs>', f'<w:tabs><w:tab w:val="left" w:pos="{hang}"/></w:tabs>',
                          hung, count=1, flags=re.S)
            if column:
                hung = bold_label(hung)
            edits.append((start, end, hung))
    for start, end, paragraph in reversed(edits):
        xml = xml[:start] + paragraph + xml[end:]
    return xml


def tabbed_annex_label(paragraph):
    said = spoken_label_text(paragraph)
    label = TYPED_ANNEX_LABEL.match(said)
    return replace_text_range(paragraph, label.end(), label.end() + 1, '\t') if label else paragraph


def spoken_label_text(paragraph):
    return ''.join(re.findall(r'<w:t\b[^>]*>([^<]*)</w:t>', paragraph)).replace('&amp;', '&')


TYPED_ANNEX_LABEL = re.compile(r'^Anexa \{\{number\}\}\.(?= )')


def hung_annex_lines(xml, contents_end, column):
    """The SU 2.1's annex lines, under its contents and in its last chapter, hung like the
    entries: the label bold, a tab and the title, its wrapped lines under the title's first word."""
    hang = column or TOC_HANG
    edits = []
    for kind, start, end in body_blocks(xml):
        if kind != 'p' or start < contents_end or not ANNEX_LINE.match(spoken_label_text(xml[start:end])):
            continue
        paragraph = tabbed_annex_label(xml[start:end])
        paragraph = edit_properties(paragraph, 'pPr', lambda inner: put(put(
            inner, 'tabs', f'<w:tabs><w:tab w:val="left" w:pos="{hang}"/></w:tabs>', P_PR_ORDER),
            'ind', f'<w:ind w:left="{hang}" w:hanging="{hang}"/>', P_PR_ORDER))
        edits.append((start, end, bold_label(paragraph)))
    for start, end, paragraph in reversed(edits):
        xml = xml[:start] + paragraph + xml[end:]
    return xml


def bold_label(paragraph):
    tab = paragraph.find('<w:tab/>')
    if tab < 0:
        return paragraph
    head = paragraph[:tab]
    for run in re.findall(r'<w:r>(?:(?!</w:r>).)*?<w:t\b.*?</w:r>', head, re.S):
        head = head.replace(run, edit_properties(run, 'rPr', lambda inner: put(
            put(inner, 'b', '<w:b/>', R_PR_ORDER), 'bCs', '<w:bCs/>', R_PR_ORDER)), 1)
    return head + paragraph[tab:]


# A paragraph holding only this marker becomes a page break of its own. A break set on a
# paragraph is saved as a break run at the end of the paragraph before it, which may be a loop
# tag's: inside a section of its own, the break can be left out for one item of a loop.
PAGE_BREAK_MARKER = '@@page-break@@'
PAGE_BREAK_PARAGRAPH = re.compile(
    rf'<w:p\b(?:(?!</w:p>).)*?<w:t\b[^>]*>{PAGE_BREAK_MARKER}</w:t>(?:(?!</w:p>).)*?</w:p>', re.S)
PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'


def sweep(path, *, word_2013=None, ssm_style=None, house_tables=None, arial=None):
    """A last pass over the saved file, for what LibreOffice's API reaches in most places and
    not in all, or not at all: a dead link that survives clearing, an empty paragraph it writes
    as justified though its own model says otherwise, a picture floating between two lines,
    its own fonts as the defaults of the styles, and list labels smaller than their text. Then
    four rules every template keeps: a line ending in ":" keeps with the list item after it,
    no run of paragraphs kept with the next longer than `KEEP_CHAIN` unless its lines are
    short, the branding line small and grey, and a bookmark nothing points to hidden from the
    editor's navigation pane (`bookmarks`); and in the documents with contents, a table
    of contents over real headings (`TABLES_OF_CONTENTS`). Both sets use Word 2013's layout,
    tables on the margins (`word_layout`), top binding for landscape pages (`landscape_binding`)
    and the house table style (`table_style`), signing spaces (`signatures`), and decisions'
    running headers and page numbers (`decision_pages`). The occupational safety set also uses
    "Conform …:" notes styled as quotations (`citation_notes`).
    Both sets use Arial as the only font (`fonts`), and every template marks its text as
    Romanian alone (`languages`). Safe to run again."""
    if word_2013 is None:
        word_2013 = lays_out_as_word_2013(path)
    file_name = os.path.basename(path)
    folder = os.path.basename(os.path.dirname(path))
    if ssm_style is None:
        ssm_style = file_name == TRAINING_SHEET or (folder not in ('fire', 'other')
                                                  and file_name not in OUTSIDE_FILES)
    if house_tables is None:
        house_tables = ssm_style or (folder == 'fire' and file_name != TRAINING_SHEET)
    fire_signing = folder == 'fire' and file_name != TRAINING_SHEET
    # The covers are laid out by their builder, which measures where the hand-over block sits.
    fire_style = fire_signing and '_cover_' not in file_name
    typeset = ssm_style or fire_style
    tables_part = house_tables_part if ssm_style else fire_tables_part
    if arial is None:
        arial = in_arial_alone(path)
    with zipfile.ZipFile(path) as archive:
        entries = [(item, archive.read(item.filename)) for item in archive.infolist()]
        styles = archive.read('word/styles.xml').decode('utf8')
        document = archive.read('word/document.xml').decode('utf8')
        house = house_tables and draws_house_tables(document)
        labelled = {}
        contents = TABLES_OF_CONTENTS.get(file_name[: -len('.docx')])
        if contents:
            if contents.get('fireInstructions'):
                document = fire_instructions_preface(document)
            document, styles = table_of_contents(document, styles, contents, typeset)
            labelled['word/document.xml'], labelled['word/styles.xml'] = document, styles
        if 'word/numbering.xml' in archive.namelist():
            labelled['word/document.xml'], labelled['word/numbering.xml'] = size_list_labels(
                document, archive.read('word/numbering.xml').decode('utf8'), styles)
        if typeset and contents and 'word/numbering.xml' in labelled:
            labelled['word/document.xml'] = articles_from_chapter_one(labelled['word/document.xml'],
                                                                      labelled['word/numbering.xml'])
        if typeset:
            document = labelled.get('word/document.xml', document)
            document, styles, numbering = typography(
                typed_lists(document) if fire_style else document, styles, labelled.get('word/numbering.xml'),
                contents is not None, file_name, fire_style)
            if fire_style:
                document, styles = fire_typography(document, styles, file_name)
            document = sized_breaks(contents_on_its_own_page(chapters_on_new_pages(
                citation_notes(document) if ssm_style else document)))
            if os.path.basename(path) == RISK_ASSESSMENT and numbering is not None:
                document, numbering = risk_assessment(document, numbering, styles)
            labelled['word/document.xml'], labelled['word/styles.xml'] = document, styles
            if numbering is not None:
                labelled['word/numbering.xml'] = numbering
        if word_2013 or ssm_style or fire_signing:
            texts = {item.filename: labelled.get(item.filename, data.decode('utf8')) for item, data in entries
                     if re.search(r'\.(xml|rels)$', item.filename)}
        if ssm_style or fire_signing:
            paged = decision_pages(texts, fire=fire_signing)
            labelled.update({name: text for name, text in paged.items() if text != texts.get(name)})
            texts.update(paged)
            known = {item.filename for item, _ in entries}
            stamp = next(item for item, _ in entries if item.filename == 'word/document.xml').date_time
            for name in paged:
                if name not in known:
                    entry = zipfile.ZipInfo(name, stamp)
                    entry.compress_type = zipfile.ZIP_DEFLATED
                    entries.append((entry, b''))
        if word_2013:
            bound = landscape_bound_on_top(texts)
            labelled.update({name: text for name, text in bound.items() if text != texts.get(name)})
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as archive:
        for item, data in entries:
            if item.filename in labelled:
                data = labelled[item.filename].encode('utf8')
            if re.fullmatch(r'word/(document|header\d*|footer\d*)\.xml', item.filename):
                xml = data.decode('utf8')
                xml = re.sub(r'<w:hyperlink\b[^>]*>(.*?)</w:hyperlink>', r'\1', xml, flags=re.S)
                xml = xml.replace('<w:jc w:val="both"/>', '<w:jc w:val="left"/>')
                xml = re.sub(r'<wp:anchor .*?</wp:anchor>', inline_drawing, xml, flags=re.S)
                # LibreOffice writes the page fields as "PAGE \* ARABIC", the default format
                # spelled out. The in-app editor evaluates a page field only when its code is
                # the bare keyword; with the switch it paints the result cached in the file, the
                # last page's number, on every page.
                xml = re.sub(r'(<w:instrText[^>]*>\s*(?:PAGE|NUMPAGES|SECTIONPAGES))\s+\\\* ARABIC\s*(?=<)', r'\1 ', xml)
                # A section that restarts its page numbers keeps the number the original had
                # there, and "Pag. X din Y" then counts wrong once the pages before it change.
                # The API's PageNumberOffset does not let go of it.
                xml = re.sub(r'(<w:pgNumType\b[^>]*?) w:start="\d+"', r'\1', xml)
                if item.filename == 'word/document.xml':
                    xml = hidden_bookmarks(xml)
                    if file_name == '7.1_event_registers.docx':
                        xml = register_rows(xml)
                    if ssm_style:
                        xml = marked_for_content_widths(signing_space(xml), file_name)
                    xml = cap_keep_chains(keep_lead_ins(xml, styles, typeset), styles)
                    xml = PAGE_BREAK_PARAGRAPH.sub(PAGE_BREAK, xml)
                elif item.filename.startswith('word/footer'):
                    xml = style_branding(xml)
                data = xml.encode('utf8')
            elif item.filename == 'word/styles.xml':
                data = OFFICE_DEFAULT_FONTS.sub(f'"{FONT}"', data.decode('utf8')).encode('utf8')
            if item.filename.endswith('.xml'):
                xml = data.decode('utf8')
                if word_2013:
                    xml = word_2013_part(item.filename, xml)
                if house_tables:
                    xml = tables_part(item.filename, xml, house, file_name)
                if fire_signing and item.filename == 'word/document.xml':
                    xml = fire_signing_space(xml)
                if arial:
                    xml = arial_part(item.filename, xml)
                xml = romanian_part(item.filename, xml)
                if ssm_style and re.fullmatch(r'word/(document|styles|numbering|header\d*|footer\d*)\.xml', item.filename):
                    xml = in_schema_order(in_schema_values(xml))
                data = xml.encode('utf8')
            archive.writestr(item, data)


ARTICLES = 'Articles'
ARTICLE_LABEL = 'ArticleLabel'
TYPED_ARTICLE = re.compile(r'^[\s\u00a0]*Art\.[\s\u00a0]*\d+[\s\u00a0]*\.[\s\u00a0]*')


def number_articles(document):
    """Article labels, typed ("Art. 3.") or numbered by a list of the original's own ("Art.3"),
    become one list, as the other decisions' are: an article deleted or added in the editor
    leaves no gap, and a label the original typed twice ("Art. 6." after "Art. 7.") is numbered
    right. Returns how many it found."""
    characters = document.StyleFamilies.getByName('CharacterStyles')
    label = document.createInstance('com.sun.star.style.CharacterStyle')
    characters.insertByName(ARTICLE_LABEL, label)
    label.CharWeight = 150
    label.CharFontName = FONT
    label.CharHeight = BODY_SIZE
    numbering = document.createInstance('com.sun.star.style.NumberingStyle')
    document.StyleFamilies.getByName('NumberingStyles').insertByName(ARTICLES, numbering)
    rules = numbering.NumberingRules
    level = {item.Name: item for item in rules.getByIndex(0)}
    for name, value in (
        ('NumberingType', 4),  # Arabic numerals
        # Not Prefix and Suffix, which this version of the office reads and then drops on export.
        ('ListFormat', 'Art. %1%.'),
        ('CharStyleName', ARTICLE_LABEL),
        ('LabelFollowedBy', 1),  # a space
        ('IndentAt', 0),
        ('FirstLineIndent', 0),
        ('ListtabStopPosition', 0),
    ):
        level[name] = prop(name, value)
    uno.invoke(rules, 'replaceByIndex',
               (0, uno.Any('[]com.sun.star.beans.PropertyValue', tuple(level.values()))))
    numbering.NumberingRules = rules
    found = 0
    for element in list(_elements(document.Text)):
        if not element.supportsService('com.sun.star.text.Paragraph'):
            continue
        typed = TYPED_ARTICLE.match(element.getString())
        listed = element.NumberingIsNumber and re.fullmatch(r'Art\.\s*\d+\.?', element.ListLabelString or '')
        if not typed and not listed:
            continue
        if typed:
            cursor = document.Text.createTextCursorByRange(element.getStart())
            cursor.goRight(len(typed.group(0)), True)
            cursor.setString('')
        element.NumberingStyleName = ARTICLES
        element.NumberingLevel = 0
        element.ParaLeftMargin = 0
        element.ParaFirstLineIndent = 0
        found += 1
    return found


def set_tiers(document, entries):
    """`tiers` puts the list items matching each `pattern` at a `tier`, where the original nests
    parallel parts differently: decision 2 of the fire-safety set sets the letters of one
    training flush with its heading and of the next one tier in. A tier belongs to a list's
    level, so items of one level sent to different tiers move to a copy of their list."""
    body = [element for element, in_table in paragraphs(document.Text) if not in_table]
    labels = [element.ListLabelString for element in body]
    listed = [element for element in body if element.NumberingIsNumber and element.NumberingRules is not None
              and (element.ListLabelString or is_bullet(element))]
    wanted = {}
    for entry in entries:
        hits = [index for index, element in enumerate(listed) if re.search(entry['pattern'], element.getString())]
        if not hits:
            raise RuntimeError(f'tiers: no list item matches {entry["pattern"]!r}')
        for index in hits:
            wanted[index] = entry['tier']
    levels = collections.defaultdict(list)
    for index, element in enumerate(listed):
        levels[(element.NumberingStyleName, element.NumberingLevel)].append(index)
    styles = document.StyleFamilies.getByName('NumberingStyles')
    for (style, level), members in levels.items():
        tiers = {wanted.get(index) for index in members}
        if tiers == {None}:
            continue
        if len(tiers) == 1:
            tier = tiers.pop()
            for index in members:
                snap_list_indent(listed[index], LIST_TIERS[tier])
            continue
        if not style:
            raise RuntimeError(f'tiers: {listed[members[0]].getString()[:40]!r} is in a list without a style')
        for tier in tiers - {None}:
            name = f'{style} tier {tier}'
            if not styles.hasByName(name):
                styles.insertByName(name, document.createInstance('com.sun.star.style.NumberingStyle'))
                source, clone = styles.getByName(style).NumberingRules, styles.getByName(name)
                rules = clone.NumberingRules
                for number in range(source.getCount()):
                    uno.invoke(rules, 'replaceByIndex', (number, uno.Any(
                        '[]com.sun.star.beans.PropertyValue', tuple(source.getByIndex(number)))))
                clone.NumberingRules = rules
            moved = [listed[index] for index in members if wanted.get(index) == tier]
            for element in moved:
                element.NumberingStyleName = name
                element.NumberingLevel = level
                snap_list_indent(element, LIST_TIERS[tier])
    changed = [(before, element.ListLabelString) for before, element in zip(labels, body)
               if before != element.ListLabelString]
    if changed:
        raise RuntimeError(f'tiers: list labels changed: {changed[:5]}')


def cut_tail(document, pattern):
    """Removes everything from the first paragraph matching `pattern` to the end of the body:
    the chapter a document no longer carries, annexed as separate files instead (ADR 012)."""
    text = document.Text
    elements = list(_elements(text))
    start = next((index for index, element in enumerate(elements)
                  if element.supportsService('com.sun.star.text.Paragraph')
                  and re.search(pattern, element.getString())), None)
    if start is None:
        raise RuntimeError(f'cut: no paragraph matches {pattern!r}')
    for element in elements[start:]:
        if element.supportsService('com.sun.star.text.TextTable'):
            element.dispose()
    cursor = text.createTextCursorByRange(elements[start].getStart())
    cursor.gotoEnd(True)
    cursor.setString('')
    return len(elements) - start


def append_paragraphs(document, items):
    """Writes paragraphs at the end of the body, into the empty paragraph a cut leaves."""
    text = document.Text
    cursor = text.createTextCursor()
    cursor.gotoEnd(False)
    first = cursor.getString() == '' and text.getString().endswith('\n') is False and \
        list(_elements(text))[-1].getString() == ''
    for item in items:
        write_paragraph(text, cursor, item['text'], bold=item.get('bold', False),
                        italic=item.get('italic', False), adjust=LEFT,
                        above=item.get('above', 0), below=item.get('below', 6),
                        keep=item.get('keep', False), first=first)
        first = False


def clear_section(document, section, marker):
    """Removes the body from the paragraph matching `from`, the first after the one matching
    `after` where there is one, up to the one matching `to`, or to the end without one, and
    leaves `marker` in a paragraph where it was, for `fill_section`. The risk assessment's
    chapters about the unit and its evaluations, and the prevention plan's tables, are
    rewritten this way around the merge context's loops (ADR 015)."""
    text = document.Text
    elements = list(_elements(text))

    def find(pattern, start):
        return next((index for index in range(start, len(elements))
                     if elements[index].supportsService('com.sun.star.text.Paragraph')
                     and re.search(pattern, elements[index].getString())), None)

    after = find(section['after'], 0) if section.get('after') else -1
    if after is None:
        raise RuntimeError(f'section: no paragraph matches {section["after"]!r}')
    start = find(section['from'], after + 1)
    if start is None:
        raise RuntimeError(f'section: no paragraph matches {section["from"]!r}')
    end = find(section['to'], start + 1) if section.get('to') else len(elements)
    if end is None:
        raise RuntimeError(f'section: no paragraph matches {section["to"]!r}')
    first, last = elements[start], elements[end - 1]

    # A frame anchored in the range would move to the paragraph left. One anchored as a
    # character goes with its text.
    for frames in (document.TextFrames, document.GraphicObjects):
        for frame in [frames.getByIndex(index) for index in range(frames.getCount())]:
            try:
                anchor = frame.getAnchor()
                inside = frame.AnchorType.value != 'AS_CHARACTER' \
                    and text.compareRegionStarts(first.getStart(), anchor.getStart()) >= 0 \
                    and text.compareRegionEnds(anchor.getEnd(), last.getEnd()) >= 0
            except Exception:  # noqa: BLE001 - anchored in a header, a frame or a table cell
                inside = False
            if inside:
                frame.dispose()
    for element in elements[start:end]:
        if element.supportsService('com.sun.star.text.TextTable'):
            element.dispose()
    elements = list(_elements(text))
    start = find(section['from'], after + 1)
    end = find(section['to'], start + 1) if section.get('to') else len(elements)
    cursor = text.createTextCursorByRange(elements[start].getStart())
    cursor.gotoRange(elements[end - 1].getEnd(), True)
    cursor.setString(marker)
    # The paragraph left keeps the list and the style of the first one removed, which every
    # paragraph written over it would inherit.
    cursor.ParaStyleName = 'Standard'
    cursor.NumberingStyleName = ''


def passage(document, first, last):
    """The body's paragraphs from the one matching `first` to the next one matching `last`."""
    elements = list(_elements(document.Text))
    start = next((index for index, element in enumerate(elements)
                  if element.supportsService('com.sun.star.text.Paragraph')
                  and re.search(first, element.getString())), None)
    if start is None:
        raise RuntimeError(f'copy: no paragraph matches {first!r}')
    end = next((index for index in range(start, len(elements))
                if elements[index].supportsService('com.sun.star.text.Paragraph')
                and re.search(last, elements[index].getString())), None)
    if end is None:
        raise RuntimeError(f'copy: no paragraph after {first!r} matches {last!r}')
    found = elements[start:end + 1]
    if any(not element.supportsService('com.sun.star.text.Paragraph') for element in found):
        raise RuntimeError(f'copy: a table lies between {first!r} and {last!r}')
    return found


def is_article(paragraph):
    return paragraph.NumberingIsNumber and \
        re.fullmatch(r'Art\.\s*\d+\.?', paragraph.ListLabelString or '') is not None


def copy_passage(desktop, document, marker, item):
    """Writes over the paragraph holding `marker` a passage of another template, from the
    paragraph matching `first` to the one matching `last`, with its formatting and lists,
    through the office's own copy and paste (ADR 019). The source is the template in
    `templates/`, never an original: the copy is of the text the other set prints. Its articles
    join this document's, which `articles` has numbered by then; the copy comes after the
    wording pass, which the source has been through and which would change it again."""
    source = desktop.loadComponentFromURL(
        uno.systemPathToFileUrl(f'{ROOT}/templates/{item["copy"]}'), '_blank', 0, (prop('Hidden', True),))
    try:
        found = passage(source, item['first'], item['last'])
        articles = [index for index, paragraph in enumerate(found) if is_article(paragraph)]
        # A list style of the same name in this document would win over the source's on paste,
        # and imported files all name theirs WWNum1, WWNum2 and so on.
        styles = source.StyleFamilies.getByName('NumberingStyles')
        for name in sorted({paragraph.NumberingStyleName for paragraph in found if paragraph.NumberingStyleName}):
            styles.getByName(name).setName(f'{name} ({item["copy"]})')
        selection = source.Text.createTextCursorByRange(found[0].getStart())
        selection.gotoRange(found[-1].getEnd(), True)
        controller = source.getCurrentController()
        controller.select(selection)
        copied = controller.getTransferable()
        flow = list(_elements(document.Text))
        position = next(index for index, element in enumerate(flow)
                        if element.supportsService('com.sun.star.text.Paragraph') and element.getString() == marker)
        target = document.Text.createTextCursorByRange(flow[position].getStart())
        target.gotoEndOfParagraph(True)
        view = document.getCurrentController()
        view.select(target)
        view.insertTransferable(copied)
        pasted = list(_elements(document.Text))[position:position + len(found)]
        if [paragraph.getString() for paragraph in pasted] != [paragraph.getString() for paragraph in found]:
            raise RuntimeError(f'copy: the passage from {item["first"]!r} was not pasted whole')
        if item.get('restyle'):
            restyle_paragraphs(pasted)
        if item.get('numbering') == 'dashes':
            flatten_lists(document, pasted, articles)
        else:
            for index in articles:
                pasted[index].NumberingStyleName = ARTICLES
                pasted[index].NumberingLevel = 0
                pasted[index].ParaLeftMargin = 0
                pasted[index].ParaFirstLineIndent = 0
        if item.get('restyle'):
            restyle_labels(document, [paragraph for index, paragraph in enumerate(pasted) if index not in articles])
    finally:
        source.close(True)


def restyle_paragraphs(pasted):
    """A copy set like the document it joins: the source's articles are in a bold heading style,
    where this document sets only their "Art. N." label bold."""
    for paragraph in pasted:
        if paragraph.ParaStyleName != 'Standard':
            paragraph.ParaStyleName = 'Standard'
        cursor = paragraph.getText().createTextCursorByRange(paragraph.getStart())
        cursor.gotoEndOfParagraph(True)
        cursor.CharWeight = 100


def restyle_labels(document, pasted):
    """List labels like the ones this document types: a bold letter or number, a plain dash, at
    the body's size. The source's take the size of their paragraph's end mark, 9 pt."""
    for paragraph in pasted:
        if not paragraph.NumberingIsNumber or paragraph.NumberingRules is None \
                or paragraph.NumberingStyleName == DASHES:
            continue
        name = label_style(document, DASH_LABEL, False) if is_bullet(paragraph) \
            else label_style(document, ITEM_LABEL, True)
        set_list_level(paragraph, {'CharStyleName': name})


def flatten_lists(document, pasted, articles):
    """A copy's articles lose their labels and its numbered items become dashes, for a copy
    inside a loop: the engine repeats a list's paragraphs under the same numbering, so the
    second workplace's posted instructions would count on from the first's. Every list of every
    copy moves to one list of dashes: a list pasted next to one the document already has from
    the same source keeps the source's numbers in its definition, which a level drawn over each
    item turns into dashes the office prints smaller and lower."""
    styles = document.StyleFamilies.getByName('NumberingStyles')
    if not styles.hasByName(DASHES):
        styles.insertByName(DASHES, document.createInstance('com.sun.star.style.NumberingStyle'))
        style = styles.getByName(DASHES)
        rules = style.NumberingRules
        level = {entry.Name: entry for entry in rules.getByIndex(0)}
        font = uno.createUnoStruct('com.sun.star.awt.FontDescriptor')
        font.Name = FONT
        for key, value in (('NumberingType', BULLET), ('BulletChar', '–'), ('BulletFont', font),
                           ('BulletFontName', FONT), ('Prefix', ''), ('Suffix', ''), ('ListFormat', ''),
                           ('CharStyleName', label_style(document, DASH_LABEL, False)),
                           ('IndentAt', LIST_TIERS[0]), ('FirstLineIndent', LIST_HANG),
                           ('ListtabStopPosition', LIST_TIERS[0])):
            level[key] = prop(key, value)
        uno.invoke(rules, 'replaceByIndex',
                   (0, uno.Any('[]com.sun.star.beans.PropertyValue', tuple(level.values()))))
        style.NumberingRules = rules
    for index, paragraph in enumerate(pasted):
        if index in articles or not paragraph.NumberingIsNumber or not paragraph.NumberingStyleName:
            continue
        if paragraph.NumberingLevel:
            raise RuntimeError(f'copy: {paragraph.getString()[:40]!r} is nested, which a list of dashes cannot show')
        paragraph.NumberingStyleName = DASHES
        # A pasted list stays in the list it had in the source until told otherwise.
        paragraph.ListId = styles.getByName(DASHES).NumberingRules.DefaultListId
        paragraph.ParaIsNumberingRestart = False
    for index in articles:
        pasted[index].NumberingStyleName = ''
        pasted[index].NumberingIsNumber = False
        pasted[index].ParaLeftMargin = 0
        pasted[index].ParaFirstLineIndent = 0


def fill_section(document, marker, content):
    """Writes `content` over the paragraph holding `marker`: paragraphs as `append` writes
    them, with `indent`, `pageBefore` and `pageAfter`, tables drawn from a definition with
    `rows` ({"table": …}), and a marker for each passage of another template
    ({"copy": …, "first", "last"}), which `copy_passage` writes later. Returns the markers with
    their passages."""
    text = document.Text
    holder = next(element for element in _elements(text)
                  if element.supportsService('com.sun.star.text.Paragraph') and element.getString() == marker)
    cursor = text.createTextCursorByRange(holder.getStart())
    cursor.gotoEndOfParagraph(True)
    cursor.setString('')
    tables = []
    copies = []
    for index, item in enumerate(content):
        if 'copy' in item:
            copies.append((f'{marker} copy {index}', item))
            write_paragraph(text, cursor, copies[-1][0], adjust=LEFT, below=0, first=index == 0)
            cursor.ParaLeftMargin = 0
            cursor.BreakType = NO_BREAK
            continue
        if 'table' in item:
            tables.append((f'{marker} table {index}', item['table']))
            write_paragraph(text, cursor, tables[-1][0], adjust=LEFT, below=0, first=index == 0)
            cursor.ParaLeftMargin = 0
            cursor.BreakType = NO_BREAK
            continue
        write_paragraph(text, cursor, item['text'], bold=item.get('bold', False),
                        italic=item.get('italic', False), adjust=LEFT,
                        above=item.get('above', 0), below=item.get('below', 6),
                        keep=item.get('keep', False), first=index == 0)
        cursor.ParaLeftMargin = item.get('indent', 0)
        cursor.BreakType = PAGE_BEFORE if item.get('pageBefore') else \
            PAGE_AFTER if item.get('pageAfter') else NO_BREAK

    for table_marker, definition in tables:
        anchor = next(element for element in _elements(text)
                      if element.supportsService('com.sun.star.text.Paragraph')
                      and element.getString() == table_marker)
        rebuild_table(document, definition, following=anchor)
        set_text(anchor, '')
        flow = list(_elements(text))
        position = next(index for index, element in enumerate(flow)
                        if element.supportsService('com.sun.star.text.Paragraph')
                        and text.compareRegionStarts(element.getStart(), anchor.getStart()) == 0)
        # The paragraph stays only between two tables, which Word would otherwise save as one;
        # the next table may still be its marker, drawn on the next round.
        following = flow[position + 1] if position + 1 < len(flow) else None
        if following is not None and following.supportsService('com.sun.star.text.Paragraph') \
                and not following.getString().startswith(f'{marker} table '):
            text.removeTextContent(anchor)

    return copies


def reloaded(desktop, document, name):
    """The same document, through a file and back. After a long range is removed, charts and
    formulas among it, LibreOffice fails to save the file once the document grows past where
    that range was, and says nothing more; a round trip drops whatever it kept."""
    path = f'/tmp/{name}.reloaded.docx'
    document.storeToURL(uno.systemPathToFileUrl(path), (prop('FilterName', 'MS Word 2007 XML'),))
    document.close(True)
    return desktop.loadComponentFromURL(uno.systemPathToFileUrl(path), '_blank', 0, (prop('Hidden', True),))


def clear_properties(document):
    """The author, company and title the original was saved with: the provider's staff and
    whoever wrote the file before them."""
    properties = document.DocumentProperties
    for name in ('Author', 'ModifiedBy', 'Title', 'Subject', 'Description', 'Generator'):
        setattr(properties, name, '')
    properties.Keywords = ()
    properties.Language = ROMANIAN
    custom = properties.getUserDefinedProperties()
    for item in custom.getPropertySetInfo().getProperties():
        custom.removeProperty(item.Name)


def draw_landscape(document):
    style = document.StyleFamilies.getByName('PageStyles').getByName(
        next(_elements(document.Text)).PageStyleName)
    style.IsLandscape = True
    style.Width, style.Height = 29700, 21000


def record_copies(registry, template, copies):
    """Lists in `copied-passages.json`, beside the templates, what each template copied from
    another, so the engine's tests can hold the copies to their source once the specs, which
    live outside the repository, are gone."""
    entries = []
    if os.path.exists(registry):
        with open(registry, encoding='utf8') as file:
            entries = json.load(file)['passages']
    entries = [entry for entry in entries if entry['template'] != template] + [
        {'template': template, 'from': item['copy'], 'first': item['first'], 'last': item['last']}
        for item in copies]
    entries.sort(key=lambda entry: entry['template'])
    with open(registry, 'w', encoding='utf8') as file:
        json.dump({'passages': entries}, file, ensure_ascii=False, indent=2)
        file.write('\n')


def import_template(desktop, spec_path, wording, output, registry, template):
    with open(spec_path, encoding='utf8') as file:
        spec = json.load(file)
    name = os.path.basename(spec_path)[: -len('.spec.json')]
    folder = os.path.dirname(spec_path)
    # Without a source the document starts empty and the spec draws all of it: an original
    # laid out in text frames, which LibreOffice cannot read back as a table.
    source = uno.systemPathToFileUrl(f'{folder}/{spec["source"]}') if spec.get('source') \
        else 'private:factory/swriter'
    document = desktop.loadComponentFromURL(source, '_blank', 0, (prop('Hidden', True),))
    DRAWN_SIZES.clear()
    DRAWN_ABOVE.clear()
    DRAWN_BELOW.clear()
    try:
        problems = []
        copies = []
        if spec.get('content'):
            document.Text.setString('@@content@@')
            copies += fill_section(document, '@@content@@', spec['content'])
        if spec.get('landscape'):
            draw_landscape(document)
        for replacement in spec['replacements']:
            count = apply(document, replacement)
            if count < replacement.get('min', 1):
                label = replacement.get('find') or f'/{replacement["pattern"]}/'
                problems.append(f'{label!r} found {count} times, expected at least {replacement.get("min", 1)}')
        for moved in spec.get('levels', []):
            # A list item the original nested under the one before it by mistake.
            items = [element for element, _ in paragraphs(document.Text)
                     if element.NumberingIsNumber and re.search(moved['pattern'], element.getString())]
            if not items:
                problems.append(f'level: no list item matches {moved["pattern"]!r}')
            for item in items:
                item.NumberingLevel = moved['level']
        if spec.get('cut'):
            cut_tail(document, spec['cut'])
        if spec.get('append'):
            append_paragraphs(document, spec['append'])
        markers = [f'@@section {index}@@' for index in range(len(spec.get('sections', [])))]
        for section, marker in zip(spec.get('sections', []), markers):
            clear_section(document, section, marker)
        if markers:
            document = reloaded(desktop, document, name)
        for section, marker in zip(spec.get('sections', []), markers):
            copies += fill_section(document, marker, section['content'])
        if spec.get('header'):
            build_header(document, spec['header'])
        strip_spacing(document)
        if spec.get('articles') and number_articles(document) == 0:
            problems.append('no article label was found')
        parts = kind_rules(spec)
        if 'answers' in parts:
            join_typed_answers(document, parts)
        for definition in spec.get('tables', []):
            rebuild_table(document, definition)
        rules = wording_replacements(wording, document_words(document))
        fixes = sum(apply(document, replacement) for replacement in rules)
        # After the shared pass, for what its dictionary gets wrong in one document: it reads
        # every "afara" as the adverb, also in "din afara unității".
        for replacement in spec.get('corrections', []):
            count = apply(document, replacement)
            if count < replacement.get('min', 1):
                label = replacement.get('find') or f'/{replacement["pattern"]}/'
                problems.append(f'correction {label!r} found {count} times, expected at least {replacement.get("min", 1)}')
        if copies and not spec.get('articles'):
            # Without it a copied article would keep the source's list and count from 1 again.
            problems.append('a spec that copies a passage needs `articles: true`')
        else:
            for marker, item in copies:
                copy_passage(desktop, document, marker, item)
        if spec.get('source'):
            # Between two paragraphs, the larger of their rooms, as in the Word originals: the
            # ones saved from the old .doc format add the two, and their decisions sat looser.
            document.createInstance('com.sun.star.text.DocumentSettings').AddParaTableSpacing = False
        removed = typeset(document, parts, spec.get('emptyParagraphs') == 'shrink',
                          spec.get('subheadings', []))
        if spec.get('tiers'):
            set_tiers(document, spec['tiers'])
        # A table that still does not fit at the small print, by its place in the body.
        body_tables = [item for item in _elements(document.Text) if item.supportsService('com.sun.star.text.TextTable')]
        for index, size in spec.get('tableSizes', {}).items():
            for cell_name in body_tables[int(index)].getCellNames():
                cell = body_tables[int(index)].getCellByName(cell_name)
                cell.LeftBorderDistance = 50
                cell.RightBorderDistance = 50
                cursor = cell.createTextCursor()
                cursor.gotoEnd(True)
                cursor.CharHeight = size
                for paragraph, _ in paragraphs(cell):
                    paragraph.CharHeight = size
        # After the typesetting, which would flatten the room left for signatures.
        sides = None
        if isinstance(spec.get('handover'), dict):
            # The same block under other words: "Am predat", "Am primit și aprobat".
            sides = tuple((spec['handover'].get(side, list(default[0])),) + default[1:]
                          for side, default in zip(('provider', 'client'), HANDOVER))
            signer = spec['handover'].get('signer')
            if signer:
                sides = ((sides[0][0],) + PROVIDER_SIGNERS[signer], sides[1])
        if spec.get('handover') and not replace_handover(document, sides):
            problems.append('the hand-over block was not found')
        if problems:
            raise RuntimeError('; '.join(problems))
        clear_properties(document)
        os.makedirs(f'{ROOT}/{output}', exist_ok=True)
        target = f'{ROOT}/{output}/{name}.docx'
        document.storeToURL(uno.systemPathToFileUrl(target), (prop('FilterName', 'MS Word 2007 XML'),))
        sweep(target)
        record_copies(registry, template, [item for _, item in copies])
        print(f'{name}: {fixes} wording fixes, {removed} empty paragraphs removed')
    finally:
        document.close(True)


def main():
    # import_templates.py [--out DIR] [--sweep] [name ...]
    # `--out` writes next to the real templates, to try a change of style before adopting it.
    # `--sweep` only runs the last pass over the templates that exist, covers included: a
    # change to it then needs no originals and no office.
    arguments = sys.argv[1:]
    output, names, sweep_only = 'templates', [], False
    while arguments:
        argument = arguments.pop(0)
        if argument == '--out':
            output = arguments.pop(0)
        elif argument == '--sweep':
            sweep_only = True
        else:
            names.append(argument)
    if sweep_only:
        for set_folder in SET_FOLDERS:
            for path in sorted(glob.glob(os.path.join(f'{ROOT}/{output}', set_folder, '*.docx'))):
                if not names or os.path.basename(path)[: -len('.docx')] in names:
                    sweep(path)
                    print(f'{os.path.basename(path)}: swept')
        return
    specs = [(set_folder, path) for set_folder in SET_FOLDERS
             for path in sorted(glob.glob(os.path.join(f'{ROOT}/originals', set_folder, '*.spec.json')))]
    if names:
        specs = [(set_folder, path) for set_folder, path in specs
                 if os.path.basename(path)[: -len('.spec.json')] in names]
    if not specs:
        sys.exit('No specs in originals/. They live outside the repository; see docs/document-engine.md.')
    with open(f'{ROOT}/tools/import/wording.ro.json', encoding='utf8') as file:
        wording = json.load(file)

    process, desktop = start_office()
    failed = False
    try:
        for set_folder, path in specs:
            try:
                import_template(desktop, path, wording, os.path.join(output, set_folder).rstrip('/'),
                                f'{ROOT}/{output}/{COPIED_PASSAGES}',
                                os.path.join(set_folder, os.path.basename(path)[: -len('.spec.json')] + '.docx'))
            except Exception as error:  # noqa: BLE001 - report every document, then fail
                failed = True
                print(f'{os.path.basename(path)}: FAILED: {error!r}')
                traceback.print_exc()
    finally:
        try:
            desktop.terminate()
        except Exception:  # noqa: BLE001 - the office may already be gone
            pass
        process.wait(timeout=30)
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
