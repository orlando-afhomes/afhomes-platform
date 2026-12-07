import { dialingPrefixFor } from "@/shared/data/philippine-locations";
import { landlineDigitRange } from "@/shared/utils/input-sanitizers";

/**
 * A number with the full length (area code plus local digits) already carries its
 * own area code, whichever area that is, so it is shown and checked as stored.
 */
export function isFullLandline(digits: string, areaCode: string | null): boolean {
  const areaDigits = (areaCode ?? "").replace(/\D/g, "");
  return areaDigits.length > 0 && digits.length >= areaDigits.length + landlineDigitRange(areaCode).max;
}

/** Show the address area code with a stored local landline; a full number is shown as stored. */
export function landlineWithAreaCode(telephone: string, province: string, city: string): string {
  const digits = telephone.replace(/\D/g, "");
  const areaCode = dialingPrefixFor(province, city).areaCode;
  if (!digits || !areaCode || isFullLandline(digits, areaCode)) return telephone;
  return `(${areaCode}) ${telephone}`;
}
