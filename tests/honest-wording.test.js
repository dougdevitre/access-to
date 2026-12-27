/**
 * Pages say what works today. Each check here covers a promise that was on the
 * site and was not true: an email sign-up that always claimed success, a planned
 * platform described as running, and features a skill does not have.
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const cheerio = require('cheerio');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
const text = (f, selector = 'main') => cheerio.load(read(f))(selector).text().replace(/\s+/g, ' ');
const repos = JSON.parse(read('.github/config/repos.json')).repos;

describe('claims no tool can keep', () => {
  test.each(pages)('%s has no round-the-clock support or compliance promise', (page) => {
    const all = cheerio.load(read(page))('body').text();
    expect(all).not.toMatch(/24\/7/);
    expect(all).not.toMatch(/Fair Housing[ -](safe|compliant)/i);
    expect(read(page)).not.toMatch(/Fair Housing-safe/i);
    expect(all).not.toMatch(/checked for compliance/i);
  });
});

describe('safety page', () => {
  test('gives 911 and 988 at the top and says it is not a hotline', () => {
    const hero = text('safety.html', '.pillar-hero');
    expect(hero).toContain('In danger now? Call 911. For crisis support, call or text 988.');
    expect(hero).toContain('not a hotline');
  });
});

describe('seniors page', () => {
  test('says the platform is a design that no one uses', () => {
    expect(text('seniors.html', '.pillar-hero')).toMatch(/only a design, and no one uses it today/);
    expect(text('seniors.html')).toContain('We do not claim HIPAA compliance.');
    expect(text('seniors.html', '.capabilities h2')).toMatch(/Planned Platform Would/);
    expect(read('seniors.html')).not.toMatch(/HIPAA-aligned/);
  });
});

describe('health and jobs pages', () => {
  test('health promises no plan comparison or provider search', () => {
    const body = read('health.html');
    expect(body).not.toMatch(/Provider Search|Coverage Comparison|Medicare Advantage|in-network/);
    expect(text('health.html')).toContain('It does not compare insurance plans or search for doctors.');
  });

  test('jobs names the one county with local detail and does not claim the rest', () => {
    expect(read('jobs.html')).not.toMatch(/all 114|each of Missouri's 114|every Missouri county/);
    expect(text('jobs.html')).toContain('Local detail covers St. Charles County so far.');
  });
});

describe('project descriptions', () => {
  const find = (name) => repos.find((r) => r.name === name);

  test('food says its map and event list are sample data', () => {
    expect(find('access-to-food').description).toMatch(/sample data/);
    expect(find('access-to-food').cta).not.toMatch(/near you/i);
  });

  test('civics does not claim all 50 states', () => {
    expect(find('access-to-civics').description).not.toMatch(/all 50/);
  });
});

describe('support box', () => {
  const withBox = pages.filter((f) => read(f).includes('venmo.com'));

  test('is on the About page and every pillar page', () => {
    expect(withBox.length).toBe(11);
    expect(withBox).toContain('about.html');
  });

  test.each(withBox)('%s asks for support, not a gift or donation, with no promise that is not kept', (page) => {
    const box = text(page, '.donate-banner');
    expect(box).toContain('Support pays for development time and running costs');
    expect(box).not.toMatch(/100%|overhead|every dollar|receipt|donat|gift|tax/i);
  });

  test.each(withBox)('%s links to the right two accounts', (page) => {
    const $ = cheerio.load(read(page));
    const links = $('.donate-actions a').map((_, a) => `${$(a).text()}: ${$(a).attr('href')}`).get();
    expect(links).toEqual(['Support on Venmo: https://venmo.com/u/dougdevitre', 'Support on Cash App: https://cash.app/$DouglasDevitre']);
  });

  test.each(pages)('%s has no button or link that says Donate', (page) => {
    const $ = cheerio.load(read(page));
    expect($('a, button').filter((_, el) => /donat/i.test($(el).text())).length).toBe(0);
  });

  test('the menu links lead to the box, and older links to #donate still do too', () => {
    const $ = cheerio.load(read('about.html'));
    expect($('#support .donate-actions').length).toBe(1);
    expect($('#donate .donate-actions').length).toBe(1);
    expect(cheerio.load(read('index.html'))('footer a[href="about.html#support"]').text()).toBe('Support development');
  });
});

describe('email sign-up', () => {
  const html = read('about.html');

  test('never says the person is subscribed', () => {
    expect(html).not.toMatch(/You're subscribed/);
  });

  test('lets the browser check the address', () => {
    const form = cheerio.load(html)('#mc-embedded-subscribe-form');
    expect(form.attr('novalidate')).toBeUndefined();
    expect(form.find('input[type=email]').attr('required')).toBeDefined();
  });

  test('after submit, keeps the form and says what to do if it failed', () => {
    const script = html.slice(html.indexOf("var mcForm ="), html.indexOf('// Copy to clipboard'));
    const $ = cheerio.load(html);
    const dom = new JSDOM(`<body>${$('.email-capture').toString()}</body>`, { runScripts: 'outside-only' });
    const { document, Event } = dom.window;
    dom.window.eval(script);
    const form = document.getElementById('mc-embedded-subscribe-form');
    const next = document.getElementById('email-next');
    expect(next.textContent).toBe('');
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(next.textContent).toMatch(/^One more step: finish in the tab that just opened/);
    expect(next.textContent).toContain('dougdevitre@gmail.com');
    expect(next.classList.contains('show')).toBe(true);
    expect(form.style.display).not.toBe('none');
  });
});
