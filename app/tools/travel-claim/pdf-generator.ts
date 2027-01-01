/**
 * PDF Generation Utilities for Travel Claim Generator
 * Uses pdf-lib to fill DD 1351-2 and Comp Time for Travel forms
 */

import { PDFDocument, PDFFont, PDFName, PDFPage, PDFRef } from 'pdf-lib';
import {
  CompTimeCalculation,
  TravelClaimForm,
  getTransportModeCode,
  getStopReasonCode,
  ItineraryLeg,
  Location,
} from './types';
import {
  calculateAllCompTime,
  formatDecimalHours,
  calculateTotalTravelTime,
  toTripClock,
} from './comp-time-utils';
import { findCopy } from './claim-documents';
import { calculateGtccTotal, getClaimExpenses } from './expense-utils';

/** A form could not be filled in. The message is worded for the mariner. */
export class FormFillError extends Error {}

// ============================================
// DD 1351-2 PDF GENERATION
// ============================================

/**
 * Generate DD 1351-2 Travel Voucher PDF
 */
export async function generateDD1351PDF(
  formData: TravelClaimForm
): Promise<Uint8Array> {
  const pdfUrl = '/forms/DD1351-2(2026).pdf';
  const existingPdfBytes = await fetch(pdfUrl).then((res) => res.arrayBuffer());
  const pdfDoc = await PDFDocument.load(existingPdfBytes, {ignoreEncryption: true});
  const form = pdfDoc.getForm();

  const gtccTotal = calculateGtccTotal(formData);

  try {
    const identityValue = formData.traveler.dodId || '';

    const departureFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[8].TextField5[0]',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[10].TextField7[0]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[15].TextField9[0]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[20].TextField11[0]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[25].TextField13[0]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[30].TextField15[0]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[35].TextField17[0]',
    ];
    const arrivalFieldNames = [
      '',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[10].TextField6[0]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[15].TextField8[0]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[20].TextField10[0]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[25].TextField12[0]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[30].TextField14[0]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[35].TextField16[0]',
      'form1[0].#subform[0].#subform[3].#subform[39].TextField18[0]',
    ];
    const placeFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[8].TextField3[1]',
      'form1[0].#subform[0].#subform[3].#subform[9].TextField3[3]',
      'form1[0].#subform[0].#subform[3].#subform[14].TextField3[7]',
      'form1[0].#subform[0].#subform[3].#subform[19].TextField3[11]',
      'form1[0].#subform[0].#subform[3].#subform[24].TextField3[15]',
      'form1[0].#subform[0].#subform[3].#subform[29].TextField3[19]',
      'form1[0].#subform[0].#subform[3].#subform[34].TextField3[23]',
      'form1[0].#subform[0].#subform[3].#subform[39].TextField3[27]',
    ];
    const modeFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[8].TextField3[2]',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[11].#subform[12].TextField3[5]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[16].#subform[17].TextField3[9]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[21].#subform[22].TextField3[13]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[26].#subform[27].TextField3[17]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[31].#subform[32].TextField3[21]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[36].#subform[37].TextField3[25]',
    ];
    const reasonFieldNames = [
      '',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[11].#subform[12].TextField3[4]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[16].#subform[17].TextField3[8]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[21].#subform[22].TextField3[12]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[26].#subform[27].TextField3[16]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[31].#subform[32].TextField3[20]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[36].#subform[37].TextField3[24]',
      'form1[0].#subform[0].#subform[3].#subform[39].TextField3[28]',
    ];
    const milesFieldNames = [
      '',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[11].#subform[13].TextField3[6]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[16].#subform[18].TextField3[10]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[21].#subform[23].TextField3[14]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[26].#subform[28].TextField3[18]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[31].#subform[33].TextField3[22]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[36].#subform[38].TextField3[26]',
      'form1[0].#subform[0].#subform[3].#subform[39].TextField3[29]',
    ];
    const lodgingFieldNames = [
      '',
      'form1[0].#subform[0].#subform[3].#subform[9].#subform[11].DecimalField4[0]',
      'form1[0].#subform[0].#subform[3].#subform[14].#subform[16].DecimalField4[1]',
      'form1[0].#subform[0].#subform[3].#subform[19].#subform[21].DecimalField4[2]',
      'form1[0].#subform[0].#subform[3].#subform[24].#subform[26].DecimalField4[3]',
      'form1[0].#subform[0].#subform[3].#subform[29].#subform[31].DecimalField4[4]',
      'form1[0].#subform[0].#subform[3].#subform[34].#subform[36].DecimalField4[5]',
      'form1[0].#subform[0].#subform[3].#subform[39].DecimalField4[6]',
    ];

    const expenseDateFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[40].DateField1[1]',
      'form1[0].#subform[0].#subform[3].#subform[40].DateField1[2]',
      'form1[0].#subform[0].#subform[3].#subform[40].DateField1[3]',
      'form1[0].#subform[0].#subform[3].#subform[40].DateField1[4]',
      'form1[0].#subform[0].#subform[45].DateField1[5]',
      'form1[0].#subform[0].#subform[45].DateField1[6]',
      'form1[0].#subform[0].#subform[45].DateField1[7]',
      'form1[0].#subform[0].#subform[45].DateField1[8]',
      'form1[0].#subform[0].#subform[45].DateField1[9]',
    ];
    const expenseDescFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[40].TextField3[30]',
      'form1[0].#subform[0].#subform[3].#subform[40].TextField3[31]',
      'form1[0].#subform[0].#subform[3].#subform[40].TextField3[32]',
      'form1[0].#subform[0].#subform[3].#subform[40].TextField3[33]',
      'form1[0].#subform[0].#subform[45].TextField3[34]',
      'form1[0].#subform[0].#subform[45].TextField3[35]',
      'form1[0].#subform[0].#subform[45].TextField3[36]',
      'form1[0].#subform[0].#subform[45].TextField3[37]',
      'form1[0].#subform[0].#subform[45].TextField3[38]',
    ];
    const expenseAmountFieldNames = [
      'form1[0].#subform[0].#subform[3].#subform[40].DecimalField5[0]',
      'form1[0].#subform[0].#subform[3].#subform[40].DecimalField5[1]',
      'form1[0].#subform[0].#subform[3].#subform[40].DecimalField5[2]',
      'form1[0].#subform[0].#subform[3].#subform[40].DecimalField5[3]',
      'form1[0].#subform[0].#subform[45].DecimalField5[4]',
      'form1[0].#subform[0].#subform[45].DecimalField5[5]',
      'form1[0].#subform[0].#subform[45].DecimalField5[6]',
      'form1[0].#subform[0].#subform[45].DecimalField5[7]',
      'form1[0].#subform[0].#subform[45].DecimalField5[8]',
    ];

    // === CHECKBOXES ===
    setCheckBox(form, 'form1[0].#subform[0].#subform[1].CheckBox1[0]', true); // EFT payment
    setCheckBox(
      form,
      'form1[0].#subform[0].#subform[42].#subform[43].CheckBox2[7]',
      true
    ); // TDY travel
    setCheckBox(
      form,
      'form1[0].#subform[0].#subform[3].#subform[5].CheckBox2[1]',
      true
    ); // Unaccompanied

    // Split disbursement. The blank form comes with this checked, so clear it when unused.
    setCheckBox(
      form,
      'form1[0].#subform[0].#subform[2].CheckBox1[2]',
      gtccTotal > 0
    );

    // Block 17: trip length, from the first departure to the last arrival
    const firstTripLeg = formData.itinerary[0];
    const lastTripLeg = formData.itinerary[formData.itinerary.length - 1];
    const tripHours = firstTripLeg
      ? calculateTotalTravelTime({
          ...firstTripLeg,
          arrivalDate: lastTripLeg.arrivalDate,
          arrivalTime: lastTripLeg.arrivalTime,
          arrivalTimezone: lastTripLeg.arrivalTimezone,
        })
      : 0;
    // Left blank when the dates or times are missing or out of order
    if (tripHours > 0) {
      const durationBox = tripHours <= 12 ? 4 : tripHours <= 24 ? 5 : 6;
      setCheckBox(
        form,
        `form1[0].#subform[0].#subform[3].#subform[41].CheckBox2[${durationBox}]`,
        true
      );
    }

    setCheckBox(
      form,
      'form1[0].#subform[0].#subform[3].four[0].CheckBox3[1]',
      true
    );

    // === TEXT FIELDS ===
    const fullName =
      `${formData.traveler.lastName}, ${formData.traveler.firstName} ${formData.traveler.middleInitial}`.trim();
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[0]', fullName);
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].TextField2[1]',
      `GS-${formData.traveler.grade}`
    );
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].four[0].TextField2[0]',
      identityValue
    );
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[2]', formData.traveler.street);
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[3]', formData.traveler.city);
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[4]', formData.traveler.state);
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[5]', formData.traveler.zip);
    setTextField(form, 'form1[0].#subform[0].#subform[3].TextField2[6]', formData.traveler.email);
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].#subform[5].TextField2[7]',
      formData.traveler.phone
    );
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].#subform[5].TextField2[8]',
      formData.authorizationNumber
    );
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].#subform[6].DecimalField2[0]',
      formData.receivedAdvance ? `$${formData.advanceAmount?.toFixed(2)}` : '$0'
    );
    setTextField(
      form,
      'form1[0].#subform[0].#subform[3].#subform[5].TextField2[9]',
      'Military Sealift Command'
    );

    if (gtccTotal > 0) {
      setTextField(
        form,
        'form1[0].#subform[0].#subform[2].DecimalField1[0]',
        gtccTotal.toFixed(2)
      );
    }

    // Dates are stored as YYYY-MM-DD. Slice the text instead of using new Date(),
    // which reads it as UTC and prints the day before in U.S. time zones.

    // === ITINERARY ===
    const legRows = departureFieldNames.length;
    if (formData.itinerary.length > 0) {
      const firstLeg = formData.itinerary[0];
      if (firstLeg.departureDate) {
        setTextField(
          form,
          'form1[0].#subform[0].#subform[3].#subform[7].DecimalField2[1]',
          firstLeg.departureDate.slice(0, 4)
        );
      }

      formData.itinerary.slice(0, legRows).forEach((leg, index) => {
        // Departure date (MM/DD format)
        if (leg.departureDate) {
          setTextField(form, departureFieldNames[index], formatMonthDay(leg.departureDate), 8);
        }

        // Arrival date
        if (leg.arrivalDate) {
          setTextField(form, arrivalFieldNames[index + 1], formatMonthDay(leg.arrivalDate), 8);
        }

        if (index === 0) {
          setTextField(form, placeFieldNames[0], formatPlace(leg.from));
        }
        setTextField(form, placeFieldNames[index + 1], formatPlace(leg.to));

        // Mode of transport
        const modeFieldName = modeFieldNames[index];
        if (modeFieldName) {
          setTextField(form, modeFieldName, getTransportModeCode(leg.transport.type));
        }

        // Reason for stop
        const reasonFieldName = reasonFieldNames[index + 1];
        if (reasonFieldName) {
          setTextField(form, reasonFieldName, getStopReasonCode(leg.reason));
        }

        // Miles (for POV)
        if (leg.transport.miles) {
          const milesFieldName = milesFieldNames[index + 1];
          if (milesFieldName) {
            setTextField(form, milesFieldName, leg.transport.miles.toString());
          }
        }

        // Lodging cost
        if (leg.hadExtendedDelay && leg.delayHotelCost) {
          const lodgingFieldName = lodgingFieldNames[index + 1];
          if (lodgingFieldName) {
            setTextField(form, lodgingFieldName, leg.delayHotelCost.toFixed(2));
          }
        }
      });
    }

    // === REIMBURSABLE EXPENSES ===
    // Card charges are left out here. They only count toward the split disbursement.
    const outOfPocket = getClaimExpenses(formData).filter((exp) => !exp.paidWithGTCC);
    const expenseRows = expenseDateFieldNames.length;
    outOfPocket.slice(0, expenseRows).forEach((expense, row) => {
      setTextField(form, expenseDateFieldNames[row], expense.date.replaceAll('-', ''), 7);
      setTextField(form, expenseDescFieldNames[row], expense.description);
      setTextField(form, expenseAmountFieldNames[row], expense.amount.toFixed(2));
    });

    // === REMARKS (BLOCK 29) ===
    // The form says to continue here when a block runs out of space.
    // shortcut: holds 11 lines, about 11 extra legs or 30 extra expenses. Add a page if claims get longer.
    const remarks: string[] = [];
    const extraLegs = formData.itinerary.slice(legRows);
    if (extraLegs.length > 0) {
      remarks.push(fitRemarks('Block 15 continued:', extraLegs.map(describeLeg)));
    }
    const extraExpenses = outOfPocket.slice(expenseRows);
    if (extraExpenses.length > 0) {
      const entries = extraExpenses.map((exp) =>
        [exp.date.replaceAll('-', ''), exp.description, `$${exp.amount.toFixed(2)}`]
          .filter(Boolean)
          .join(' ')
      );
      remarks.push(fitRemarks('Block 18 continued:', entries));
    }
    if (remarks.length > 0) {
      setTextField(form, 'form1[0].#subform[50].TextField2[32]', remarks.join('\n'));
    }

    return await pdfDoc.save();
  } catch (e) {
    throw toFormFillError('DD 1351-2', e);
  }
}

// ============================================
// COMP TIME PDF GENERATION
// ============================================

/** The form has 14 itinerary rows: one to depart and one to arrive for each leg */
const COMP_TIME_LEGS_PER_PAGE = 7;

/** Block 9c, top to bottom. The first and last boxes are one row tall, the others two. */
const COMP_TIME_PLACE_FIELDS = [
  'Text_35',
  'Text_37',
  'Text_38',
  'Text_39',
  'Text_40',
  'Text_41',
  'Text_42',
  'Text_36',
];

/** Columns 10a to 10d count down 14 rows and then the totals. Column 10e has no total box. */
const COMP_TIME_TOTALS_ROW = 14;

/**
 * Generate Comp Time for Travel Request PDF
 * @returns null when there is no comp time to request, so the form isn't needed
 */
export async function generateCompTimePDF(
  formData: TravelClaimForm
): Promise<Uint8Array | null> {
  const compTime = calculateAllCompTime(formData.itinerary, formData.traveler);
  if (compTime.totals.compTimeRequested === 0) return null;

  const pdfUrl = '/forms/CompTimeForTravel.pdf';
  const blankForm = await fetch(pdfUrl).then((res) => res.arrayBuffer());

  try {
    const pdfDoc = await fillCompTimePage(blankForm, formData, compTime, 0);

    // Legs that don't fit go on another copy of the page, added to the end
    for (
      let firstLeg = COMP_TIME_LEGS_PER_PAGE;
      firstLeg < formData.itinerary.length;
      firstLeg += COMP_TIME_LEGS_PER_PAGE
    ) {
      const extraDoc = await fillCompTimePage(blankForm, formData, compTime, firstLeg);
      // Its boxes have the same names as page 1, so turn them into plain text
      extraDoc.getForm().flatten();
      const [extraPage] = await pdfDoc.copyPages(extraDoc, [0]);
      pdfDoc.addPage(extraPage);
    }

    return await pdfDoc.save();
  } catch (e) {
    throw toFormFillError('comp time form', e);
  }
}

/** Fill in one copy of the comp time form, with up to 7 legs starting at firstLeg */
async function fillCompTimePage(
  blankForm: ArrayBuffer,
  formData: TravelClaimForm,
  { calculations, waits, totals }: ReturnType<typeof calculateAllCompTime>,
  firstLeg: number
): Promise<PDFDocument> {
  const pdfDoc = await PDFDocument.load(blankForm);
  // The blank form's field list points to hidden copies of its boxes. Text put in those never
  // shows in some PDF readers, so point the list to the boxes that are on the page.
  const pageBoxes = pdfDoc.getPage(0).node.Annots();
  if (pageBoxes) {
    pdfDoc.catalog.getOrCreateAcroForm().dict.set(PDFName.of('Fields'), pageBoxes.clone());
  }
  const form = pdfDoc.getForm();
  const font = form.getDefaultFont();

  /** Fill in a box, making the text smaller if a line is too wide for it */
  const write = (fieldName: string, text: string) => {
    const field = form.getTextField(fieldName);
    const { width } = field.acroField.getWidgets()[0].getRectangle();
    const widestLine = Math.max(
      ...text.split('\n').map((line) => font.widthOfTextAtSize(line, 1))
    );
    if (text.includes('\n')) field.enableMultiline();
    field.setFontSize(Math.min(10, (width - 6) / widestLine));
    field.setText(text);
  };

  // === HEADER INFO ===
  const { traveler } = formData;
  write('Full_Name_1', `${traveler.lastName}, ${traveler.firstName} ${traveler.middleInitial}`.trim());
  write('Text_1', traveler.position);
  write('Number_1', traveler.dodId);

  // Date submitted (today)
  const today = new Date();
  const dateStr = `${today.getMonth() + 1}/${today.getDate()}/${today.getFullYear()}`;
  write('Date_1', dateStr);

  // TDY Location - find first TDY station or final destination leg
  const tdyLeg = formData.itinerary.find(
    (l) => l.reason === 'TDY_STATION' || l.reason === 'FINAL_DESTINATION'
  );
  if (tdyLeg) {
    write('Text_2', tdyLeg.to.details || tdyLeg.to.type);
  }

  // Purpose
  const purpose =
    formData.purpose === 'Other' ? formData.customPurpose : formData.purpose;
  write('Text_3', purpose || '');

  // Work schedule
  write('Text_4', traveler.workSchedule || '0800-1630');

  // Travel orders
  const ordersBox = form.getCheckBox(formData.travelOrdersIssued ? 'Checkbox_1' : 'Checkbox_2');
  ordersBox.check();
  // The form's own mark disappears when a page is flattened, so draw a new one
  ordersBox.updateAppearances();
  if (formData.travelOrdersIssued) {
    write('Text_5', formData.authorizationNumber);
  } else {
    // Block 8b's box is one short line, so use all the space printed around it
    const field = form.getTextField('Text_6');
    const [box] = field.acroField.getWidgets();
    box.setRectangle({ x: 585, y: 478, width: 174, height: 32 });
    let fontSize = 9;
    let explanation: string;
    do {
      explanation = wrapText(formData.transportationExplanation ?? '', 166, font, fontSize);
      // Lines are about 1.2 times as tall as their letters
    } while (explanation.split('\n').length * fontSize * 1.2 > 27 && --fontSize > 5);
    write('Text_6', explanation);
    field.setFontSize(fontSize);
  }

  // === ITINERARY ROWS ===
  /** Blocks 9a (local time) and 9b (the first departure's time zone) */
  const writeTimes = (row: number, date: string, time: string, zone: string) => {
    write(`Text_${7 + row}`, formatDateTime(date, time));
    const [tripDate, tripTime] = toTripClock(
      date,
      time,
      zone,
      formData.itinerary[0].departureTimezone
    ).split('T');
    write(`Text_${21 + row}`, tripTime ? formatDateTime(tripDate, tripTime) : '');
  };

  /** Blocks 10a to 10d. Two decimals, so odd minutes still add up across the row. */
  const writeHours = (row: number, calc: CompTimeCalculation) => {
    write(`Number_${2 + row}`, calc.actualTravelTime.toFixed(2));
    write(`Number_${17 + row}`, calc.dutyHours.toFixed(2));
    write(`Number_${32 + row}`, calc.nonDutyHours.toFixed(2));
    write(`Number_${47 + row}`, calc.nonCreditableTime.toFixed(2));
  };

  formData.itinerary
    .slice(firstLeg, firstLeg + COMP_TIME_LEGS_PER_PAGE)
    .forEach((leg, position) => {
      const departRow = position * 2;
      const arriveRow = departRow + 1;

      writeTimes(departRow, leg.departureDate, leg.departureTime, leg.departureTimezone);
      writeTimes(arriveRow, leg.arrivalDate, leg.arrivalTime, leg.arrivalTimezone);

      if (position === 0) {
        write(COMP_TIME_PLACE_FIELDS[0], formatPlace(leg.from));
      }
      const separator = arriveRow === COMP_TIME_TOTALS_ROW - 1 ? ', ' : '\n';
      write(
        COMP_TIME_PLACE_FIELDS[position + 1],
        [formatPlace(leg.to), leg.flightInfo].filter(Boolean).join(separator)
      );

      // The wait ends when this leg departs, so its hours go on the departure row
      const wait = waits[firstLeg + position];
      if (wait) {
        writeHours(departRow, wait);
        write(`Number_${62 + departRow}`, formatDecimalHours(wait.compTimeRequested));
      }
      const calc = calculations[firstLeg + position];
      writeHours(arriveRow, calc);
      write(`Number_${62 + arriveRow}`, formatDecimalHours(calc.compTimeRequested));
    });

  // === TOTALS AND COMMENTS (BLOCK 11) ===
  if (firstLeg === 0) {
    // The total for 10c sits lower than the rest of its row, on top of the table's line
    const [nonDutyTotalBox] = form.getTextField('Number_46').acroField.getWidgets();
    const boxPosition = nonDutyTotalBox.getRectangle();
    nonDutyTotalBox.setRectangle({ ...boxPosition, y: boxPosition.y + 2 });
    writeHours(COMP_TIME_TOTALS_ROW, totals);

    const { mealPeriods, excessiveWaiting, leaveTravel, masterChiefDeduction } = totals.deductions;
    const nonCreditable = [
      ['meals', mealPeriods] as const,
      ['waiting over the usual limit', excessiveWaiting] as const,
      ['leave travel', leaveTravel] as const,
      ['Master/Chief Engineer overtime', masterChiefDeduction] as const,
    ].filter(([, hours]) => hours > 0);
    write(
      'Text_43',
      [
        // The form has no total box for column 10e
        `Total comp time requested: ${formatDecimalHours(totals.compTimeRequested)} hours`,
        nonCreditable.length > 0 &&
          `Non-creditable time: ${nonCreditable
            .map(([reason, hours]) => `${reason} ${hours.toFixed(2)}`)
            .join(', ')}`,
        formData.itinerary.length > COMP_TIME_LEGS_PER_PAGE &&
          'The itinerary continues on the last page. Totals include every leg.',
      ]
        .filter(Boolean)
        .join('\n')
    );
  } else {
    write('Text_43', 'Itinerary continued. Totals are on the first page.');
  }

  write('Date_2', dateStr);
  // The blank form comes with an old date in the approving official's box. It is also the box's
  // default value, which some PDF readers show when the box is empty.
  write('Date_3', '');
  form.getTextField('Date_3').acroField.dict.delete(PDFName.of('DV'));

  return pdfDoc;
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/** Turn YYYY-MM-DD and HH:MM into the MM/DD HHMM used on the comp time form */
function formatDateTime(date: string, time: string): string {
  return `${formatMonthDay(date)} ${time.replace(':', '')}`.trim();
}

/** Turn a YYYY-MM-DD date into the MM/DD used on the voucher */
function formatMonthDay(date: string): string {
  return date.slice(5).replace('-', '/');
}

function formatPlace(place: Location): string {
  return place.type === 'HOR' ? `HOR - ${place.details}` : place.details || place.type;
}

/** Break text into lines that fit a width. pdf-lib's own wrapping can cut off a line's last letter. */
function wrapText(text: string, width: number, font: PDFFont, fontSize: number): string {
  return text
    .trim()
    .split(/\s+/)
    .reduce((lines, word) => {
      const line = `${lines.slice(lines.lastIndexOf('\n') + 1)} ${word}`;
      const fits = font.widthOfTextAtSize(line, fontSize) <= width;
      return `${lines}${fits ? ' ' : '\n'}${word}`;
    });
}

/** One leg as text, in the order of the columns in block 15 */
function describeLeg(leg: ItineraryLeg): string {
  const departure = `${formatMonthDay(leg.departureDate)} DEP ${formatPlace(leg.from)} ${getTransportModeCode(leg.transport.type)}`;
  const arrival = `${formatMonthDay(leg.arrivalDate)} ARR ${formatPlace(leg.to)} ${getStopReasonCode(leg.reason)}`;
  const lodging =
    leg.hadExtendedDelay && leg.delayHotelCost && `lodging $${leg.delayHotelCost.toFixed(2)}`;
  const miles = leg.transport.miles && `${leg.transport.miles} miles`;
  return [departure.trim(), arrival.trim(), lodging, miles].filter(Boolean).join(', ');
}

/**
 * Start a new line between entries. If pdf-lib wraps the text instead, it can cut
 * off the last letter of a line. 90 characters fit even in capitals.
 */
function fitRemarks(title: string, entries: string[]): string {
  return entries.reduce((text, entry) => {
    const line = text.slice(text.lastIndexOf('\n') + 1);
    return `${text}${line.length + entry.length < 90 ? ' ' : '\n'}${entry};`;
  }, title);
}

function setTextField(
  form: ReturnType<typeof PDFDocument.prototype.getForm>,
  fieldName: string,
  value: string,
  fontSize?: number
): void {
  const field = form.getTextField(fieldName);
  if (fontSize) {
    field.setFontSize(fontSize);
  }
  field.setText(value);
}

function setCheckBox(
  form: ReturnType<typeof PDFDocument.prototype.getForm>,
  fieldName: string,
  checked: boolean
): void {
  const field = form.getCheckBox(fieldName);
  if (checked) {
    field.check();
  } else {
    field.uncheck();
  }
}

/**
 * A partly blank form could be submitted by mistake, so any failure stops the download.
 */
function toFormFillError(formName: string, cause: unknown): FormFillError {
  // The form's font only has Western European letters, so it can't print a name like Nguyễn
  const badCharacter =
    cause instanceof Error ? cause.message.match(/cannot encode "(.+?)"/)?.[1] : undefined;
  return new FormFillError(
    badCharacter
      ? `The ${formName} can't print the character "${badCharacter}". Replace it in your entries, then try again.`
      : `Something went wrong while filling in the ${formName}, so nothing was downloaded. Please try again.`,
    { cause }
  );
}

// ============================================
// DOWNLOAD FUNCTIONS
// ============================================

/** Download the whole claim as one PDF: the forms, then the documents in the order given */
export async function downloadClaim(formData: TravelClaimForm, documents: File[]): Promise<void> {
  const pdfBytes = await generateTravelClaimPackage(formData, documents);
  downloadPDF(pdfBytes, getClaimFileName(formData));
}

/** LastName_OrderNumber_Date.pdf. Leaves out the order number when there isn't one. */
export function getClaimFileName(formData: TravelClaimForm): string {
  const { traveler, travelOrdersIssued, authorizationNumber } = formData;
  const parts = [
    traveler.lastName.trim() || 'Traveler',
    travelOrdersIssued ? authorizationNumber.trim() : '',
    getDateString(),
  ];
  return `${parts
    .filter(Boolean)
    // Windows and Mac don't allow some of these characters in a file name
    .map((part) => part.replace(/[\\/:*?"<>|\s]+/g, '-'))
    .join('_')}.pdf`;
}

export async function generateTravelClaimPackage(
  formData: TravelClaimForm,
  documents: File[] = []
): Promise<Uint8Array> {
  // Everything is added to the voucher, because copying its pages breaks its signature boxes
  const packageDoc = await PDFDocument.load(await generateDD1351PDF(formData));

  const compTimeBytes = await generateCompTimePDF(formData);
  if (compTimeBytes) {
    const [formPage] = await appendPages(packageDoc, await PDFDocument.load(compTimeBytes));
    // Lists the boxes in the new file, so they can still be typed in
    const { acroForm } = packageDoc.getForm();
    formPage.node.Annots()?.asArray().forEach((box) => {
      if (box instanceof PDFRef) acroForm.addField(box);
    });
  }

  for (const [index, file] of documents.entries()) {
    // A ticket can be both the itinerary and a receipt, and only needs to be in the PDF once
    if (await findCopy(file, documents.slice(0, index))) continue;
    try {
      await appendDocument(packageDoc, file);
    } catch (e) {
      throw new FormFillError(
        `"${file.name}" can't be added to your PDF. It may be locked with a password or damaged. Print it to a new PDF and choose that one, or remove it from your documents.`,
        { cause: e }
      );
    }
  }

  return await packageDoc.save();
}

async function appendPages(target: PDFDocument, source: PDFDocument): Promise<PDFPage[]> {
  for (const page of source.getPages()) {
    const boxes = page.node.Annots();
    // Turning a form into plain text leaves links to boxes that no longer exist
    for (let i = (boxes?.size() ?? 0) - 1; i >= 0; i--) {
      if (!boxes?.lookup(i)) boxes?.remove(i);
    }
  }
  const pages = await target.copyPages(source, source.getPageIndices());
  return pages.map((page) => target.addPage(page));
}

/** Add an uploaded PDF, or a photo on a page of its own. Photos are always JPEG by now. */
async function appendDocument(packageDoc: PDFDocument, file: File): Promise<void> {
  const bytes = await file.arrayBuffer();

  if (file.type === 'image/jpeg') {
    const photo = await packageDoc.embedJpg(bytes);
    // Letter paper, sideways for a wide photo, with half-inch margins
    const [pageWidth, pageHeight] = photo.width > photo.height ? [792, 612] : [612, 792];
    const { width, height } = photo.scaleToFit(pageWidth - 72, pageHeight - 72);
    packageDoc.addPage([pageWidth, pageHeight]).drawImage(photo, {
      x: (pageWidth - width) / 2,
      y: (pageHeight - height) / 2,
      width,
      height,
    });
    return;
  }

  let source = await PDFDocument.load(bytes);
  try {
    // Orders can be a fillable form, and its answers can disappear when a page is copied
    source.getForm().flatten();
  } catch {
    // Some forms can't be flattened, such as signed ones. Start again from the untouched file.
    source = await PDFDocument.load(bytes);
  }
  await appendPages(packageDoc, source);
}

/**
 * Trigger PDF download in browser
 */
function downloadPDF(pdfBytes: Uint8Array, filename: string): void {
  const blob = new Blob([pdfBytes as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Get current date as YYYYMMDD string
 */
function getDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}${(now.getMonth() + 1)
    .toString()
    .padStart(2, '0')}${now.getDate().toString().padStart(2, '0')}`;
}
