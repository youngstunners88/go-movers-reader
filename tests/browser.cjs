'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root = path.resolve(__dirname, '../docs');
const prefix = '/go-movers-2018/';
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg'
};

function serve(state) {
  return http.createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    if (!pathname.startsWith(prefix)) {
      response.writeHead(404).end();
      return;
    }
    const relative = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) {
      response.writeHead(404).end();
      return;
    }
    if (relative === state.unavailable) {
      response.writeHead(503).end();
      return;
    }
    try {
      const bytes = await fs.readFile(file);
      response.writeHead(200, {'Content-Type': mime[path.extname(file)], 'Cache-Control': 'no-store'});
      response.end(bytes);
    } catch {
      response.writeHead(404).end();
    }
  });
}

const button = (page, name) => page.getByRole('button', {name, exact:true});
const verifyImage = page => page.locator('#paper img').evaluate(img => img.decode());
const go = async (page, number) => {
  await page.locator('#page').fill(String(number));
  await page.locator('#page').press('Enter');
  await verifyImage(page);
};

async function desktop(page, context, url, state) {
  const errors = [];
  const external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const urlObject = new URL(request.url());
    if (urlObject.protocol === 'http:' && !request.url().startsWith(url)) external.push(request.url());
    if (urlObject.protocol === 'https:') external.push(request.url());
  });
  await page.goto(url);
  await verifyImage(page);
  const manifest = await (await context.newCDPSession(page)).send('Page.getAppManifest');
  assert.match(manifest.url, /manifest\.webmanifest$/);
  assert.deepEqual(manifest.errors.filter(error => error.critical), []);

  await button(page, 'Contents').click();
  await button(page, 'Unit 1 · My toys 4').click();
  await page.locator('.target').first().click();
  assert.equal(await page.locator('#answer-value').textContent(), 'bed');
  await page.locator('.target').first().click();
  assert.ok(await page.locator('#answer-pop').isHidden());
  await page.goBack();
  assert.equal(await page.locator('#page').inputValue(), '1');

  await page.locator('summary').click();
  const file = page.waitForEvent('download');
  await page.getByRole('link', {name:'Download ebook',exact:true}).click();
  const downloaded = await file;
  assert.equal(downloaded.suggestedFilename(), 'Go-Movers-2018.html');
  const localFile = await downloaded.path();
  const a = createHash('sha256').update(await fs.readFile(localFile)).digest('hex');
  const b = createHash('sha256').update(await fs.readFile(path.join(root, 'download/Go-Movers-2018.html'))).digest('hex');
  assert.equal(a, b);

  state.unavailable = 'book/page-083.jpg';
  await button(page, 'Save app for offline use').click();
  await page.getByText('Could not save every page.', {exact:false}).waitFor();
  state.unavailable = null;
  await button(page, 'Save app for offline use').click();
  await page.getByText('All pages are saved for offline reading on this device.', {exact:true}).waitFor({timeout:60000});
  await context.setOffline(true);
  await page.reload();
  await verifyImage(page);

  const {pages} = await page.evaluate(() => fetch('./book-data.json').then(response => response.json()));
  let checked = 0;
  for (const [index, model] of pages.entries()) {
    const inspected = await page.evaluate(async ({index, model}) => {
      const input = document.getElementById('page');
      input.value = index + 1;
      input.dispatchEvent(new Event('change'));
      const image = document.querySelector('#paper img');
      await image.decode();
      if (image.naturalWidth !== model.size[0] || image.naturalHeight !== model.size[1]) throw Error('Incorrect image dimensions');
      const answers = model.groups.flatMap(group => group.items.map(([, answer]) => answer));
      const chips = [...document.querySelectorAll('.answer-chip')];
      if (chips.length !== answers.length) throw Error('Answer count mismatch');
      chips.forEach((chip, i) => {
        chip.click();
        if (document.getElementById('answer-value').textContent !== answers[i]) throw Error('Reveal mismatch');
        chip.click();
        if (chip.getAttribute('aria-pressed') !== 'false') throw Error('Hide mismatch');
      });
      return chips.length;
    }, {index, model});
    checked += inspected;
  }
  assert.equal(checked, 596);
  await go(page, 39);
  await page.getByRole('link', {name:'View the picture on page 38'}).click();
  assert.equal(await page.locator('#page').inputValue(), '38');
  await page.goBack();
  assert.equal(await page.locator('#page').inputValue(), '39');
  await page.getByRole('link', {name:'Open the photographed key'}).click();
  assert.equal(await page.locator('#page').inputValue(), '107');

  await context.setOffline(false);
  const temporary = path.join(path.dirname(localFile), 'Go-Movers-2018.html');
  await fs.copyFile(localFile, temporary);
  await page.goto(pathToFileURL(temporary).href + '#page-55');
  await verifyImage(page);
  await page.locator('.target').first().click();
  assert.equal(await page.locator('#answer-value').textContent(), 'headache');
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('Desktop passed. The downloadable file works, offline retry recovered, and all 118 hosted pages and 596 reveals work with the network disabled.');
}

async function phone(page, url) {
  await page.goto(url + '#page-13');
  await verifyImage(page);
  await page.locator('.target[data-kind=match]').first().tap();
  assert.equal(await page.locator('#answer-value').textContent(), 'A');
  await button(page, 'Dismiss').tap();
  await button(page, 'Zoom in').tap();
  assert.ok(await page.locator('#surface').evaluate(el => el.scrollWidth > el.clientWidth));
  await button(page, 'Fit page to width').tap();
  await page.locator('summary').tap();
  const menu = await page.locator('.download-options').boundingBox();
  assert.ok(menu.x >= 0 && menu.x + menu.width <= 320);
  const download = page.waitForEvent('download');
  await page.getByRole('link', {name:'Download ebook',exact:true}).tap();
  assert.equal((await download).suggestedFilename(), 'Go-Movers-2018.html');
  console.log('Phone touch passed at 320 px. Matching, zoom, the download menu, and the download work.');
}

(async () => {
  const state = {unavailable:null};
  const server = serve(state);
  await new Promise((resolve,reject) => server.listen(0, '127.0.0.1', resolve).once('error',reject));
  const url = `http://127.0.0.1:${server.address().port}${prefix}`;
  try {
    const mode = process.argv[2];
    const mobile = mode === 'mobile';
    const executablePath = process.env.CHROMIUM_PATH;
    const browser = await chromium.launch({
      executablePath,
      args: process.env.CHROMIUM_SINGLE_PROCESS === '1' ? ['--no-zygote','--single-process','--disable-gpu'] : []
    });
    try {
      const context = await browser.newContext(mobile
        ? {viewport:{width:320,height:760}, isMobile:true, hasTouch:true, acceptDownloads:true}
        : {viewport:{width:1280,height:900}, acceptDownloads:true});
      const page = await context.newPage();
      if (mobile) await phone(page, url);
      else await desktop(page, context, url, state);
    } finally {
      await browser.close();
    }
  } finally {
    server.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1});
