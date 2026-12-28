/**
 * @file mmc.ts
 * @description Checks for the MMC (Merchant Mariner Credential) reference number.
 *
 * @purpose The reference number is what the NMC lookup uses to find a
 *          mariner's credentials. A typo means a lookup that can only fail,
 *          often after a long wait, so we catch obvious mistakes as they type.
 *
 * NMC reference numbers are 7 digits (see lib/utils/nmc-form.ts). People often
 * copy them with spaces or dashes, so those are removed rather than rejected.
 *
 * @example
 * refNumberError('123-4567') // null (valid)
 * normalizeRefNumber('123 4567') // '1234567'
 */

/** Number of digits in an NMC reference number. */
export const MMC_REF_NUMBER_LENGTH = 7;

/** Removes the spaces and dashes people often include when copying the number. */
export function normalizeRefNumber(input: string): string {
  return input.replace(/[\s-]/g, '');
}

/**
 * Returns a message explaining what's wrong, or null if the number looks valid.
 * Messages say how to fix the problem rather than just "invalid".
 */
export function refNumberError(input: string): string | null {
  const value = normalizeRefNumber(input);
  if (!value) return 'Reference number is required.';
  if (!/^\d+$/.test(value)) {
    return `Use numbers only. Your reference number is the ${MMC_REF_NUMBER_LENGTH}-digit number on your MMC.`;
  }
  if (value.length !== MMC_REF_NUMBER_LENGTH) {
    return `Reference numbers are ${MMC_REF_NUMBER_LENGTH} digits. You entered ${value.length}.`;
  }
  return null;
}
