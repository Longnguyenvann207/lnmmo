/**
 * VietQR (NAPAS 247 / EMVCo Merchant-Presented QR) Payload Generator
 * Generates a real, locally rendered scannable EMVCo QR string with CRC-16/CCITT-FALSE.
 * Works completely offline inside the browser with zero third-party image failures.
 */

export const BANK_BIN_MAP: Record<string, { bin: string; shortCode: string }> = {
  'Vietcombank (VCB)': { bin: '970436', shortCode: 'VCB' },
  'Techcombank (TCB)': { bin: '970407', shortCode: 'TCB' },
  'MB Bank (MBB)': { bin: '970422', shortCode: 'MB' },
  'VietinBank (CTG)': { bin: '970415', shortCode: 'ICB' },
  BIDV: { bin: '970418', shortCode: 'BIDV' },
  ACB: { bin: '970416', shortCode: 'ACB' },
  VPBank: { bin: '970432', shortCode: 'VPB' },
  TPBank: { bin: '970423', shortCode: 'TPB' },
  Sacombank: { bin: '970403', shortCode: 'STB' },
  HDBank: { bin: '970437', shortCode: 'HDB' },
  VIB: { bin: '970441', shortCode: 'VIB' },
  SHB: { bin: '970443', shortCode: 'SHB' },
  MSB: { bin: '970426', shortCode: 'MSB' },
  OCB: { bin: '970448', shortCode: 'OCB' },
};

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function stripVietnameseDiacritics(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function crc16CcittFalse(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function lookupBankBin(bankName: string): { bin: string; shortCode: string } | null {
  if (BANK_BIN_MAP[bankName]) return BANK_BIN_MAP[bankName];
  const lower = bankName.toLowerCase();
  const match = Object.entries(BANK_BIN_MAP).find(
    ([name, info]) =>
      lower.includes(info.shortCode.toLowerCase()) ||
      name.toLowerCase().includes(lower),
  );
  return match ? match[1] : null;
}

export interface VietQrParams {
  bankName: string;
  accountNumber: string;
  amountVnd: number;
  memo: string;
}

export function buildVietQrPayload({
  bankName,
  accountNumber,
  amountVnd,
  memo,
}: VietQrParams): { payload: string | null; bin: string | null; shortCode: string | null; cleanMemo: string } {
  const bankInfo = lookupBankBin(bankName);
  const digits = String(accountNumber || '').replace(/\D/g, '');
  const amount = Math.max(0, Math.round(amountVnd || 0));
  const cleanMemo = stripVietnameseDiacritics(memo).slice(0, 50);

  if (!bankInfo || !digits) {
    return { payload: null, bin: null, shortCode: null, cleanMemo };
  }

  // EMVCo Merchant Account Information (ID 38) for NAPAS 247 VietQR
  const consumerInfo = tlv('00', bankInfo.bin) + tlv('01', digits);
  const merchantAccount =
    tlv('00', 'A000000727') +
    tlv('01', consumerInfo) +
    tlv('02', 'QRIBFTTA');

  const additionalData = cleanMemo ? tlv('08', cleanMemo) : '';

  const base =
    tlv('00', '01') +
    tlv('01', amount > 0 ? '12' : '11') +
    tlv('38', merchantAccount) +
    tlv('53', '704') +
    (amount > 0 ? tlv('54', String(amount)) : '') +
    tlv('58', 'VN') +
    (additionalData ? tlv('62', additionalData) : '') +
    '6304';

  const crc = crc16CcittFalse(base);
  return {
    payload: base + crc,
    bin: bankInfo.bin,
    shortCode: bankInfo.shortCode,
    cleanMemo,
  };
}
