import re
from dataclasses import dataclass
from io import BytesIO

from pdfminer.high_level import extract_pages
from pdfminer.layout import LAParams, LTChar, LTPage, LTTextContainer, LTTextLine
from pdfminer.pdfparser import PDFSyntaxError
from pdfminer.psparser import PSException
from pyhanko.sign.fields import SigFieldSpec, append_signature_field

from .errors import SignerError
from .forms import form_fields, open_writer, written

CLEARANCE = 2
# Points, half an inch: about the narrowest side margin a printed page keeps.
SIDE_MARGIN = 36


@dataclass
class LabelledField:
    name: str
    label: str
    width: float
    height: float


@dataclass
class Box:
    x0: float
    y0: float
    x1: float
    y1: float

    def overlaps_horizontally(self, other: 'Box') -> bool:
        return self.x0 < other.x1 and other.x0 < self.x1


@dataclass
class Found:
    page: int
    label: Box
    page_box: Box
    text_below: list[Box]


def _normalized(text: str) -> str:
    return re.sub(r'\s+', ' ', text).strip()


def _lines(container) -> list[LTTextLine]:
    lines = []
    for item in container:
        if isinstance(item, LTTextLine):
            lines.append(item)
        elif isinstance(item, LTTextContainer):
            lines.extend(_lines(item))
    return lines


def _characters(line: LTTextLine) -> list[tuple[str, LTChar | None]]:
    """The line's text a character at a time, its whitespace collapsed as `_normalized` does."""
    out: list[tuple[str, LTChar | None]] = []
    for item in line:
        for character in item.get_text():
            if character.isspace():
                if out and out[-1][0] != ' ':
                    out.append((' ', None))
            else:
                out.append((character, item if isinstance(item, LTChar) else None))
    while out and out[-1][0] == ' ':
        out.pop()
    return out


def _matches(line: LTTextLine, label: str) -> list[Box]:
    characters = _characters(line)
    text = ''.join(character for character, _ in characters)
    found = []
    start = text.find(label)
    while start >= 0:
        boxes = [box for _, box in characters[start : start + len(label)] if box is not None]
        found.append(
            Box(
                min(box.x0 for box in boxes),
                min(box.y0 for box in boxes),
                max(box.x1 for box in boxes),
                max(box.y1 for box in boxes),
            )
        )
        start = text.find(label, start + 1)
    return found


def _pages(pdf: bytes) -> list[LTPage]:
    try:
        return list(extract_pages(BytesIO(pdf), laparams=LAParams()))
    except (PDFSyntaxError, PSException, ValueError) as error:
        raise SignerError('not_a_pdf', f'The file could not be read as a PDF: {error}') from error


def find_label(pages: list[LTPage], label: str) -> Found:
    """
    The last place the label is written: the signatures close the document, and the same words
    may stand in a row of the table above them.
    """
    wanted = _normalized(label)
    for index in reversed(range(len(pages))):
        page = pages[index]
        lines = _lines(page)
        matches = [(box, line) for line in lines for box in _matches(line, wanted)]
        if not matches:
            continue
        box, line = min(matches, key=lambda match: match[0].y0)
        below = [
            Box(other.x0, other.y0, other.x1, other.y1)
            for other in lines
            if other is not line and other.y1 <= box.y0
        ]
        return Found(index, box, Box(*page.bbox), below)
    raise SignerError('label_not_found', f'No "{wanted}" in the document.')


def field_box(
    found: Found, width: float, height: float, bottom_margin: float
) -> tuple[int, int, int, int]:
    """
    Centred under the label, on the label's page, but kept `SIDE_MARGIN` from the page's sides:
    under a label at the edge of the text, a centred box would reach into the margin or off the
    page. A box that would cross the bottom margin or cover text printed under the label
    is refused rather than shrunk or moved: the caller lays the document out again with the
    signatures on a page of their own.
    """
    page = found.page_box
    centre = (found.label.x0 + found.label.x1) / 2
    x0 = min(max(centre - width / 2, page.x0 + SIDE_MARGIN), page.x1 - SIDE_MARGIN - width)
    top = found.label.y0 - CLEARANCE
    box = Box(x0, top - height, x0 + width, top)
    if box.y0 < page.y0 + bottom_margin:
        raise SignerError(
            'no_room_for_signature',
            f'A field under the label on page {found.page + 1} would cross the bottom margin.',
        )
    if any(
        other.y1 + CLEARANCE > box.y0 and other.overlaps_horizontally(box)
        for other in found.text_below
    ):
        raise SignerError(
            'no_room_for_signature',
            f'A field under the label on page {found.page + 1} would cover the text below it.',
        )
    return round(box.x0), round(box.y0), round(box.x1), round(box.y1)


def add_signature_fields(pdf: bytes, fields: list[LabelledField], bottom_margin: float) -> bytes:
    names = [field.name for field in fields]
    if len(set(names)) != len(names):
        raise SignerError('duplicate_fields', 'A field is named twice.')
    writer = open_writer(pdf)
    taken = sorted(set(form_fields(writer)).intersection(names))
    if taken:
        raise SignerError('duplicate_fields', f'Fields that exist already: {", ".join(taken)}.')
    pages = _pages(pdf)
    for field in fields:
        found = find_label(pages, field.label)
        append_signature_field(
            writer,
            SigFieldSpec(
                field.name,
                on_page=found.page,
                box=field_box(found, field.width, field.height, bottom_margin),
            ),
        )
    return written(writer)
