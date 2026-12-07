// Loading of the tracking spreadsheet through the Google Sheets REST API.

import { spreadsheetId } from '../config/env';

interface SheetGrid {
  title: string;
  /** Row-major grid of cell text, already resolved to display strings. */
  values: string[][];
}

/** Thrown when the Google Sheets API rejects the request, typically due to an expired token. */
export class SheetsAuthError extends Error {}

// Thin wrapper around fetch for the Sheets API that turns auth failures into SheetsAuthError.
async function sheetsFetch(path: string, accessToken: string): Promise<unknown> {
  const response = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401 || response.status === 403) {
    throw new SheetsAuthError('Zugriff auf Google Sheets abgelehnt. Bitte erneut anmelden.');
  }
  if (!response.ok) {
    throw new Error(`Google Sheets API Fehler (${response.status})`);
  }
  return response.json();
}

/** Number of rows fetched from each sheet (rows 1-100); the parsers never look beyond this. */
export const MAX_SHEET_ROWS = 100;

/** Fetches rows 1-100 of every sheet (year) in the spreadsheet, using the owner's OAuth token. */
export async function fetchAllYearSheets(accessToken: string): Promise<SheetGrid[]> {
  const metadata = (await sheetsFetch(`${spreadsheetId}`, accessToken)) as {
    sheets: { properties: { title: string } }[];
  };
  const titles = metadata.sheets.map((sheet) => sheet.properties.title);

  // Sheet titles are quoted and URL-encoded because they may contain spaces or special characters
  const ranges = titles.map((title) => `ranges=${encodeURIComponent(`'${title}'!1:${MAX_SHEET_ROWS}`)}`).join('&');
  // One batch request for all sheets, with dates as the sheet's display text
  const batch = (await sheetsFetch(
    `${spreadsheetId}/values:batchGet?${ranges}&dateTimeRenderOption=FORMATTED_STRING`,
    accessToken,
  )) as { valueRanges: { values?: string[][] }[] };

  return titles.map((title, index) => ({
    title,
    values: batch.valueRanges[index]?.values ?? [],
  }));
}
