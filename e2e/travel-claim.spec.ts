/**
 * Whole travel claims in a real browser.
 *
 * Supabase and the document reader are replaced with stand-ins, so these tests never touch a real
 * account, cost nothing, and only use made-up people and documents.
 */

import { readFile } from 'node:fs/promises';
import { expect, test as base, type Download, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

const USER = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'jordan@example.com',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};

/** What the stand-in account holds */
interface Account {
  draft: unknown;
  finalClaims: { form_data: unknown; package_path: string }[];
  /** The body of each PDF upload, by path */
  files: Record<string, Buffer>;
}

function makeSession() {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const token = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: USER.id, exp: expiresAt, role: 'authenticated' }),
    'c2ln',
  ].join('.');
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: 'made-up',
    user: USER,
  };
}

const test = base.extend<{ account: Account }>({
  // Also runs for tests that don't use it, so nothing can reach the real Supabase
  account: [
    async ({ context }, use) => {
      const account: Account = { draft: null, finalClaims: [], files: {} };
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
      };
      await context.route(/\/(auth|rest|storage)\/v1\//, async (route) => {
        const request = route.request();
        const method = request.method();
        const url = new URL(request.url());
        const reply = (json: unknown, status = 200) => route.fulfill({ status, headers, json });

        if (method === 'OPTIONS') return route.fulfill({ status: 200, headers });
        if (url.pathname.endsWith('/auth/v1/token')) return reply(makeSession());
        if (url.pathname.endsWith('/auth/v1/user')) return reply(USER);
        if (url.pathname.includes('/storage/v1/object/sign/')) return reply({ signedURL: '/made-up' });
        if (url.pathname.includes('/storage/v1/object/documents/')) {
          const path = url.pathname.split('/object/documents/')[1];
          account.files[path] = request.postDataBuffer() ?? Buffer.alloc(0);
          return reply({ Key: path });
        }
        if (!url.pathname.endsWith('/travel_claims')) return reply([]);

        if (method === 'GET') return reply(account.draft ? [{ form_data: account.draft }] : []);
        if (method === 'DELETE') {
          account.draft = null;
          return reply([]);
        }
        const body = request.postDataJSON();
        if (body.status === 'final') account.finalClaims.push(body);
        else if (method === 'POST' || account.draft) account.draft = body.form_data;
        return method === 'POST' ? reply(null, 201) : reply(account.draft ? [{ id: '1' }] : []);
      });
      await use(account);
    },
    { auto: true },
  ],
});

/** A one-page PDF with its own page width, so it can be found in the finished PDF */
async function makeDocument(name: string, width: number) {
  const pdf = await PDFDocument.create();
  pdf.addPage([width, 500]);
  return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) };
}

/** Stands in for the server route that reads documents with OpenAI */
const answerUploads = (page: Page, status: number, json: object) =>
  page.route('**/api/ocr/process-travel-receipt', (route) => route.fulfill({ status, json }));

const ORDERS = {
  orderNumber: 'TEST01',
  firstName: 'Jordan',
  middleInitial: 'A',
  lastName: 'Sample',
  grade: 9,
  purpose: 'Going to Training',
  travelType: 'CONUS',
  from: 'Norfolk, VA',
  to: 'San Diego, CA',
};

const RECEIPT = {
  vendor: 'Sample Air',
  total: 35,
  currency: 'USD',
  date: '2026-11-16',
  stayStart: null,
  stayEnd: null,
  category: 'baggage',
  payment: 'Paid by government travel card',
  paidWithGTCC: true,
  isHardToRead: false,
};

/** Steps can't be opened from the top of the page until they've been reached once */
async function goTo(page: Page, step: string) {
  const stepButton = page.getByRole('button', { name: step, exact: true });
  while (await stepButton.isDisabled()) {
    await page.getByRole('button', { name: 'Next Step' }).click();
  }
  await stepButton.click();
}

async function signInToUpload(page: Page) {
  await page.getByRole('button', { name: /Upload documents/ }).click();
  await page.getByRole('button', { name: 'Sign in or create an account' }).click();
  await page.locator('#modal-email').fill(USER.email);
  await page.locator('#modal-password').fill('made-up-password');
  await page.locator('form').getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByText('Orders (required)')).toBeVisible();
}

async function fillTraveler(page: Page) {
  await page.locator('#firstName').fill('Jordan');
  await page.locator('#lastName').fill('Sample');
  await page.locator('#dodId').fill('0000000000');
  await page.locator('#authNumber').fill('TEST01');
}

/** Norfolk to San Diego after work, so there is comp time to request */
async function addLeg(page: Page) {
  await goTo(page, 'Itinerary');
  await page.getByLabel('Trip start').fill('Norfolk, VA');
  await page.getByRole('button', { name: 'Add leg before (from Norfolk, VA)' }).click();
  await expect(page.getByLabel('From (Details)')).toHaveValue('Norfolk, VA');
  await page.locator('[id^="to-details-"]').fill('San Diego, CA');
  const departure = page.locator('[id^="dep-"]');
  const arrival = page.locator('[id^="arr-"]');
  await departure.and(page.locator('[type="date"]')).fill('2026-11-16');
  await departure.and(page.locator('[type="time"]')).fill('17:00');
  await arrival.and(page.locator('[type="date"]')).fill('2026-11-16');
  await arrival.and(page.locator('[type="time"]')).fill('23:00');
}

async function download(page: Page): Promise<Download> {
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download PDF' }).click();
  return downloading;
}

async function openPdf(download: Download) {
  const pdf = await PDFDocument.load(await readFile(await download.path()));
  return {
    widths: pdf.getPages().map((page) => page.getWidth()),
    text: (name: string) => pdf.getForm().getTextField(name).getText(),
  };
}

const FORM_PAGES = [612, 612, 792, 792];

test.beforeEach(async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto('/tools/travel-claim');
});

test('a guest fills in a whole claim by hand and downloads one PDF', async ({ page }) => {
  await page.getByRole('button', { name: /Enter manually/ }).click();
  await fillTraveler(page);
  // Each step opens at its top, even after scrolling down to the button
  const title = page.getByRole('heading', { name: 'Travel Claim Generator' });
  await page.getByRole('button', { name: 'Next Step' }).click();
  await expect(title).toBeInViewport();
  await page.getByRole('button', { name: '← Back' }).click();
  await expect(title).toBeInViewport();
  await addLeg(page);

  await goTo(page, 'Expenses');
  await page.getByRole('button', { name: 'Add Expense' }).click();
  await page.locator('[id^="exp-desc-"]').fill('Airport parking');
  await page.locator('[id^="exp-amt-"]').fill('18.50');

  await goTo(page, 'Review');
  await expect(page.getByText('Airport parking')).toBeVisible();
  // Guests can add documents too, because these are never uploaded
  await page.getByLabel('Choose file for orders').setInputFiles(await makeDocument('orders.pdf', 301));
  await page.getByLabel('Add files').setInputFiles(await makeDocument('parking.pdf', 303));
  await expect(page.getByText('parking.pdf')).toBeVisible();

  const file = await download(page);
  expect(file.suggestedFilename()).toMatch(/^Sample_TEST01_\d{8}\.pdf$/);
  const pdf = await openPdf(file);
  expect(pdf.widths).toEqual([...FORM_PAGES, 301, 303]);
  expect(pdf.text('Full_Name_1')).toBe('Sample, Jordan');
  expect(pdf.text('Text_7')).toBe('11/16 1700');
});

test('entries that look wrong get a notice, but never stop the claim', async ({ page }) => {
  await page.getByRole('button', { name: /Enter manually/ }).click();
  await fillTraveler(page);
  await page.locator('#dodId').fill('2');
  await page.locator('#phone').fill('1');
  const dodIdNotice = page.getByText('A DoD ID has 10 digits. This one has 1.');
  await expect(dodIdNotice).toBeVisible();
  await expect(page.locator('#notice-phone')).toContainText('A U.S. phone number has 10 digits');
  await expect(page.locator('#notice-email')).toBeEmpty();

  await addLeg(page);
  await page.locator('[id^="arr-"][type="date"]').fill('2026-11-15');
  await expect(page.getByText("This isn't after you depart.")).toBeVisible();

  await goTo(page, 'Review');
  await expect(page.getByText('These entries look unusual.')).toBeVisible();
  await expect(page.getByText(/^(DoD ID|Phone|Leg 1 arrival) \(/)).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Finalize and Save to My Account' })).toBeEnabled();
  await download(page);

  await goTo(page, 'Trip Info');
  await page.locator('#dodId').fill('1234567890');
  await expect(dodIdNotice).toHaveCount(0);
  await page.locator('#phone').fill('757-555-0123');
  await goTo(page, 'Review');
  await expect(page.getByText(/^(DoD ID|Phone|Leg 1 arrival) \(/)).toHaveCount(1);
});

test('a document that cannot be read can still be entered by hand and added', async ({ page }) => {
  const orders = await makeDocument('blurry-orders.pdf', 301);
  await answerUploads(page, 422, { success: false, error: 'We could not read this document.' });
  await signInToUpload(page);
  await page.locator('input[type="file"]').first().setInputFiles(orders);
  await expect(page.getByText('We could not read this document.')).toBeVisible();

  await goTo(page, 'Trip Info');
  await fillTraveler(page);
  await addLeg(page);
  await goTo(page, 'Review');
  await page.getByLabel('Choose file for orders').setInputFiles(orders);

  expect((await openPdf(await download(page))).widths).toEqual([...FORM_PAGES, 301]);
});

test('a receipt paid with the government travel card is not claimed as out of pocket', async ({ page }) => {
  await answerUploads(page, 200, { success: true, fields: RECEIPT });
  await signInToUpload(page);
  await goTo(page, 'Expenses');
  await page.getByLabel('Add receipts').setInputFiles(await makeDocument('bag.pdf', 301));
  await page.getByRole('button', { name: 'Add to expenses' }).click();
  await expect(page.getByLabel('Paid with GTCC')).toBeChecked();
  await expect(page.getByText('GTCC Split Disbursement')).toBeVisible();

  // The mariner can still correct it
  await page.getByLabel('Paid with GTCC').uncheck();
  await expect(page.getByText('GTCC Split Disbursement')).toHaveCount(0);
});

test('every box has a name for screen readers, and a leg opens with the keyboard', async ({ page }) => {
  const expectNames = async () => {
    const withoutName = await page
      .locator('main')
      .locator('input:visible, select:visible, button:visible')
      .evaluateAll((boxes) =>
        (boxes as HTMLInputElement[])
          .filter((box) => !box.labels?.length && !box.ariaLabel)
          .filter((box) => box.tagName !== 'BUTTON' || !box.textContent?.trim())
          .map((box) => box.id || box.outerHTML)
      );
    expect(withoutName).toEqual([]);
  };

  await answerUploads(page, 200, { success: true, fields: RECEIPT });
  await signInToUpload(page);
  await expectNames();
  await goTo(page, 'Trip Info');
  await page.getByLabel('Purpose of Travel').selectOption('Other');
  await expectNames();

  await addLeg(page);
  await page.getByLabel('Mode of Transportation').selectOption('commercial-flight-reimburse');
  await page.getByLabel(/checked bag/i).check();
  await page.getByLabel(/extended delay/).check();
  await expectNames();
  await page.getByRole('button', { name: 'Done Editing' }).click();
  await page.getByRole('button', { name: /Norfolk, VA.*San Diego, CA/ }).press('Enter');
  await expect(page.getByLabel('From (Details)')).toHaveValue('Norfolk, VA');

  await goTo(page, 'Expenses');
  await page.getByRole('button', { name: 'Add Expense' }).click();
  await page.getByLabel('Add receipts').setInputFiles(await makeDocument('bag.pdf', 301));
  await expect(page.getByLabel(/^Assign .+ to a leg$/)).toBeVisible();
  await expectNames();
});

test('an exact copy of a receipt is refused, and is never read twice', async ({ page }) => {
  let timesRead = 0;
  await page.route('**/api/ocr/process-travel-receipt', async (route) => {
    timesRead += 1;
    const reading = timesRead;
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.fulfill({
      json: {
        success: true,
        fields: { ...RECEIPT, vendor: `Shop ${reading}`, total: reading },
      },
    });
  });
  await signInToUpload(page);
  for (const step of ['Trip Info', 'Itinerary', 'Expenses']) await goTo(page, step);

  const addReceipts = page.getByLabel('Add receipts');
  const taxi = await makeDocument('taxi.pdf', 301);
  const photo = { name: 'photo.png', mimeType: 'image/png', buffer: await page.screenshot() };

  // Chosen together, under another name
  await addReceipts.setInputFiles([taxi, photo, { ...taxi, name: 'taxi-copy.pdf' }]);
  // Then again while the first ones are still being read
  await expect.poll(() => timesRead).toBe(2);
  await addReceipts.setInputFiles({ ...photo, name: 'photo-copy.png' });
  await expect(
    page.getByText('photo-copy.png: This file is already added as photo.png.')
  ).toBeVisible();
  await expect(page.getByText('Shop 2', { exact: true })).toBeVisible();
  // Then again afterward
  await addReceipts.setInputFiles({ ...taxi, name: 'taxi-copy.pdf' });
  await expect(page.getByText('taxi-copy.pdf: This file is already added as taxi.pdf.')).toBeVisible();
  expect(timesRead).toBe(2);

  // A removed receipt can be added again
  await page.getByRole('button', { name: 'Remove taxi.pdf' }).click();
  await addReceipts.setInputFiles(taxi);
  await expect(page.getByText('Shop 3', { exact: true })).toBeVisible();

  // The Review step refuses copies too
  await goTo(page, 'Review');
  await page.getByLabel('Add files').setInputFiles({ ...taxi, name: 'taxi-copy.pdf' });
  await expect(page.getByText('taxi-copy.pdf: This file is already added as taxi.pdf.')).toBeVisible();

  // The same file can still be a receipt and the itinerary, but it goes in the PDF once
  await page.getByLabel('Choose file for itinerary').setInputFiles(taxi);
  await expect(page.getByLabel('Choose file for itinerary')).toHaveCount(0);
  expect((await openPdf(await download(page))).widths.filter((width) => width === 301)).toHaveLength(1);
});

test('a resumed draft keeps the answers and asks for the files again', async ({ page, account }) => {
  const orders = await makeDocument('orders.pdf', 301);
  await answerUploads(page, 200, { success: true, fields: ORDERS });
  await signInToUpload(page);
  await page.locator('input[type="file"]').first().setInputFiles(orders);
  await expect(page.getByText('orders.pdf')).toBeVisible();
  await expect(page.getByText('Draft saved to your account.')).toBeVisible();
  expect(JSON.stringify(account.draft)).toContain('TEST01');

  await page.reload();
  await page.getByRole('button', { name: 'Resume draft' }).click();
  await goTo(page, 'Trip Info');
  await expect(page.locator('#lastName')).toHaveValue('Sample');
  await expect(page.locator('#authNumber')).toHaveValue('TEST01');

  await goTo(page, 'Review');
  await expect(page.getByText('orders.pdf: choose it again')).toBeVisible();
  await page.getByLabel('Choose file for orders').setInputFiles(orders);
  await expect(page.getByText('choose it again')).toHaveCount(0);

  // No legs yet, so there is no comp time form
  expect((await openPdf(await download(page))).widths).toEqual([612, 612, 301]);
});

test('a final claim saves the whole PDF, and removes the draft', async ({ page, account }) => {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => dialogs.push(dialog.message()));
  await signInToUpload(page);
  await goTo(page, 'Trip Info');
  await fillTraveler(page);
  await goTo(page, 'Review');
  const finalize = page.getByRole('button', { name: 'Finalize and Save to My Account' });
  await expect(finalize).toBeDisabled();

  await addLeg(page);
  await goTo(page, 'Review');
  await page.getByLabel('Choose file for orders').setInputFiles(await makeDocument('orders.pdf', 301));

  // A file that can't be added stops it, and nothing is saved
  const broken = { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('broken') };
  await page.getByLabel('Add files').setInputFiles(broken);
  await expect(page.getByText('ticket.pdf')).toBeVisible();
  await finalize.click();
  await expect.poll(() => dialogs.at(-1)).toContain('"ticket.pdf" can\'t be added to your PDF');
  expect(account.files).toEqual({});
  expect(account.finalClaims).toEqual([]);
  await page.getByRole('button', { name: 'Leave ticket.pdf out of the PDF' }).click();

  await finalize.click();
  await expect(page.getByText('Your travel claim is final')).toBeVisible();
  expect(dialogs.at(-1)).toContain("Your PDF doesn't have your itinerary. Finalize this claim?");

  expect(account.draft).toBeNull();
  expect(account.finalClaims).toHaveLength(1);
  // The DoD ID is only in the PDF
  expect(JSON.stringify(account.finalClaims[0].form_data)).not.toContain('0000000000');
  const [path, upload] = Object.entries(account.files)[0];
  expect(path).toBe(account.finalClaims[0].package_path);
  // The upload is a web form with the PDF inside
  const saved = await PDFDocument.load(
    upload.subarray(upload.indexOf('%PDF'), upload.lastIndexOf('%%EOF') + 5)
  );
  expect(saved.getPages().map((savedPage) => savedPage.getWidth())).toEqual([...FORM_PAGES, 301]);

  // It can still be downloaded from this page too
  expect((await openPdf(await download(page))).widths).toEqual([...FORM_PAGES, 301]);
});

test('every step fits a narrow phone, and the menu opens while search is open', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: /Enter manually/ }).click();
  await fillTraveler(page);
  await fits();
  await addLeg(page);
  await page.getByLabel('To (Details)').fill('Jacksonville, FL');
  await fits();
  await page.getByRole('button', { name: 'Done Editing' }).click();
  await fits();
  for (const step of ['Expenses', 'Comp Time', 'Review']) {
    await goTo(page, step);
    await fits();
  }

  const header = page.getByRole('banner');
  await header.getByRole('button', { name: 'Search' }).click();
  await header.getByRole('textbox').fill('travel');
  await header.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeInViewport();
});
