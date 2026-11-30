/**
 * Errors the person can fix. The server throws a code; the screen shows the text for that code
 * from the dictionary, so the message is in Hindi or English like the rest of the screen.
 */
export const ERROR_CODES = [
  "checkForm",
  "nameRequired",
  "shopNameRequired",
  "phoneInvalid",
  "phoneExists",
  "shopExists",
  "personMissing",
  "selectShop",
  "pinOwner",
  "pinWorker",
  "photoTooLarge",
  "unitsInvalid",
  "unitInUse",
  "itemGone",
  "paidTooMuch",
  "selectAccount",
  "amountInvalid",
  "noBankForShop",
  "sameAccounts",
  "cannotReverse",
  "reverseOnClose",
  "accountExists",
  "supplierExists",
  "notFound",
  "alreadyReversed",
  "notAllPacked",
  "offline",
  "csvInvalid",
  "aiUnavailable",
  "aiFailed",
  "buyerExists",
  "customerExists",
  "noOpenDues",
  "dateClosed",
  "notYourShop",
  "duplicateBill",
  "laterActivity",
  "staleChange",
  "delivered",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    /** A name to show with the message, for example the unit that is still in use. */
    public detail?: string,
  ) {
    super(code);
  }
}

export const isErrorCode = (value: unknown): value is ErrorCode => typeof value === "string" && (ERROR_CODES as readonly string[]).includes(value);
