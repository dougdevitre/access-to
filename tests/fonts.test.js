'use strict';

// Fonts come from this site. A font loaded from Google (or any other host)
// gives that company the visitor's IP address on every page, Safety included.

const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf-8');
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
const sheets = [...fs.readdirSync(ROOT).filter((f) => f.endsWith('.css')), 'fonts/fonts.css'];

describe('Fonts are served from this site', () => {
  test.each(pages)('%s loads the local fonts and nothing from another host in its head', (page) => {
    const $ = cheerio.load(read(page));
    const hrefs = $('link[rel="stylesheet"]').map((_, el) => $(el).attr('href')).get();
    expect(hrefs).toContain('fonts/fonts.css');

    const loads = $('link[rel~="stylesheet"], link[rel~="preload"], link[rel~="preconnect"], link[rel~="dns-prefetch"]');
    loads.each((_, el) => {
      expect($(el).attr('href')).not.toMatch(/^(https?:)?\/\//);
    });
    $('link[rel~="preload"]').each((_, el) => {
      expect(fs.existsSync(path.join(ROOT, $(el).attr('href')))).toBe(true);
      expect($(el).attr('crossorigin')).toBeDefined(); // without it the font downloads twice
    });
  });

  test.each(sheets)('%s loads nothing from another host', (sheet) => {
    const css = read(sheet).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/url\(\s*['"]?(https?:)?\/\//);
    expect(css).not.toMatch(/@import\s+['"](https?:)?\/\//);
  });

  test('every font file in fonts.css exists, is WOFF2, and none is left over', () => {
    const used = [...read('fonts/fonts.css').matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]);
    const onDisk = fs.readdirSync(path.join(ROOT, 'fonts')).filter((f) => f.endsWith('.woff2'));
    expect(used.sort()).toEqual(onDisk.sort());
    onDisk.forEach((f) => {
      expect(fs.readFileSync(path.join(ROOT, 'fonts', f)).toString('latin1', 0, 4)).toBe('wOF2');
    });
  });

  test('the license ships beside each font', () => {
    ['OFL-dm-sans.txt', 'OFL-dm-serif-display.txt'].forEach((f) => {
      expect(read(`fonts/${f}`)).toMatch(/SIL Open Font License, Version 1\.1/i);
    });
  });
});
