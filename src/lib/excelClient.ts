import type { AppState, RefData } from '../types/bet';

async function processFile<T>(data: object, transfer: Transferable[] = []): Promise<T> {
  const worker = new Worker(new URL('./excel.worker.ts', import.meta.url), { type: 'module' });
  let timer: number | undefined;
  try {
    return await new Promise<T>((resolve,reject) => {
      timer = window.setTimeout(() => reject(new Error('El archivo tardó demasiado en procesarse.')), 60000);
      worker.onmessage = ({data}) => data.error ? reject(new Error(data.error)) : resolve(data.result);
      worker.onerror = () => reject(new Error('No se pudo procesar el archivo.'));
      worker.postMessage(data, transfer);
    });
  } finally {
    window.clearTimeout(timer);
    worker.terminate();
  }
}

export async function readBets(file: File, ref: RefData) {
  const buffer = await file.arrayBuffer();
  return processFile<AppState>({ buffer, ref }, [buffer]);
}

export async function downloadBets(state: AppState, format: 'csv' | 'xlsx') {
  const content = await processFile<ArrayBuffer | string>({ state, format });
  const type = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bet-tracker-' + new Date().toISOString().slice(0,10) + '.' + format;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
