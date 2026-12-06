export type ParsedServiceLineItem = {
  name: string;
  qty: number;
  amountSen: number;
  amountRm: string;
};

export type ParsedServiceReceipt = {
  ok: boolean;
  merchant: string | null;
  serviceDate: string | null;
  odometerKm: number | null;
  totalSen: number | null;
  totalRm: string | null;
  items: ParsedServiceLineItem[];
};

export function extractServiceDate(text: unknown): string | null;
export function extractServiceOdometerKm(text: unknown): number | null;
export function extractServiceTotalSen(text: unknown): number | null;
export function extractServiceMerchant(text: unknown): string | null;
export function extractServiceLineItems(
  text: unknown,
  totalSen: number | null,
): ParsedServiceLineItem[];
export function parseServiceReceiptText(text: unknown): ParsedServiceReceipt;
