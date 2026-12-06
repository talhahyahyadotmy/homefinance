export type ExpenseDraftSource =
  | "apple_pay"
  | "android_notification"
  | "gmail_alert"
  | "manual_webhook";

export type ParsedExpenseDraft = {
  source: ExpenseDraftSource;
  provider: string | null;
  merchant: string;
  amountSen: number;
  occurredOn: string;
  paymentChannel: string;
  suggestedCategory: string | null;
  rawExcerpt: string;
  dedupeKey: string;
};

export type ParseExpenseResult =
  | { ignored: true; reason: string }
  | { ignored: false; draft: ParsedExpenseDraft };

export function todayMytIso(now?: Date): string;
export function parseExpenseAmountSen(input: unknown): number | null;
export function detectProvider(text: unknown): string | null;
export function detectPaymentChannel(text: unknown, source?: string): string;
export function suggestExpenseCategory(merchant: unknown, rawText?: unknown): string | null;
export function extractMerchantFromText(text: unknown): string | null;
export function extractIsoDateFromText(text: unknown, fallbackIso: string): string;
export function buildExpenseDedupeKey(input: {
  provider: string | null;
  merchant: string;
  amountSen: number;
  occurredOn: string;
}): string;
export function parseIncomingExpense(
  item: Record<string, unknown>,
  opts?: { now?: Date },
): ParseExpenseResult;
