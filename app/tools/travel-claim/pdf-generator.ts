/**
 * PDF Generation Utilities for Travel Claim Generator
 * Uses pdf-lib to fill DD 1351-2 and Comp Time for Travel forms
 */

import { PDFDocument } from 'pdf-lib';
import {
  TravelClaimForm,
  getTransportModeCode,
  getDepartureDateTime,
  getStopReasonCode,
  getArrivalDateTime,
  ItineraryLeg,
  Location,
} from './types';
import {
  calculateAllCompTime,
  formatDecimalHours,
  calculateTotalTravelTime,
  calculateDutyHours,
} from './comp-time-utils';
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

/**
 * Generate Comp Time for Travel Request PDF
 * Field mappings based on actual PDF form structure
 */
export async function generateCompTimePDF(
  formData: TravelClaimForm
): Promise<Uint8Array> {
  const pdfUrl = '/forms/CompTimeForTravel.pdf';
  const existingPdfBytes = await fetch(pdfUrl).then((res) => res.arrayBuffer());
  const pdfDoc = await PDFDocument.load(existingPdfBytes);
  const form = pdfDoc.getForm();

  const { calculations, totals } = calculateAllCompTime(
    formData.itinerary,
    formData.traveler
  );

  try {
    // === HEADER INFO ===
    const fullName =
      `${formData.traveler.firstName} ${formData.traveler.middleInitial} ${formData.traveler.lastName}`.trim();
    setTextField(form, 'Full_Name_1', fullName);
    setTextField(form, 'Text_1', formData.traveler.position);
    setTextField(form, 'Number_1', formData.traveler.dodId);

    // Date submitted (today)
    const today = new Date();
    const dateStr = `${
      today.getMonth() + 1
    }/${today.getDate()}/${today.getFullYear()}`;
    setTextField(form, 'Date_1', dateStr);

  // TDY Location - find first TDY station or final destination leg
const tdyLeg = formData.itinerary.find(
  (l) => l.reason === 'TDY_STATION' || l.reason === 'FINAL_DESTINATION'
);
if (tdyLeg) {
  setTextField(form, 'Text_2', tdyLeg.to.details || tdyLeg.to.type);
}

    // Purpose
    const purpose =
      formData.purpose === 'Other' ? formData.customPurpose : formData.purpose;
    setTextField(form, 'Text_3', purpose || '');

    // Work schedule
    setTextField(
      form,
      'Text_4',
      formData.traveler.workSchedule || '0800-1630'
    );

    // Travel orders
    if (formData.travelOrdersIssued) {
      setCheckBox(form, 'Checkbox_1', true);
      setTextField(form, 'Text_5', formData.authorizationNumber);
    } else {
      setCheckBox(form, 'Checkbox_2', true);
    }

    // === ITINERARY ROWS ===
    // The form has specific field naming for each row
    // Row fields map to departure time, arrival time, activity, actual travel, duty, non-duty, non-creditable, comp time

    // Field name arrays for each column (up to 10 rows)
    const localDateTimeFields = [
      'Text_7',
      'Text_8',
      'Text_9',
      'Text_10',
      'Text_11',
      'Text_12',
      'Text_13',
      'Text_14',
      'Text_15',
      'Text_16',
    ];
    const arrivalDateTimeFields = [
      'Text_21',
      'Text_22',
      'Text_23',
      'Text_24',
      'Text_25',
      'Text_26',
      'Text_27',
      'Text_28',
      'Text_29',
      'Text_30',
    ];
    const activityFields = [
      'Text_35',
      'Text_37',
      'Text_38',
      'Text_39',
      'Text_40',
      'Text_41',
      'Text_42',
      'Text_36',
      'Text_43',
      'Text_44',
    ];
    const actualTravelFields = [
      'Number_2',
      'Number_3',
      'Number_4',
      'Number_5',
      'Number_6',
      'Number_7',
      'Number_8',
      'Number_9',
      'Number_10',
      'Number_11',
    ];
    const dutyHoursFields = [
      'Number_17',
      'Number_18',
      'Number_19',
      'Number_20',
      'Number_21',
      'Number_22',
      'Number_23',
      'Number_24',
      'Number_25',
      'Number_26',
    ];
    const nonDutyHoursFields = [
      'Number_32',
      'Number_33',
      'Number_34',
      'Number_35',
      'Number_36',
      'Number_37',
      'Number_38',
      'Number_39',
      'Number_40',
      'Number_41',
    ];
    const nonCreditableFields = [
      'Number_48',
      'Number_49',
      'Number_50',
      'Number_51',
      'Number_52',
      'Number_53',
      'Number_54',
      'Number_55',
      'Number_56',
      'Number_57',
    ];
    const compTimeFields = [
      'Number_63',
      'Number_64',
      'Number_65',
      'Number_66',
      'Number_67',
      'Number_68',
      'Number_69',
      'Number_70',
      'Number_71',
      'Number_72',
    ];

    formData.itinerary.forEach((leg, index) => {
      if (index >= 10) return; // Form only has 10 rows

      const calc = calculations[index];
      if (!calc) return;

      // Format departure datetime
      const depDateTime = getDepartureDateTime(leg);
      if (depDateTime) {
        const dep = new Date(depDateTime);
        const depStr = formatDateTime(dep);
        setTextField(form, localDateTimeFields[index], depStr);
      }

      // Format arrival datetime
      const arrDateTime = getArrivalDateTime(leg);
      if (arrDateTime) {
        const arr = new Date(arrDateTime);
        const arrStr = formatDateTime(arr);
        setTextField(form, arrivalDateTimeFields[index], arrStr);
      }

      // Activity description (from -> to)
      const fromStr = leg.from.details || leg.from.type;
      const toStr = leg.to.details || leg.to.type;
      const flightInfo = leg.flightInfo ? ` (${leg.flightInfo})` : '';
      const activity = `${fromStr} to ${toStr}${flightInfo}`;
      setTextField(form, activityFields[index], activity);

      // Numerical fields
      setTextField(
        form,
        actualTravelFields[index],
        formatDecimalHours(calc.actualTravelTime)
      );
      setTextField(
        form,
        dutyHoursFields[index],
        formatDecimalHours(calc.dutyHours)
      );
      setTextField(
        form,
        nonDutyHoursFields[index],
        formatDecimalHours(calc.nonDutyHours)
      );
      setTextField(
        form,
        nonCreditableFields[index],
        formatDecimalHours(calc.nonCreditableTime)
      );
      setTextField(
        form,
        compTimeFields[index],
        formatDecimalHours(calc.compTimeRequested)
      );
    });

    // === TOTALS ===
    setTextField(
      form,
      'Number_47',
      formatDecimalHours(totals.actualTravelTime)
    );
    setTextField(
      form,
      'Number_62',
      formatDecimalHours(totals.compTimeRequested)
    );

    // Signature fields
    setTextField(form, 'Full_Name_2', fullName);
    setTextField(form, 'Date_2', dateStr);
    // The blank form comes with an old date in the approving official's box
    setTextField(form, 'Date_3', '');

    return await pdfDoc.save();
  } catch (e) {
    throw toFormFillError('comp time form', e);
  }
}

// ============================================
// HELPER FUNCTIONS
// ============================================

/**
 * Format a date/time for the comp time form
 */
function formatDateTime(date: Date): string {
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;

  return `${month}/${day} ${hour12}:${minutes}${ampm}`;
}

/** Turn a YYYY-MM-DD date into the MM/DD used on the voucher */
function formatMonthDay(date: string): string {
  return date.slice(5).replace('-', '/');
}

function formatPlace(place: Location): string {
  return place.type === 'HOR' ? `HOR - ${place.details}` : place.details || place.type;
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

/**
 * Generate both PDFs and trigger downloads
 */
export async function generateAndDownloadPDFs(
  formData: TravelClaimForm
): Promise<void> {
  // Fill in both before downloading either, so a failure never leaves half a claim
  const dd1351Bytes = await generateDD1351PDF(formData);
  const compTimeBytes = await generateCompTimePDF(formData);

  const lastName = formData.traveler.lastName || 'Traveler';
  downloadPDF(dd1351Bytes, `DD1351-2_${lastName}_${getDateString()}.pdf`);

  // Small delay between downloads
  await new Promise((resolve) => setTimeout(resolve, 500));

  downloadPDF(compTimeBytes, `CompTime_${lastName}_${getDateString()}.pdf`);
}

export async function generateTravelClaimPackage(
  formData: TravelClaimForm
): Promise<Uint8Array> {
  const dd1351Bytes = await generateDD1351PDF(formData);
  const compTimeBytes = await generateCompTimePDF(formData);
  const packageDoc = await PDFDocument.create();

  const dd1351Doc = await PDFDocument.load(dd1351Bytes, { ignoreEncryption: true });
  const compTimeDoc = await PDFDocument.load(compTimeBytes, { ignoreEncryption: true });

  const dd1351Pages = await packageDoc.copyPages(
    dd1351Doc,
    dd1351Doc.getPageIndices()
  );
  dd1351Pages.forEach((page) => packageDoc.addPage(page));

  const compPages = await packageDoc.copyPages(
    compTimeDoc,
    compTimeDoc.getPageIndices()
  );
  compPages.forEach((page) => packageDoc.addPage(page));

  return await packageDoc.save();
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
