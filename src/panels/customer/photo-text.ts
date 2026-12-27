import type { PortalTextKey } from "@/modules/customer-portal/text";

/** The words of the picture editor. */
export const PHOTO_KEYS = [
  "addPicture", "changePicture", "myPicture", "pictureWhy", "choosePicture", "otherPicture", "movePicture", "movePictureText", "cropLabel", "smaller", "bigger", "pictureSize",
  "usePicture", "removePicture", "notNow", "pictureSaved", "pictureRemoved", "pictureType", "pictureBig", "pictureBroken", "noInternet", "serverError", "signedOut", "tooMany",
] as const satisfies readonly PortalTextKey[];
export type PhotoText = Record<(typeof PHOTO_KEYS)[number], string>;
