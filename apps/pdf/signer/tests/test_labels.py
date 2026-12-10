from io import BytesIO
from pathlib import Path

import pytest
from pyhanko.pdf_utils.reader import PdfFileReader
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas

from .fixtures import CertificateAuthority
from .test_service import b64, post, sign, unb64, validate

FIXTURES = Path(__file__).parent / 'fixtures'
# Gotenberg's conversions of the Timiș workbook with invented clients: the signature block under
# the table on page 1; its labels at the foot of page 1 with the names on page 2; the block alone
# on page 2.
ONE_CLIENT = FIXTURES / 'itm-report-timis-1-client.pdf'
SIX_CLIENTS = FIXTURES / 'itm-report-timis-6-clients.pdf'
SEVEN_CLIENTS = FIXTURES / 'itm-report-timis-7-clients.pdf'
FIELDS = [
    {
        'name': 'itm_sig_legal_representative',
        'label': 'Titularul certificatului *3)',
        'width': 170,
        'height': 40,
    },
    {
        'name': 'itm_sig_head_of_service',
        'label': 'Conducătorul serviciului extern',
        'width': 170,
        'height': 40,
    },
]
MARGIN = 36
# The Bihor workbook's: its holder's label at the left edge of the text, its names in rows taller
# than the field. On 4 clients the holder's label ends page 1 and its name starts page 2.
BIHOR_ONE_CLIENT = FIXTURES / 'itm-report-bihor-1-client.pdf'
BIHOR_FOUR_CLIENTS = FIXTURES / 'itm-report-bihor-4-clients.pdf'
BIHOR_SEVEN_CLIENTS = FIXTURES / 'itm-report-bihor-7-clients.pdf'
BIHOR_FIELDS = [
    {**FIELDS[0], 'label': 'Titularul certificatului *3)'},
    {**FIELDS[1], 'label': 'de prevenire şi protecţie *4)'},
]
BIHOR_MARGIN = 77

authority = CertificateAuthority()
holder = authority.issue('Ioana Exemplescu', account_id='0b0b0b0b-0000-4000-8000-000000000001')
head = authority.issue('Radu Probescu', account_id='0b0b0b0b-0000-4000-8000-000000000002')


def add(pdf: bytes, fields: list[dict] = FIELDS, margin: float = MARGIN, status: int = 200):
    body = {'pdf': b64(pdf), 'fields': fields, 'bottomMargin': margin}
    answer = post('/add-signature-fields', body, status)
    return unb64(answer['pdf']) if status == 200 else answer


def placed(pdf: bytes) -> dict[str, tuple[int, list[float]]]:
    reader = PdfFileReader(BytesIO(pdf))
    pages = [page.reference.idnum for page in reader.root['/Pages']['/Kids']]
    out = {}
    for reference in reader.root['/AcroForm']['/Fields']:
        field = reference.get_object()
        assert field['/FT'] == '/Sig'
        out[str(field['/T'])] = (
            pages.index(field.raw_get('/P').idnum) + 1,
            [float(value) for value in field['/Rect']],
        )
    return out


def drawn(lines: list[tuple[str, float, float]]) -> bytes:
    """A landscape page with each text at its x and baseline, in Helvetica 9."""
    output = BytesIO()
    pdf = canvas.Canvas(output, pagesize=landscape(A4))
    pdf.setFont('Helvetica', 9)
    for text, x, y in lines:
        pdf.drawString(x, y, text)
    pdf.save()
    return output.getvalue()


def sign_both(pdf: bytes) -> bytes:
    pdf = sign(pdf, holder, 'itm_sig_legal_representative', certify=True, lock_fields=[])
    return sign(pdf, head, 'itm_sig_head_of_service', lock_fields=[])


def test_the_fields_go_under_the_labels_of_a_converted_report_and_take_both_signatures():
    pdf = add(ONE_CLIENT.read_bytes())

    fields = placed(pdf)
    holder_page, holder_box = fields['itm_sig_legal_representative']
    head_page, head_box = fields['itm_sig_head_of_service']
    assert (holder_page, head_page) == (1, 1)
    # Under the labels, whose baseline is at 201 pt, and above the names, at 144 pt.
    assert holder_box[1] > 144 + 9 and holder_box[3] < 201
    assert holder_box[1:] == pytest.approx([157, 227, 197])
    assert head_box[0] > 600

    signatures = validate(sign_both(pdf), [authority.pem])
    assert [s['field'] for s in signatures] == [
        'itm_sig_legal_representative',
        'itm_sig_head_of_service',
    ]
    assert all(s['intact'] and s['trusted'] and s['modificationsPermitted'] for s in signatures)
    assert [s['certified'] for s in signatures] == [True, False]


def test_a_signature_block_alone_on_the_second_page_gets_its_fields_there():
    pdf = add(SEVEN_CLIENTS.read_bytes())

    assert {name: page for name, (page, _) in placed(pdf).items()} == {
        'itm_sig_legal_representative': 2,
        'itm_sig_head_of_service': 2,
    }
    signatures = validate(sign_both(pdf), [authority.pem])
    assert len(signatures) == 2
    assert all(s['intact'] and s['trusted'] and s['modificationsPermitted'] for s in signatures)


def test_labels_at_the_foot_of_a_page_leave_no_room_and_are_refused():
    answer = add(SIX_CLIENTS.read_bytes(), status=400)

    assert answer['error'] == 'no_room_for_signature'
    assert 'bottom margin' in answer['detail']


def test_a_field_that_would_cover_the_text_under_its_label_is_refused():
    pdf = drawn([('Titularul certificatului *3)', 100, 400), ('Ioana Exemplescu', 100, 370)])

    answer = add(pdf, FIELDS[:1], status=400)

    assert answer['error'] == 'no_room_for_signature'
    assert 'text below' in answer['detail']


def test_text_under_the_label_but_beside_the_field_leaves_it_in_place():
    pdf = drawn([('Titularul certificatului *3)', 100, 400), ('Nota', 700, 380)])

    _, box = placed(add(pdf, FIELDS[:1]))['itm_sig_legal_representative']

    assert box[1] < 380 < box[3]


def test_the_last_place_a_label_stands_is_the_one_signed_under():
    # Helvetica in reportlab has no ă, so this label keeps to ASCII.
    field = {
        'name': 'itm_sig_head_of_service',
        'label': 'Seful serviciului',
        'width': 170,
        'height': 40,
    }
    pdf = drawn([('Seful serviciului', 400, 500), ('Seful   serviciului', 400, 300)])

    _, box = placed(add(pdf, [field]))['itm_sig_head_of_service']

    assert box[3] < 300


def test_a_field_under_a_label_at_the_edge_of_the_text_keeps_off_the_page_side():
    pdf = drawn([('Titularul certificatului *3)', 30, 400), ('Seful serviciului', 760, 400)])
    field = {**FIELDS[1], 'label': 'Seful serviciului'}

    fields = placed(add(pdf, [FIELDS[0], field]))

    assert fields['itm_sig_legal_representative'][1][0] == 36
    assert fields['itm_sig_head_of_service'][1][2] == pytest.approx(landscape(A4)[0] - 36, abs=1)


def test_the_bihor_fields_go_under_both_labels_and_take_both_signatures():
    pdf = add(BIHOR_ONE_CLIENT.read_bytes(), BIHOR_FIELDS, BIHOR_MARGIN)

    fields = placed(pdf)
    assert {name: page for name, (page, _) in fields.items()} == {
        'itm_sig_legal_representative': 1,
        'itm_sig_head_of_service': 1,
    }
    assert fields['itm_sig_legal_representative'][1][0] == 36
    assert fields['itm_sig_head_of_service'][1][1] < fields['itm_sig_legal_representative'][1][1]

    signatures = validate(sign_both(pdf), [authority.pem])
    assert all(s['intact'] and s['trusted'] and s['modificationsPermitted'] for s in signatures)
    assert [s['certified'] for s in signatures] == [True, False]


def test_a_bihor_label_whose_name_went_to_the_next_page_is_refused_at_its_margin():
    answer = add(BIHOR_FOUR_CLIENTS.read_bytes(), BIHOR_FIELDS, BIHOR_MARGIN, status=400)

    assert answer['error'] == 'no_room_for_signature'
    assert 'bottom margin' in answer['detail']
    # At the page's own margin the field would fit there, and sign above nobody's name.
    assert (
        placed(add(BIHOR_FOUR_CLIENTS.read_bytes(), BIHOR_FIELDS[:1]))[
            'itm_sig_legal_representative'
        ][0]
        == 1
    )


def test_the_bihor_signatures_on_a_later_page_get_their_fields_there():
    pdf = add(BIHOR_SEVEN_CLIENTS.read_bytes(), BIHOR_FIELDS, BIHOR_MARGIN)

    assert {name: page for name, (page, _) in placed(pdf).items()} == {
        'itm_sig_legal_representative': 2,
        'itm_sig_head_of_service': 2,
    }
    signatures = validate(sign_both(pdf), [authority.pem])
    assert all(s['intact'] and s['trusted'] and s['modificationsPermitted'] for s in signatures)


def test_a_label_not_in_the_document_is_refused():
    pdf = drawn([('Semnătura', 100, 400)])

    assert add(pdf, FIELDS[:1], status=400)['error'] == 'label_not_found'


def test_a_field_that_exists_already_or_is_named_twice_is_refused():
    pdf = add(ONE_CLIENT.read_bytes())

    assert add(pdf, status=400)['error'] == 'duplicate_fields'
    assert add(ONE_CLIENT.read_bytes(), [FIELDS[0], FIELDS[0]], status=400)['error'] == (
        'duplicate_fields'
    )


def test_a_file_that_is_not_a_pdf_is_refused():
    assert add(b'not a pdf', status=400)['error'] == 'not_a_pdf'
