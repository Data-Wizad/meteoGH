import { convertRecordsToCsv } from './haversine.ts';

export function downloadCsvFile(filename: string, rows: Record<string, unknown>[]) {
  const csv = convertRecordsToCsv(rows);
  if (!csv) return;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
