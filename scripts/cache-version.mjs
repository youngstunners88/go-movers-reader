import {createHash} from 'node:crypto';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export function updateCacheVersion({check = false} = {}) {
  const root = fileURLToPath(new URL('../docs/', import.meta.url));
  const reader = readdirSync(root, {withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name !== 'sw.js').map(entry => entry.name);
  const pages = readdirSync(path.join(root, 'book')).map(name => 'book/' + name);
  function versionOf(files) {
    const hash = createHash('sha256');
    for (const name of files.sort()) {
      hash.update(name + '\0');
      const bytes = readFileSync(path.join(root, name));
      hash.update(bytes.length + '\0');
      hash.update(bytes);
    }
    return hash.digest('hex').slice(0, 16);
  }
  const worker = path.join(root, 'sw.js');
  const source = readFileSync(worker, 'utf8');
  const shellPattern = /const cacheName = cachePrefix \+ '[a-f0-9]{16}';/;
  const bookPattern = /const bookVersion = '[a-f0-9]{16}';/;
  if (!shellPattern.test(source) || !bookPattern.test(source)) throw new Error('Cache version declaration is missing');
  const replacement = source.replace(shellPattern, `const cacheName = cachePrefix + '${versionOf(reader)}';`)
    .replace(bookPattern, `const bookVersion = '${versionOf(pages)}';`);
  if (check) {
    if (source !== replacement) throw new Error('Offline cache version is stale. Run node scripts/cache-version.mjs.');
  } else if (source !== replacement) {
    writeFileSync(worker, replacement);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  updateCacheVersion({check: process.argv.includes("--check")});
}
