import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PDFDocument, PDFName, PDFSignature } from 'pdf-lib';
import { findCopy, getClaimFileName, listClaimDocuments } from './claim-documents';
import {
  FormFillError,
  generateCompTimePDF,
  generateDD1351PDF,
  generateTravelClaimPackage,
} from './pdf-generator';
import { AdditionalExpense, ItineraryLeg, TravelClaimForm } from './types';

// The page fetches the blank forms from /public
globalThis.fetch = async (path) =>
  new Response(await readFile(new URL(`../../../public${path}`, import.meta.url)));

const leg = (changes: Partial<ItineraryLeg> = {}): ItineraryLeg => ({
  id: 'leg-1',
  from: { type: 'Airport', details: 'Norfolk, VA' },
  to: { type: 'Airport', details: 'San Diego, CA' },
  departureDate: '2026-11-16',
  departureTime: '17:00',
  arrivalDate: '2026-11-16',
  arrivalTime: '20:00',
  departureTimezone: 'America/New_York',
  arrivalTimezone: 'America/Los_Angeles',
  transport: { type: 'govt-ticket-flight' },
  reason: 'TDY_STATION',
  isFlight: true,
  ...changes,
});

const expense = (changes: Partial<AdditionalExpense> = {}): AdditionalExpense => ({
  id: 'exp-1',
  date: '2026-11-16',
  description: 'Taxi',
  amount: 42.5,
  paidWithGTCC: false,
  ...changes,
});

const claim = (changes: Partial<TravelClaimForm> = {}): TravelClaimForm => ({
  traveler: {
    firstName: 'Jordan',
    middleInitial: 'A',
    lastName: 'Sample',
    grade: 9,
    position: 'Able Seaman',
    dodId: '0000000000',
    email: 'jordan@example.com',
    phone: '555-010-0000',
    street: '1 Test St',
    city: 'Norfolk',
    state: 'VA',
    zip: '23510',
    isMasterOrChiefEngineer: false,
    workSchedule: '0800-1630',
  },
  tripStart: { type: 'HOR', details: 'Norfolk, VA' },
  tripEnd: { type: 'Airport', details: 'San Diego, CA' },
  authorizationNumber: 'TESTORD0001',
  travelOrdersIssued: true,
  purpose: 'Going to Training',
  travelType: 'CONUS',
  receivedAdvance: false,
  itinerary: [leg()],
  additionalExpenses: [],
  ...changes,
});

/** Reads boxes by the end of their name, because the voucher's full names are very long */
async function openForm(pdfBytes: Uint8Array | null) {
  assert.ok(pdfBytes);
  const pdf = await PDFDocument.load(pdfBytes);
  const form = pdf.getForm();
  const nameOf = (ending: string) => {
    const matches = form.getFields().filter((field) => field.getName().endsWith(ending));
    assert.equal(matches.length, 1, `${ending} matches ${matches.length} boxes`);
    return matches[0].getName();
  };
  return {
    pdf,
    text: (ending: string) => form.getTextField(nameOf(ending)).getText() ?? '',
    isChecked: (ending: string) => form.getCheckBox(nameOf(ending)).isChecked(),
  };
}

const PHOTO = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwC7RRRQB//Z',
  'base64'
);
const photo = new File([PHOTO], 'taxi.jpg', { type: 'image/jpeg' });

/** A one-page PDF with its own page width, so it can be found in the finished PDF */
async function makePdf(name: string, width: number, change?: (pdf: PDFDocument) => void) {
  const pdf = await PDFDocument.create();
  pdf.addPage([width, 500]);
  change?.(pdf);
  return new File([(await pdf.save()) as BlobPart], name, { type: 'application/pdf' });
}

test('voucher: the traveler, orders and trip go in the right boxes', async () => {
  const { text, isChecked } = await openForm(
    await generateDD1351PDF(claim({ receivedAdvance: true, advanceAmount: 150 }))
  );
  assert.equal(text('#subform[3].TextField2[0]'), 'Sample, Jordan A');
  assert.equal(text('#subform[3].TextField2[1]'), 'GS-9');
  assert.equal(text('four[0].TextField2[0]'), '0000000000');
  assert.equal(text('#subform[5].TextField2[8]'), 'TESTORD0001');
  assert.equal(text('#subform[6].DecimalField2[0]'), '$150.00');
  assert.equal(text('#subform[7].DecimalField2[1]'), '2026');
  assert.equal(text('#subform[8].TextField5[0]'), '11/16');
  assert.equal(text('#subform[10].TextField6[0]'), '11/16');
  assert.equal(text('#subform[8].TextField3[1]'), 'Norfolk, VA');
  assert.equal(text('#subform[9].TextField3[3]'), 'San Diego, CA');
  // Six hours of travel once the time zones are counted, so 12 hours or less
  assert.equal(isChecked('#subform[41].CheckBox2[4]'), true);
  assert.equal(isChecked('#subform[41].CheckBox2[5]'), false);
});

test('voucher: card charges only count toward the split disbursement', async () => {
  const { text, isChecked } = await openForm(
    await generateDD1351PDF(
      claim({
        additionalExpenses: [
          expense(),
          expense({ id: 'exp-2', description: 'Hotel', amount: 200, paidWithGTCC: true }),
          expense({ id: 'exp-3', date: '2026-11-17', description: 'Parking', amount: 18 }),
        ],
      })
    )
  );
  assert.deepEqual(
    [text('DateField1[1]'), text('TextField3[30]'), text('DecimalField5[0]')],
    ['20261116', 'Taxi', '42.50']
  );
  assert.deepEqual(
    [text('DateField1[2]'), text('TextField3[31]'), text('DecimalField5[1]')],
    ['20261117', 'Parking', '18.00']
  );
  assert.equal(text('TextField3[32]'), '');
  assert.equal(text('#subform[2].DecimalField1[0]'), '200.00');
  assert.equal(isChecked('#subform[2].CheckBox1[2]'), true);
});

test('voucher: legs and expenses that do not fit continue in the remarks', async () => {
  const { text } = await openForm(
    await generateDD1351PDF(
      claim({
        itinerary: Array.from({ length: 8 }, (_, i) =>
          leg({ id: `leg-${i}`, departureDate: `2026-11-${16 + i}`, arrivalDate: `2026-11-${16 + i}` })
        ),
        additionalExpenses: Array.from({ length: 10 }, (_, i) =>
          expense({ id: `exp-${i}`, description: `Cost ${i + 1}`, amount: i + 1 })
        ),
      })
    )
  );
  const remarks = text('#subform[50].TextField2[32]');
  assert.match(remarks, /Block 15 continued: 11\/23 DEP Norfolk, VA/);
  assert.match(remarks, /Block 18 continued: 20261116 Cost 10 \$10\.00/);
  assert.doesNotMatch(remarks, /Cost 9 /);
});

test('comp time form: times, hours and totals go in the right boxes', async () => {
  const { text, isChecked } = await openForm(await generateCompTimePDF(claim()));
  assert.equal(text('Full_Name_1'), 'Sample, Jordan A');
  assert.equal(isChecked('Checkbox_1'), true);
  assert.equal(text('Text_5'), 'TESTORD0001');
  assert.equal(text('Text_6'), '');
  // Local time, then the same moment on the departure city's clock
  assert.deepEqual([text('Text_7'), text('Text_21')], ['11/16 1700', '11/16 1700']);
  assert.deepEqual([text('Text_8'), text('Text_22')], ['11/16 2000', '11/16 2300']);
  // Row 2 is the arrival and row 15 the totals
  assert.deepEqual([text('Number_3'), text('Number_16')], ['6.00', '6.00']);
  assert.match(text('Text_43'), /^Total comp time requested: \d+\.\d hours/);
});

test('comp time form: box 8b explains the transportation when there were no orders', async () => {
  const { text, isChecked } = await openForm(
    await generateCompTimePDF(
      claim({ travelOrdersIssued: false, transportationExplanation: 'Rode contract bus' })
    )
  );
  assert.equal(isChecked('Checkbox_2'), true);
  assert.equal(text('Text_5'), '');
  assert.equal(text('Text_6'), 'Rode contract bus');
});

test('comp time form: left out when there is no comp time to request', async () => {
  assert.equal(await generateCompTimePDF(claim({ itinerary: [] })), null);
});

test('one PDF: forms first, then documents in order, and the forms still work', async () => {
  const { pdf, text } = await openForm(
    await generateTravelClaimPackage(claim(), [
      await makePdf('orders.pdf', 301),
      await makePdf('itinerary.pdf', 302),
      photo,
    ])
  );
  // Voucher, comp time form, orders, itinerary, then the wide photo on sideways paper
  assert.deepEqual(
    pdf.getPages().map((page) => page.getWidth()),
    [612, 612, 792, 792, 301, 302, 792]
  );
  assert.equal(text('#subform[3].TextField2[0]'), 'Sample, Jordan A');
  assert.equal(text('Full_Name_1'), 'Sample, Jordan A');
  const signatureBoxes = pdf.getForm().getFields().filter((field) => field instanceof PDFSignature);
  // Three on the voucher, and the approving official's on the comp time form
  assert.equal(signatureBoxes.length, 4);
});

test('one PDF: a file used for two documents only goes in once', async () => {
  const ticket = await makePdf('ticket.pdf', 301);
  const sameTicket = new File([ticket], 'receipt.pdf', { type: ticket.type });
  const { pdf } = await openForm(
    await generateTravelClaimPackage(claim(), [ticket, photo, sameTicket])
  );
  assert.deepEqual(
    pdf.getPages().map((page) => page.getWidth()),
    [612, 612, 792, 792, 301, 792]
  );
});

test('copies are found by what is in the file, not its name', async () => {
  const original = new File(['12345'], 'a.pdf');
  const sameSize = new File(['12346'], 'b.pdf');
  assert.equal(await findCopy(new File(['12345'], 'b.pdf'), [sameSize, original]), original);
  assert.equal(await findCopy(new File(['12347'], 'a.pdf'), [sameSize, original]), undefined);
});

test('one PDF: answers typed into a fillable document are kept as plain text', async () => {
  const orders = await makePdf('orders.pdf', 301, (pdf) => {
    const box = pdf.getForm().createTextField('Full_Name_1');
    box.addToPage(pdf.getPage(0));
    box.setText('Typed in the orders');
  });
  const { pdf, text } = await openForm(await generateTravelClaimPackage(claim(), [orders]));
  // The orders use the same box name as the comp time form, and must not change it
  assert.equal(text('Full_Name_1'), 'Sample, Jordan A');
  const ordersPage = pdf.getPages().at(-1);
  assert.equal(ordersPage?.node.Annots()?.size() ?? 0, 0);
  assert.ok(ordersPage?.node.Resources()?.has(PDFName.of('XObject')));
});

test('one PDF: a locked document stops the download and is named', async () => {
  const locked = await makePdf('ticket.pdf', 301, (pdf) => {
    pdf.context.trailerInfo.Encrypt = pdf.context.obj({});
  });
  await assert.rejects(
    generateTravelClaimPackage(claim(), [locked]),
    (error) => error instanceof FormFillError && error.message.includes('"ticket.pdf"')
  );
});

test('the file name has the last name, order number and date', () => {
  assert.match(getClaimFileName(claim()), /^Sample_TESTORD0001_\d{8}\.pdf$/);
  assert.match(
    getClaimFileName(claim({ authorizationNumber: 'N842/2026: 12' })),
    /^Sample_N842-2026-12_\d{8}\.pdf$/
  );
  assert.match(getClaimFileName(claim({ travelOrdersIssued: false })), /^Sample_\d{8}\.pdf$/);
  // A saved claim keeps the date it was finalized
  assert.equal(getClaimFileName(claim(), new Date(2026, 10, 3)), 'Sample_TESTORD0001_20261103.pdf');
});

test('documents are listed in order, and ones from an earlier visit are missing', () => {
  const receipt = { id: 'receipt-1', fileName: 'taxi.jpg', confidence: 1 };
  const formData = claim({ ordersFileName: 'orders.pdf', receipts: [receipt] });
  const files = { 'extra-1': photo, 'receipt-1': photo, 'receipt-removed': photo };
  assert.deepEqual(
    listClaimDocuments(formData, files).map(({ slot, file }) => [slot, Boolean(file)]),
    [
      ['orders', false],
      ['itinerary', false],
      ['receipt-1', true],
      ['extra-1', true],
    ]
  );
  // No orders were issued, so there are none to ask for
  const withoutOrders = listClaimDocuments({ ...formData, travelOrdersIssued: false }, files);
  assert.equal(withoutOrders[0].slot, 'itinerary');
});
