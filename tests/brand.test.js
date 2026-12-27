'use strict';

// Header bands are public images that documents and emails link to. Each one
// belongs to a public project, has the size the documents expect, and is listed
// in brand/README.md with the words it shows.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'brand/header-bands');
const repos = JSON.parse(fs.readFileSync(path.join(ROOT, '.github/config/repos.json'), 'utf-8')).repos;
const readme = fs.readFileSync(path.join(ROOT, 'brand/README.md'), 'utf-8');

describe('header bands', () => {
  test.each(fs.readdirSync(DIR))('%s is a 1600 by 300 PNG for a public project, listed in the README', (file) => {
    const project = repos.find((r) => `${r.name}.png` === file);
    expect(project).toBeDefined();
    expect(project.visibility).toBe('public');
    expect(readme).toContain(`https://dougdevitre.org/brand/header-bands/${file}`);

    const png = fs.readFileSync(path.join(DIR, file));
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1600, 300]);
  });
});
