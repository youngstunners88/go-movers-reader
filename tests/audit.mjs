import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {Script} from 'node:vm';
import {updateCacheVersion} from "../scripts/cache-version.mjs";

const root = new URL('../docs/', import.meta.url);
updateCacheVersion({check: true});
const read = name => readFileSync(new URL(name, root));
const html = read('index.html').toString();
const download = read('download/Go-Movers-2018.html').toString();
const data = JSON.parse(read('book-data.json'));
const embedded = JSON.parse(download.match(/<script type="application\/json" id="book-data">([\s\S]*?)<\/script>/)[1]);
const manifest = JSON.parse(read('manifest.webmanifest'));
const matchPages = new Set();
let answers = 0;

assert.equal(data.pages.length, 118);
assert.equal(data.pages.filter(page => page.photo).length, 13);
assert.deepEqual(data.contents, embedded.contents);
assert.equal(readdirSync(new URL('book/', root)).length, 118);
assert.equal(manifest.start_url, './');
assert.equal(manifest.scope, './');
for (const icon of manifest.icons) {
  const bytes = read(icon.src);
  const size = Number(icon.sizes.split('x')[0]);
  assert.equal(bytes.readUInt32BE(16), size);
  assert.equal(bytes.readUInt32BE(20), size);
}
for (const [i, page] of data.pages.entries()) {
  const [width, height] = page.coords;
  assert.equal(page.image, `book/page-${String(i + 1).padStart(3, '0')}.jpg`);
  const {image, ...offlinePage} = embedded.pages[i];
  assert.deepEqual({...page, image: undefined}, {...offlinePage, image: undefined});
  const scan = read(page.image);
  assert.ok(scan.equals(Buffer.from(image, 'base64')), page.image);
  assert.equal(scan.readUInt16BE(0), 0xffd8);
  assert.equal(scan.readUInt16BE(scan.length - 2), 0xffd9);
  for (const [dest] of page.links) assert.ok(data.pages[dest - 1]);
  if (page.key) assert.ok(data.pages[page.key - 1].photo);
  for (const group of page.groups) {
    assert.ok(group.title && group.items.length);
    for (const [label, answer, rect, kind, choices] of group.items) {
      assert.ok(label && answer && !answer.includes('The supplied key covers'));
      if (kind === 'match') matchPages.add(i + 1);
      if (choices) assert.equal(choices.filter(([, correct]) => correct).length, 1);
      for (const [x, y, w, h] of [rect, ...(choices?.map(([r]) => r) ?? [])].filter(Boolean)) {
        assert.ok(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= width && y + h <= height);
      }
      answers++;
    }
  }
}
assert.equal(answers, 596);
assert.deepEqual([...matchPages], [13, 15, 41, 51, 61, 71, 82]);
assert.match(html, /Content-Security-Policy/);
assert.match(html, /download="Go-Movers-2018.html"/);
const inline = download.match(/<script>([\s\S]*?)<\/script>/)[1];
const hash = createHash('sha256').update(inline).digest('base64');
assert.ok(download.includes('sha256-' + hash));
new Script(inline);
for (const script of ['reader.js', 'downloads.js', 'sw.js']) new Script(read(script).toString());
for (const file of [html, download, read('reader.js').toString(), read('downloads.js').toString(), read('sw.js').toString()]) {
  assert.doesNotMatch(file, /\b(?:gh[pousr]_[A-Za-z0-9]{25,}|github_pat_[A-Za-z0-9_]{30,})\b/);
}
console.log(`Audit passed for ${data.pages.length} matching web and download pages and ${answers} answer reveals.`);
