import re


TABLE = re.compile(r'<w:tbl>[\s\S]*?</w:tbl>')
ROW = re.compile(r'<w:tr\b[^>]*>[\s\S]*?</w:tr>')
CELL = re.compile(r'<w:tc\b[^>]*>[\s\S]*?</w:tc>')
NUMBERED = re.compile(r'<w:t>\d+\.</w:t>')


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
                updated = cell.group().replace('</w:p>', '<w:r><w:t>' + value + '</w:t></w:r></w:p>', 1)
            row = row[:cell.start()] + updated + row[cell.end():]
        layout = layout[:rows[0].start()] + row + layout[rows[-1].end():]
        xml = xml[:table.start()] + layout + xml[table.end():]
    return xml
