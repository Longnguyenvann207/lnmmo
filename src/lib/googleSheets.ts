import { GoogleAuthProvider, reauthenticateWithPopup, signInWithPopup, linkWithPopup } from 'firebase/auth';
import { auth } from './firebase';

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

const sheetsGoogleProvider = new GoogleAuthProvider();
for (const scope of SHEETS_SCOPES) {
  sheetsGoogleProvider.addScope(scope);
}
sheetsGoogleProvider.setCustomParameters({ prompt: 'consent select_account' });

// Strictly in-memory token cache (never stored in localStorage / sessionStorage)
let cachedSheetsAccessToken: string | null = null;
let cachedSheetsEmail: string | null = null;

export function getSheetsAccessToken(): string | null {
  return cachedSheetsAccessToken;
}

export function getSheetsConnectedEmail(): string | null {
  return cachedSheetsEmail;
}

export function clearSheetsAccessToken(): void {
  cachedSheetsAccessToken = null;
  cachedSheetsEmail = null;
}

/**
 * Connect Google Sheets using the existing Firebase Auth instance.
 * Preserves the signed-in Admin session when Google is already linked.
 */
export async function connectGoogleSheets(): Promise<{ accessToken: string; email: string }> {
  const currentUser = auth.currentUser;
  let result;

  if (currentUser) {
    const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');
    if (hasGoogleProvider) {
      result = await reauthenticateWithPopup(currentUser, sheetsGoogleProvider);
    } else {
      try {
        result = await linkWithPopup(currentUser, sheetsGoogleProvider);
      } catch (err) {
        const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code: unknown }).code) : '';
        if (code === 'auth/credential-already-in-use' || code === 'auth/provider-already-linked') {
          result = await signInWithPopup(auth, sheetsGoogleProvider);
        } else {
          throw err;
        }
      }
    }
  } else {
    result = await signInWithPopup(auth, sheetsGoogleProvider);
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Không lấy được quyền truy cập Google Sheets. Vui lòng thử kết nối lại.');
  }

  cachedSheetsAccessToken = credential.accessToken;
  cachedSheetsEmail = result.user.email || currentUser?.email || '';
  return { accessToken: cachedSheetsAccessToken, email: cachedSheetsEmail };
}

export interface SheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: Array<{ sheetId: number; title: string }>;
}

/**
 * Extract spreadsheet ID from a full Google Sheets URL or return trimmed ID.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return /^[a-zA-Z0-9-_]{20,}$/.test(trimmed) ? trimmed : '';
}

function escapeA1SheetName(name: string): string {
  return `'${name.replace(/'/g, "''")}'`;
}

export class SheetsApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
  }
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    clearSheetsAccessToken();
    throw new SheetsApiError('Phiên kết nối Google Sheets đã hết hạn. Vui lòng bấm kết nối lại.', 401);
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  if (text) {
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // non-JSON response
    }
  }

  if (!res.ok) {
    const apiMsg =
      typeof json.error === 'object' && json.error !== null && 'message' in json.error
        ? String((json.error as { message: unknown }).message)
        : `Lỗi Google Sheets (${res.status}).`;
    throw new SheetsApiError(apiMsg, res.status);
  }

  return json as T;
}

export async function getSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string,
): Promise<SheetMetadata> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`;
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(url, accessToken);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Bảng tính Google Sheets',
    spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || '',
      }))
      .filter((s) => Boolean(s.title)),
  };
}

export interface SheetTabPayload {
  tabName: string;
  headers: string[];
  rows: Array<Array<string | number | boolean>>;
}

export async function createBackupSpreadsheet(
  title: string,
  tabNames: string[],
  accessToken: string,
): Promise<SheetMetadata> {
  const body = {
    properties: { title },
    sheets: tabNames.map((name) => ({
      properties: {
        title: name,
        gridProperties: { frozenRowCount: 1 },
      },
    })),
  };

  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}`,
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || '',
      }))
      .filter((s) => Boolean(s.title)),
  };
}

/**
 * Sync selected datasets into a Google Spreadsheet.
 * Fetches metadata first so localized default sheet names are never hardcoded.
 */
export async function syncTabsToSpreadsheet(
  spreadsheetId: string,
  tabs: SheetTabPayload[],
  accessToken: string,
): Promise<{ metadata: SheetMetadata; writtenTabs: Array<{ tabName: string; rowCount: number }> }> {
  if (tabs.length === 0) {
    throw new Error('Vui lòng chọn ít nhất một nhóm dữ liệu để đồng bộ.');
  }

  let metadata = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  const existingTitles = new Set(metadata.sheets.map((s) => s.title));

  // Ensure every target tab exists
  const missingTabs = tabs.filter((t) => !existingTitles.has(t.tabName));
  if (missingTabs.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: {
              properties: {
                title: t.tabName,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      },
    );
    metadata = await getSpreadsheetMetadata(spreadsheetId, accessToken);
  }

  // Clear existing data in target tabs first
  const clearRanges = tabs.map((t) => escapeA1SheetName(t.tabName));
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ ranges: clearRanges }),
    },
  );

  // Write headers + rows with valueInputOption=RAW (prevents formula injection & keeps numbers numeric)
  const dataPayload = tabs.map((t) => ({
    range: `${escapeA1SheetName(t.tabName)}!A1`,
    values: [t.headers, ...t.rows],
  }));

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: dataPayload,
      }),
    },
  );

  // Style header rows cleanly (dark navy header, bold white text, frozen top row)
  const sheetIdByTitle = new Map<string, number>();
  for (const s of metadata.sheets) sheetIdByTitle.set(s.title, s.sheetId);

  const styleRequests = tabs
    .map((t) => {
      const sheetId = sheetIdByTitle.get(t.tabName);
      if (sheetId === undefined) return null;
      return [
        {
          updateSheetProperties: {
            properties: {
              sheetId,
              gridProperties: { frozenRowCount: 1 },
            },
            fields: 'gridProperties.frozenRowCount',
          },
        },
        {
          repeatCell: {
            range: {
              sheetId,
              startRowIndex: 0,
              endRowIndex: 1,
              startColumnIndex: 0,
              endColumnIndex: t.headers.length,
            },
            cell: {
              userEnteredFormat: {
                backgroundColor: { red: 0.067, green: 0.094, blue: 0.153 },
                textFormat: {
                  bold: true,
                  foregroundColor: { red: 0.83, green: 0.686, blue: 0.216 },
                },
              },
            },
            fields: 'userEnteredFormat(backgroundColor,textFormat)',
          },
        },
      ];
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .flat();

  if (styleRequests.length > 0) {
    try {
      await sheetsFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ requests: styleRequests }),
        },
      );
    } catch {
      // Non-critical visual formatting
    }
  }

  return {
    metadata,
    writtenTabs: tabs.map((t) => ({ tabName: t.tabName, rowCount: t.rows.length })),
  };
}
