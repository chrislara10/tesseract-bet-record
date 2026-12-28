import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { build, createServer, preview } from 'vite';

// Isolated demo, no .env.local, no requests to production.
for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
const production = process.argv.includes('--production');
const options = {host:'127.0.0.1',port:5387};
const config = {
  envDir:false, logLevel:'error',
  build:{outDir:'node_modules/.cache/vk-browser'},
  preview:options, server:options,
};
if (production) await build(config);
const server = production ? await preview(config) : await createServer(config);
let browser;
try {
  if (!production) await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1600,height:960}});
  page.setDefaultTimeout(12000);
  const errors = [];
  const assets = [];
  page.on('request', req => assets.push(req.url()));
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
  await page.goto(origin);
  const button = name => page.getByRole('button',{name:name === 'Bet Log' ? /^Bet Log/ : name,exact:true}).first();
  const storage = () => page.evaluate(()=>JSON.parse(localStorage.getItem('sportsbookscout_bet_tracker_v1')).bets.length);
  await button('Importar o exportar datos').click();
  const before = await storage();
  assert.equal(before,45);
  if (production) assert.ok(!assets.some(url => /assets\/(excel.worker|genai)-/.test(url)));
  const download = page.waitForEvent('download');
  await button('Exportar a .xlsx').click();
  const path = await (await download).path();
  const file = page.locator('input[type=file][accept*="xlsx"]').first();
  await file.setInputFiles({name:'bad.csv',mimeType:'text/csv',buffer:Buffer.from('a,b\n1,2')});
  await page.getByText(/no contiene apuestas válidas/i).waitFor();
  assert.equal(await storage(),before);
  await file.setInputFiles({name:'test.csv',mimeType:'text/csv',
    buffer:Buffer.from('Date,Sportsbook,Amount,Odds\n'+'2026-12-01,A,10,120\n'.repeat(105))});
  await button('Reemplazar').click();
  await page.getByText('Apuestas importadas: 105').waitFor();
  assert.equal(await storage(),105);
  await button('Bet Log').click();
  await button('Siguiente').click();
  await page.getByText(/Página 2 de 2/).waitFor();
  await file.setInputFiles(path);
  await button('Reemplazar').click();
  await page.getByText('Apuestas importadas: 45').waitFor();
  await page.reload();
  await button('Importar o exportar datos').waitFor();
  assert.equal(await storage(),45);
  for (const name of ['Bet Log','Bankroll','League','Teams','Tags','Team Trends','Ajustes','Summary']) {
    await button(name).click();
    await page.waitForLoadState('networkidle');
  }
  if (production) assert.ok(assets.some(url => url.includes('assets/excel.worker-')));
  assert.deepEqual(errors,[]);
  console.log('OK: worker XLSX / CSV, invalid file, pagination, persisted restore, 8 views');
} finally {
  await browser?.close();
  if (production) server.httpServer.close();
  else await server.close();
}
