import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words of the receipt form. */
export const RECEIPT_KEYS = [
  "receiptPlace", "choosePlace", "receiptDate", "receiptAmount", "amountWrong", "receiptNumber", "receiptNumberHint", "receiptNumberExample", "sendReceipt", "keepPaper", "needPlace", "needNumber",
  "receiptCheck", "receiptExists", "receiptsWaiting", "receiptUnsure", "receiptThanks", "receiptThanksText", "seePurchases", "anotherReceipt", "goHome",
  "noInternet", "signedOut", "tooMany", "counterStopped", "pictureType", "pictureBig", "pictureBroken",
  "receiptPhoto", "receiptPhotoHint", "receiptPhotoAdd", "receiptPhotoOther", "receiptPhotoRemove", "receiptPhotoShown", "receiptPhotoFailed", "receiptPhotoAgain", "receiptPhotoSent",
] as const satisfies readonly PortalTextKey[];
export type ReceiptText = Record<(typeof RECEIPT_KEYS)[number] | "needDate", string>;
