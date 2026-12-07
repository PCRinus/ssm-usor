import unittest

from fire_tables import ROW_DIVIDER, separate_fire_tables
from table_style import keep_together, text_of
from test_table_style import ROW


class FireTableLayout(unittest.TestCase):
    def test_building_heading_becomes_the_repeat_band_with_a_separator_after_the_table(self):
        title = '<w:p><w:r><w:t>1.2.{{$index}}. Clădirea {{$index}}: {{place}}</w:t></w:r></w:p>'
        table = ('<w:tbl><w:tblPr></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/>'
                 '<w:gridCol w:w="4000"/></w:tblGrid>' + ROW.format('Date constructive') + '</w:tbl>')
        body = title + table
        separated = separate_fire_tables(body, '7.1')
        self.assertEqual(text_of(separated), text_of(body))
        self.assertIn('<w:gridSpan w:val="2"/></w:tcPr>' + title, separated)
        self.assertTrue(separated.endswith('</w:tbl>' + ROW_DIVIDER))
        self.assertEqual(separate_fire_tables(separated, '7.1'), separated)

    def test_the_first_and_last_two_rows_of_a_short_signed_register_can_part(self):
        rows = [ROW.format(str(index)) for index in range(6)]
        cant_split, keeps = keep_together(rows, 1, [4000], signed=True)
        self.assertTrue(all(cant_split))
        self.assertEqual(keeps, [True, True, False, False, True, False])

    def test_a_training_pause_keeps_its_neighbours(self):
        rows = [ROW.format(text) for text in ['Nr.', '1.', '2.', '3.', '4.', 'PAUZA', '5.', '6.', '7.', '8.']]
        _, keeps = keep_together(rows, 1, [4000], pauses=True)
        self.assertEqual(keeps, [True, True, False, False, True, True, False, False, True, False])
