/**
 * "Open the web app" links.
 *
 * A skill that also runs as a web app has `live_url` on its `status: skill`
 * entry in repos.json. render-hub.sh then gives its card in about.html a
 * second button, "Open the web app", beside "Install in Claude", sets
 * `web_app` in the homepage data so app.js shows the same two buttons in the
 * detail sheet, and marks its README directory row "web app".
 *
 * The card keeps its link to the skill's hub page, and the homepage door
 * keeps leading there: that page works without JavaScript and offers both
 * ways in, while the web apps themselves need JavaScript. The hub page says
 * so too: it carries the button under its hero text and a project card for
 * the web app.
 *
 * Any other project with a live_url (a live app, a beta, a pilot site) keeps
 * its own call to action, as before.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const cheerio = require('cheerio');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf-8');
const registry = JSON.parse(read('.github/config/repos.json'));
const listed = registry.repos.filter((r) => r.role !== 'hub' && r.listed !== false);
const isSkill = (r) => (r.status || 'skill') === 'skill';
const withWebApp = listed.filter((r) => isSkill(r) && r.live_url);
const skillsWithout = listed.filter((r) => isSkill(r) && !r.live_url);
const otherLive = listed.filter((r) => !isSkill(r) && r.live_url);
const title = (r) => r.title || `Access to ${r.pillar[0].toUpperCase()}${r.pillar.slice(1)}`;

const LABEL = 'Open the web app';
const generator = read('.github/scripts/render-hub.sh');
const HELP = (generator.match(/^WEB_APP_HELP="([^"]+)"$/m) || [])[1];

/** The link's visible words, without its decorative arrow. */
const visibleText = ($, a) => {
  const copy = $(a).clone();
  copy.find('[aria-hidden="true"]').remove();
  return copy.text().replace(/\s+/g, ' ').trim();
};

/** Checks every "Open the web app" link must pass, wherever it sits. */
function expectWebAppLink($, a, r) {
  expect($(a).attr('href')).toBe(r.live_url);
  expect(visibleText($, a)).toBe(LABEL);
  expect($(a).attr('target')).toBe('_blank');
  expect($(a).attr('rel') || '').toContain('noopener');
  // Label in name: the accessible name starts with the visible words, names
  // the project and says a new tab opens.
  const label = $(a).attr('aria-label') || '';
  expect(label.startsWith(LABEL)).toBe(true);
  expect(label).toContain(title(r));
  expect(label).toContain('(opens in a new tab)');
  // Keyboard-reachable: a real link that is not taken out of the tab order.
  expect($(a).attr('tabindex')).toBeUndefined();
  // A describing line, when named, exists exactly once on the page.
  const describedBy = $(a).attr('aria-describedby');
  if (describedBy) expect($(`[id="${describedBy}"]`).length).toBe(1);
}

describe('Open the web app', () => {
  test('the generator names its label and help line once', () => {
    expect(generator).toMatch(/^WEB_APP_LABEL="Open the web app"$/m);
    expect(HELP).toBeTruthy();
  });

  describe('project cards (about.html)', () => {
    const $ = cheerio.load(read('about.html'));
    const card = (r) => $('#pillars .pillar-card').filter((_, el) => $(el).find('h2').text() === title(r));

    test('a skill with a web app shows the button, its help line and its other links', () => {
      withWebApp.forEach((r) => {
        const c = card(r);
        expect(c.length).toBe(1);
        const a = c.find('a.web-app-link');
        expect(a.length).toBe(1);
        expectWebAppLink($, a, r);
        expect($(`#${a.attr('aria-describedby')}`).text()).toBe(HELP);
        // The hub page link stays, and the web address is not linked a second time.
        if (r.page) expect(c.find(`a.pillar-link[href="${r.page}"]`).length).toBe(1);
        expect(c.find(`a[href="${r.live_url}"]`).length).toBe(1);
        // "Open the web app" comes before "Install in Claude".
        if (r.install_zip) {
          const order = c.find('a.web-app-link, a.install-link').map((_, el) => $(el).attr('class')).get();
          expect(order).toEqual(['web-app-link', 'install-link']);
        }
      });
    });

    test('a skill without a web app has no button', () => {
      skillsWithout.forEach((r) => expect(card(r).find('.web-app, a.web-app-link').length).toBe(0));
    });

    test('any other project with a live_url keeps its own call to action', () => {
      otherLive.forEach((r) => {
        const c = card(r);
        expect(c.find('.web-app, a.web-app-link').length).toBe(0);
        const a = c.find(`a.pillar-link[href="${r.live_url}"]`);
        expect(a.length).toBe(1);
        expect(a.text()).toContain(r.cta || 'Open');
      });
    });

    test('ids of the help lines are unique', () => {
      const ids = $('.web-app-help').map((_, el) => $(el).attr('id')).get();
      expect(new Set(ids).size).toBe(ids.length);
    });

    test('the skills explainer points to the button only while a skill has a web app', () => {
      expect($('#how-it-works .explainer-header').text().includes(LABEL)).toBe(withWebApp.length > 0);
    });
  });

  describe('homepage (index.html + app.js)', () => {
    const $ = cheerio.load(read('index.html'));
    const data = JSON.parse($('#app-data').text());
    const js = read('app.js');

    test('embedded data marks exactly the skills with a web app', () => {
      listed.forEach((r) => {
        const p = data.projects.find((x) => x.id === r.name);
        expect(p.web_app).toBe(withWebApp.includes(r));
        expect(p.live).toBe(r.live_url || null);
        expect(p.cta).toBe(withWebApp.includes(r) ? LABEL : (r.cta || 'Open the app'));
      });
    });

    test('the door of a skill with a web app leads to its hub page, which works without JavaScript', () => {
      withWebApp.filter((r) => r.page).forEach((r) => {
        const door = $(`a.door[data-id="${r.name}"]`);
        expect(door.attr('href')).toBe(r.page);
        expect(door.attr('target')).toBeUndefined();
      });
    });

    test('the door of any other project with a live_url still opens it', () => {
      otherLive.forEach((r) => expect($(`a.door[data-id="${r.name}"]`).attr('href')).toBe(r.live_url));
    });

    test('app.js names the button for screen readers and adds the same help line as the card', () => {
      expect(js).toMatch(/if \(p\.web_app\)/);
      expect(js).toContain("p.cta + ': ' + p.title + ' (opens in a new tab)'");
      expect(js).toContain(`'${HELP}'`);
    });

    test('the sheet shows the web app first, then the hub page, then the install link', () => {
      const at = (s) => { const i = js.indexOf(s); expect(i).toBeGreaterThan(-1); return i; };
      expect(at('if (p.live)')).toBeLessThan(at('if (p.page)'));
      expect(at('if (p.page)')).toBeLessThan(at('if (p.install)'));
    });
  });

  describe('README project directory', () => {
    const rows = read('README.md').split('\n');
    const row = (r) => rows.find((l) => l.startsWith(`| [${r.name}](`) || l.startsWith(`| ${r.name} `));

    test('a skill with a web app is marked "web app"', () => {
      withWebApp.forEach((r) => expect(row(r)).toContain(`· [web app ↗](${r.live_url})`));
    });

    test('any other project with a live_url is marked "live"', () => {
      otherLive.forEach((r) => expect(row(r)).toContain(`· [live ↗](${r.live_url})`));
    });
  });

  describe('the skill’s own hub page says so too', () => {
    withWebApp.filter((r) => r.page).forEach((r) => {
      describe(r.page, () => {
        const $ = cheerio.load(read(r.page));

        test('the button sits under the hero text, with a help line', () => {
          const a = $('.pillar-hero a.web-app-link');
          expect(a.length).toBe(1);
          expectWebAppLink($, a, r);
          expect($(`#${a.attr('aria-describedby')}`).text().trim().length).toBeGreaterThan(10);
        });

        test('the Projects section has a card for the web app', () => {
          const cards = $('.project-list .project-card').filter((_, el) => $(el).find(`h3 a[href="${r.live_url}"]`).length === 1);
          expect(cards.length).toBe(1);
          const a = cards.find('.project-actions a.web-app-link');
          expect(a.length).toBe(1);
          expectWebAppLink($, a, r);
          expect(cards.find('.project-desc').text().trim().length).toBeGreaterThan(40);
          // The heading link says a new tab opens, and starts with its visible words.
          const h = cards.find('h3 a');
          expect(h.attr('rel') || '').toContain('noopener');
          expect((h.attr('aria-label') || '').startsWith(h.text().trim())).toBe(true);
          expect(h.attr('aria-label')).toContain('(opens in a new tab)');
        });

        test('every link to the web app opens safely in a new tab', () => {
          const links = $(`a[href="${r.live_url}"], a[href^="${r.live_url}/"]`);
          expect(links.length).toBeGreaterThanOrEqual(2);
          links.each((_, a) => {
            expect($(a).attr('target')).toBe('_blank');
            expect($(a).attr('rel') || '').toContain('noopener');
          });
        });

        test('ids on the page stay unique', () => {
          const ids = $('[id]').map((_, el) => $(el).attr('id')).get();
          expect(new Set(ids).size).toBe(ids.length);
        });
      });
    });
  });

  describe('styles hold in light mode, dark mode and print', () => {
    const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const bodies = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => m[1].split(',').map((s) => s.trim()).includes('.web-app-link'))
      .map((m) => m[2]);

    test('the button is a 44px touch target', () => {
      expect(bodies[0]).toMatch(/min-height:\s*44px/);
    });

    test('text and background are theme tokens, so contrast holds in dark mode', () => {
      expect(bodies[0]).toMatch(/(?:^|;)\s*color:\s*var\(--color-bg\)/);
      expect(bodies[0]).toMatch(/background:\s*var\(--color-text\)/);
      expect(css).toMatch(/\.web-app-link:hover\s*\{[^}]*background:\s*var\(--color-btn-hover\)/);
      expect(css).toMatch(/\.web-app-help\s*\{[^}]*color:\s*var\(--color-muted\)/);
    });

    test('print gives it dark text, because printers leave out the dark background', () => {
      const print = css.slice(css.indexOf('@media print'));
      expect(print).toMatch(/\.web-app-link\s*\{[^}]*background:\s*none;[^}]*color:\s*#000/);
    });
  });
});

/**
 * The rule itself, run on a copy of the hub with a changed registry, so it is
 * checked whatever the real registry holds today.
 */
describe('render-hub.sh rule for a skill with a web app', () => {
  let dir;
  const WEB = 'https://example-skill.test';

  /** Copy the generator, its config and its three target files; apply `edit`; render; return the pages. */
  function render(edit) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-web-app-'));
    fs.cpSync(path.join(ROOT, '.github/scripts'), path.join(dir, '.github/scripts'), { recursive: true });
    fs.cpSync(path.join(ROOT, '.github/config'), path.join(dir, '.github/config'), { recursive: true });
    ['about.html', 'index.html', 'README.md'].forEach((f) => fs.copyFileSync(path.join(ROOT, f), path.join(dir, f)));
    const file = path.join(dir, '.github/config/repos.json');
    const reg = JSON.parse(fs.readFileSync(file, 'utf-8'));
    edit(reg);
    fs.writeFileSync(file, JSON.stringify(reg, null, 2));
    execFileSync(path.join(dir, '.github/scripts/render-hub.sh'), { encoding: 'utf-8', stdio: 'pipe' });
    const about = cheerio.load(fs.readFileSync(path.join(dir, 'about.html'), 'utf-8'));
    const home = cheerio.load(fs.readFileSync(path.join(dir, 'index.html'), 'utf-8'));
    return {
      about,
      home,
      data: JSON.parse(home('#app-data').text()),
      readme: fs.readFileSync(path.join(dir, 'README.md'), 'utf-8'),
      card: (r) => about('#pillars .pillar-card').filter((_, el) => about(el).find('h2').text() === title(r)),
    };
  }
  afterEach(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); dir = null; });

  // A public skill with a hub page and an install file, by name, so the edits below find it in the copy.
  const sample = listed.find((r) => isSkill(r) && r.page && r.install_zip && (r.visibility || 'public') === 'public');
  const pick = (reg) => reg.repos.find((r) => r.name === sample.name);
  const clear = (reg) => reg.repos.forEach((r) => { if (isSkill(r)) delete r.live_url; });

  test('the registry has a public skill with a hub page and an install file to test with', () => {
    expect(sample).toBeDefined();
  });

  test('with no live_url on any skill, no card, door or data entry mentions a web app', () => {
    const out = render(clear);
    expect(out.about('.web-app, a.web-app-link').length).toBe(0);
    expect(out.data.projects.some((p) => p.web_app)).toBe(false);
    expect(out.readme).not.toContain('[web app ↗]');
    expect(out.card(sample).find(`a.pillar-link[href="${sample.page}"]`).length).toBe(1);
  });

  test('adding live_url to a skill adds the button and keeps the hub page link, the install link and the door', () => {
    const out = render((reg) => { clear(reg); pick(reg).live_url = WEB; });
    const c = out.card(sample);
    expect(c.find('a.web-app-link').attr('href')).toBe(WEB);
    expect(c.find(`a.pillar-link[href="${sample.page}"]`).length).toBe(1);
    expect(c.find('a.install-link').length).toBe(1);
    expect(c.find('a.pillar-link[target="_blank"]').length).toBe(0);
    expect(out.about('a.web-app-link').length).toBe(1);

    const door = out.home(`a.door[data-id="${sample.name}"]`);
    expect(door.attr('href')).toBe(sample.page);
    expect(door.attr('target')).toBeUndefined();

    const p = out.data.projects.find((x) => x.id === sample.name);
    expect(p).toMatchObject({ web_app: true, live: WEB, cta: LABEL, page: sample.page });
    expect(out.data.projects.filter((x) => x.web_app).length).toBe(1);
    expect(out.readme).toContain(`[${sample.name}](https://github.com/${registry.owner}/${sample.name}) · [web app ↗](${WEB})`);
  });

  test('a skill with a web app and no hub page: the door opens the web app in a new tab', () => {
    const out = render((reg) => { clear(reg); const r = pick(reg); r.live_url = WEB; delete r.page; });
    const c = out.card(sample);
    expect(c.find('a.web-app-link').attr('href')).toBe(WEB);
    expect(c.find('a.pillar-link').length).toBe(0);
    const door = out.home(`a.door[data-id="${sample.name}"]`);
    expect(door.attr('href')).toBe(WEB);
    expect(door.attr('target')).toBe('_blank');
    expect(door.attr('rel')).toContain('noopener');
  });

  test('a live app keeps its own call to action and gets no web app button', () => {
    const out = render((reg) => {
      clear(reg);
      const r = pick(reg);
      r.status = 'live';
      r.live_url = WEB;
      r.cta = 'Find help near you';
    });
    const c = out.card(sample);
    expect(c.find('.web-app, a.web-app-link').length).toBe(0);
    const a = c.find(`a.pillar-link[href="${WEB}"]`);
    expect(a.length).toBe(1);
    expect(a.text()).toContain('Find help near you');
    expect(out.home(`a.door[data-id="${sample.name}"]`).attr('href')).toBe(WEB);
    const p = out.data.projects.find((x) => x.id === sample.name);
    expect(p).toMatchObject({ web_app: false, live: WEB, cta: 'Find help near you' });
    expect(out.readme).toContain(`· [live ↗](${WEB})`);
  });
});
