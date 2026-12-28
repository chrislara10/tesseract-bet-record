import * as XLSX from 'xlsx';
import { buildWorkbook, parseWorkbookBuffer } from './excelIO';
import type { AppState, RefData } from '../types/bet';

type Request = { buffer: ArrayBuffer; ref: RefData } | { state: AppState; format: 'xlsx' | 'csv' };

self.onmessage = ({ data }: MessageEvent<Request>) => {
  try {
    if ('buffer' in data) {
      self.postMessage({ result: parseWorkbookBuffer(data.buffer, data.ref) });
    } else {
      const wb = buildWorkbook(data.state);
      const result = data.format === 'xlsx'
        ? XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
        : '\ufeff' + XLSX.utils.sheet_to_csv(wb.Sheets['Bet Log']);
      self.postMessage({ result });
    }
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Error al procesar el archivo.' });
  }
};
