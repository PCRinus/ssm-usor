import re


TABLE = re.compile(r'<w:tbl>[\s\S]*?</w:tbl>')
ROW = re.compile(r'<w:tr\b[^>]*>[\s\S]*?</w:tr>')
CELL = re.compile(r'<w:tc\b[^>]*>[\s\S]*?</w:tc>')
NUMBERED = re.compile(r'<w:t>\d+\.</w:t>')


WIDTHS = {
    15: [410, 1100, 1150, 720, 810, 800, 875, 880, 820, 820, 862, 700, 862, 830, 830, 862, 800, 439],
    18: [450, 1200, 1150, 850, 970, 950, 1180, 1110, 1080, 990, 1020, 990, 990, 1050, 590],
}


def set_widths(table, widths):
    grid = iter(widths)
    table = re.sub(r'<w:gridCol w:w="\d+"/>', lambda _: f'<w:gridCol w:w="{next(grid)}"/>', table)

    def row_widths(row):
        start = 0

        def cell_width(cell):
            nonlocal start
            span = re.search(r'<w:gridSpan w:val="(\d+)"/>', cell.group())
            end = start + (int(span[1]) if span else 1)
            width = sum(widths[start:end])
            start = end
            return re.sub(r'<w:tcW w:w="\d+"', f'<w:tcW w:w="{width}"', cell.group(), count=1)

        return CELL.sub(cell_width, row.group())

    return ROW.sub(row_widths, table)


def register_rows(xml):
    if '{{#eventRegisters.' in xml:
        return xml
    tables = list(TABLE.finditer(xml))
    for number, table in reversed(list(enumerate(tables, start=15))):
        layout = table.group()
        rows = [row for row in ROW.finditer(layout) if NUMBERED.search(row.group())]
        annex = f'eventRegisters.annex{number}'
        row = rows[0].group()
        cells = list(CELL.finditer(row))
        for column, cell in reversed(list(enumerate(cells))):
            if column == 0:
                value = '{{#' + annex + '}}{{$index}}.'
                updated = NUMBERED.sub('<w:t>' + value + '</w:t>', cell.group())
            else:
                value = '{{cells.' + str(column - 1) + '}}'
                if column == len(cells) - 1:
                    value += '{{/' + annex + '}}'
                updated = cell.group().replace('</w:r>', '<w:t>' + value + '</w:t></w:r>', 1)
                if number == 15 and 8 <= column <= 15:
                    updated = updated.replace('<w:w w:val="100"/>', '<w:w w:val="80"/>')
            row = row[:cell.start()] + updated + row[cell.end():]
        layout = layout[:rows[0].start()] + row + layout[rows[-1].end():]
        if number in WIDTHS:
            layout = set_widths(layout, WIDTHS[number])
        xml = xml[:table.start()] + layout + xml[table.end():]
    return xml
