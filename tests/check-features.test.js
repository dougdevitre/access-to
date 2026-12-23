/**
 * Feature list check.
 *
 * A skill repo's features.json names every feature of the skill once.
 * check-features.sh compares everything else to it: the format
 * (.github/schemas/features.schema.json), the skill's own files and slash
 * commands, the install zip and the web app's built-feature list. These tests
 * build a small skill repo in a temp folder for each case, so they need no
 * network and never touch a real repo.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, '.github/scripts/check-features.sh');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(ROOT, '.github/schemas/features.schema.json'), 'utf8'));
const GUIDE = fs.readFileSync(path.join(ROOT, 'docs/feature-lists.md'), 'utf8');

jest.setTimeout(30000);

let tmp;
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'features-')); });
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FILES = {
  'SKILL.md': '---\nname: access-to-sample\ndescription: A sample skill.\n---\n\n# Sample\n',
  'commands.md': [
    '| Command | What it does |',
    '|---|---|',
    '| `/resume` | Build a resume |',
    '| `/plan [goal]` | Make a plan |',
    '| `/glossary` | Explain a word |',
    '',
    'The status page is at `/v1/health`. That is a path, not a command.',
    '',
  ].join('\n'),
  'references/resume-template.md': '# Resume template\n',
  'references/glossary.md': '# Glossary\n',
  'templates/action-plan.md': '# Action plan\n',
  'templates/README.md': '# About these templates\n',
  'evals/quality.json': '{}\n',
};

const list = () => ({
  format: 1,
  skill: 'access-to-sample',
  updated: '2026-12-23',
  languages: ['en', 'es'],
  audiences: [{ id: 'job-seeker', label: 'Job seeker' }, { id: 'staff', label: 'Staff' }],
  command_sources: ['commands.md'],
  cover: ['templates'],
  cover_ignore: ['templates/README.md'],
  features: [
    {
      id: 'resume',
      command: '/resume',
      title: 'Build my resume',
      audience: ['job-seeker'],
      mode: 'assistant',
      prompt: 'Help me build a resume. My work history: {work_history}',
      inputs: [{ id: 'work_history', label: 'Your work history', type: 'longtext', required: true, personal: true }],
      references: ['references/resume-template.md'],
      output: { type: 'document', formats: ['copy', 'print'] },
      risk: 'low',
      evals: ['evals/quality.json#resume-01'],
      status: 'planned',
    },
    {
      id: 'plan',
      command: '/plan',
      title: 'Make my action plan',
      audience: ['job-seeker', 'staff'],
      mode: 'tool',
      prompt: 'Help me make a job search plan.',
      references: ['templates/action-plan.md'],
      output: { type: 'checklist', formats: ['print'] },
      risk: 'low',
      status: 'built',
    },
    {
      id: 'glossary',
      command: '/glossary',
      title: 'Look up a word',
      audience: ['job-seeker', 'staff'],
      mode: 'content',
      prompt: 'What does this job search word mean?',
      references: ['references/glossary.md'],
      output: { type: 'answer', formats: ['copy'] },
      risk: 'low',
      status: 'verified',
    },
  ],
});

/** Write a skill repo: the default files, overrides (null removes one) and features.json. */
function makeRepo(features = list(), files = {}, name = 'skill') {
  const dir = path.join(tmp, name);
  Object.entries({ ...FILES, ...files }).forEach(([rel, content]) => {
    if (content === null) return;
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  });
  if (features !== null) {
    fs.writeFileSync(path.join(dir, 'features.json'), typeof features === 'string' ? features : JSON.stringify(features, null, 2));
  }
  return dir;
}

function run(dir, args = [], env = {}) {
  const r = spawnSync('bash', [SCRIPT, ...args, dir], { encoding: 'utf8', env: { ...process.env, LOG_FORMAT: 'text', LOG_LEVEL: 'info', GITHUB_STEP_SUMMARY: '', ...env } });
  return { status: r.status, out: r.stdout + r.stderr };
}

/** Zip some of a repo's files the way skill-package.yml does: under one top-level folder. */
function makeZip(dir, rels, { folder = 'access-to-sample', flat = false, strip = '' } = {}) {
  const src = fs.mkdtempSync(path.join(tmp, 'zipsrc-'));
  const top = flat ? src : path.join(src, folder);
  rels.forEach((rel) => {
    const dest = path.join(top, strip && rel.startsWith(strip) ? rel.slice(strip.length) : rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(dir, rel), dest);
  });
  const zip = path.join(tmp, `install-${path.basename(src)}.zip`);
  const z = spawnSync('zip', ['-qr', zip, ...fs.readdirSync(src)], { cwd: src, encoding: 'utf8' });
  if (z.status !== 0) throw new Error(z.stderr);
  return zip;
}

function appFile(content) {
  const file = path.join(tmp, `built-${Math.random().toString(36).slice(2)}.json`);
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}

describe('a complete feature list', () => {
  test('passes and reports the counts', () => {
    const { status, out } = run(makeRepo());
    expect(out).not.toContain('[ERROR]');
    expect(status).toBe(0);
    expect(out).toContain('Features: 3 (content 1, tool 1, assistant 1)');
    expect(out).toContain('Marked built or verified: 2 of 3');
    expect(out).toContain('Slash commands: 3 on the list, 3 in the command sources');
    expect(out).toContain('Feature list for access-to-sample is clean');
  });

  test('the example in docs/feature-lists.md passes', () => {
    const block = GUIDE.match(/```json\n(\{\n {2}"format"[\s\S]*?)\n```/);
    expect(block).not.toBeNull();
    const example = JSON.parse(block[1]);
    const files = {};
    example.features.forEach((f) => [...(f.references || []), ...(f.evals || [])].forEach((p) => { files[p.replace(/#.*$/, '')] = '# file\n'; }));
    example.command_sources.forEach((p) => { files[p] = example.features.map((f) => `| \`${f.command}\` | ${f.title} |`).join('\n') + '\n'; });
    const { status, out } = run(makeRepo(example, files));
    expect(out).not.toContain('[ERROR]');
    expect(status).toBe(0);
  });

  test('every field the guide documents is in the schema', () => {
    const tables = GUIDE.split('### Fields for the whole list')[1].split('## Run the check')[0];
    const documented = [...tables.matchAll(/^\| `([a-z_]+)` \|/gm)].map((m) => m[1]);
    const known = new Set([...Object.keys(SCHEMA.properties), ...Object.keys(SCHEMA.$defs.feature.properties)]);
    expect(documented.length).toBeGreaterThan(20);
    documented.forEach((field) => expect(known.has(field)).toBe(true));
  });

  test('never writes to the checkout', () => {
    const dir = makeRepo();
    const snapshot = () => spawnSync('bash', ['-c', 'find . -type f | LC_ALL=C sort | xargs sha256sum'], { cwd: dir, encoding: 'utf8' }).stdout;
    const before = snapshot();
    run(dir, ['--report', path.join(tmp, 'report.md'), '--json', path.join(tmp, 'counts.json')]);
    expect(snapshot()).toBe(before);
  });
});

describe('inputs it cannot read', () => {
  test('a repo with no features.json fails and says what to add', () => {
    const { status, out } = run(makeRepo(null));
    expect(status).toBe(1);
    expect(out).toContain('No feature list at');
  });

  test('a features.json that is not JSON fails', () => {
    const { status, out } = run(makeRepo('{ not json'));
    expect(status).toBe(1);
    expect(out).toContain('features.json is not valid JSON');
  });

  test('a features.json that is a list, not an object, fails', () => {
    const { status, out } = run(makeRepo('[]'));
    expect(status).toBe(1);
    expect(out).toContain('must hold one JSON object');
  });

  test('an unknown option fails with the usage line', () => {
    const { status, out } = run(makeRepo(), ['--fix']);
    expect(status).toBe(1);
    expect(out).toContain('Unknown option: --fix');
    expect(out).toContain('Usage: check-features.sh');
  });
});

describe('format, read from the schema', () => {
  const cases = [
    ['a format other than 1', (l) => { l.format = 2; }, 'format: must be 1'],
    ['a missing top-level field', (l) => { delete l.audiences; }, 'features.json: is missing "audiences"'],
    ['an unknown top-level field', (l) => { l.owner = 'me'; }, 'features.json: has a field this format does not know, "owner"'],
    ['a date in another form', (l) => { l.updated = '12/23/2026'; }, 'updated: must be a date like 2026-12-23'],
    ['a command_ignore entry that is not a command', (l) => { l.command_ignore = ['help']; }, 'command_ignore[0]: "help" must be a slash, then lowercase letters'],
    ['a language that is not a code', (l) => { l.languages = ['english']; }, 'languages[0]: "english" must be a two-letter language code'],
    ['an empty feature list', (l) => { l.features = []; }, 'features: needs at least 1 item(s)'],
    ['an id with capitals', (l) => { l.features[0].id = 'Resume'; }, 'features[0] (Resume).id: "Resume" must be lowercase letters, digits and hyphens'],
    ['a command with no slash', (l) => { l.features[0].command = 'resume'; }, 'features[0] (resume).command: "resume" must be a slash, then lowercase letters'],
    ['an empty title', (l) => { l.features[1].title = ''; }, 'features[1] (plan).title: must not be empty'],
    ['a title that is too long', (l) => { l.features[1].title = 'x'.repeat(81); }, 'features[1] (plan).title: is longer than 80 characters'],
    ['a mode the format does not have', (l) => { l.features[0].mode = 'magic'; }, 'features[0] (resume).mode: must be one of content, tool, assistant, not "magic"'],
    ['a missing prompt', (l) => { delete l.features[2].prompt; }, 'features[2] (glossary): is missing "prompt"'],
    ['an unknown feature field', (l) => { l.features[2].owner = 'me'; }, 'features[2] (glossary): has a field this format does not know, "owner"'],
    ['an audience that is not a list', (l) => { l.features[0].audience = 'job-seeker'; }, 'features[0] (resume).audience: must be array, not string'],
    ['an output with no formats', (l) => { l.features[0].output = { type: 'document', formats: [] }; }, 'features[0] (resume).output.formats: needs at least 1 item(s)'],
    ['an output type the format does not have', (l) => { l.features[0].output.type = 'video'; }, 'features[0] (resume).output.type: must be one of answer, document, checklist, list, table, score'],
    ['a risk the format does not have', (l) => { l.features[0].risk = 'none'; }, 'features[0] (resume).risk: must be one of low, medium, high, not "none"'],
    ['a status the format does not have', (l) => { l.features[0].status = 'done'; }, 'features[0] (resume).status: must be one of planned, built, verified, not "done"'],
    ['an input type the format does not have', (l) => { l.features[0].inputs[0].type = 'file'; }, 'features[0] (resume).inputs[0].type: must be one of text, longtext, number, date, yesno, choice, multichoice'],
    ['a repeated reference', (l) => { l.features[0].references.push('references/resume-template.md'); }, 'features[0] (resume).references: repeats an item'],
    ['a review with no role', (l) => { l.features[0].review = { signed_by: 'A. Reviewer' }; }, 'features[0] (resume).review: is missing "role"'],
  ];

  test.each(cases)('%s is a finding', (_name, change, message) => {
    const l = list();
    change(l);
    const { status, out } = run(makeRepo(l));
    expect(out).toContain(message);
    expect(status).toBe(1);
  });

  test('the allowed values come from the schema file, so the two cannot drift', () => {
    const custom = JSON.parse(JSON.stringify(SCHEMA));
    custom.$defs.feature.properties.mode.enum.push('voice');
    const schemaFile = path.join(tmp, 'custom.schema.json');
    fs.writeFileSync(schemaFile, JSON.stringify(custom));
    const l = list();
    l.features[2].mode = 'voice';
    expect(run(makeRepo(l)).status).toBe(1);
    expect(run(makeRepo(l, {}, 'second'), [], { FEATURES_SCHEMA: schemaFile }).status).toBe(0);
  });
});

describe('list rules', () => {
  const cases = [
    ['an id used twice', (l) => { l.features[1].id = 'resume'; }, 'id "resume" is used by more than one feature'],
    ['a command used twice', (l) => { l.features[1].command = '/resume'; }, 'command /resume is used by more than one feature'],
    ['an audience defined twice', (l) => { l.audiences.push({ id: 'staff', label: 'Staff again' }); }, 'audiences: id "staff" is defined more than once'],
    ['an audience that is not defined', (l) => { l.features[0].audience = ['employer']; }, 'features[0] (resume): audience "employer" is not defined in audiences'],
    ['a choice input with no options', (l) => { l.features[0].inputs.push({ id: 'shift', label: 'Shift', type: 'choice' }); }, 'features[0] (resume): input "shift" is a choice, so it needs at least two options'],
    ['an input id used twice', (l) => { l.features[0].inputs.push({ id: 'work_history', label: 'Again', type: 'text' }); }, 'features[0] (resume): input id "work_history" is used more than once'],
    ['a prompt blank with no input', (l) => { l.features[1].prompt = 'Plan for {goal}'; }, 'features[1] (plan): the prompt uses {goal}, but the feature has no input with that id'],
    ['a reference that climbs out of the repo', (l) => { l.features[0].references = ['../secrets.md']; }, 'features[0] (resume): "../secrets.md" must be a path inside the repo'],
    ['an absolute reference', (l) => { l.features[0].references = ['/etc/passwd']; }, 'features[0] (resume): "/etc/passwd" must be a path inside the repo'],
    ['a skill_file outside the repo', (l) => { l.skill_file = '../SKILL.md'; }, '"../SKILL.md" must be a path inside the repo'],
    ['a high-risk assistant feature with no reviewer', (l) => { l.features[0].risk = 'high'; }, 'features[0] (resume): a high-risk assistant feature must name its reviewer in review.role'],
    ['a high-risk assistant feature verified before sign-off', (l) => {
      l.features[0].risk = 'high';
      l.features[0].status = 'verified';
      l.features[0].review = { role: 'Employment counsel' };
    }, 'features[0] (resume): a high-risk assistant feature cannot be verified until review.signed_by and review.signed_on are filled'],
  ];

  test.each(cases)('%s is a finding', (_name, change, message) => {
    const l = list();
    change(l);
    const { status, out } = run(makeRepo(l));
    expect(out).toContain(message);
    expect(status).toBe(1);
  });

  test('a path outside the repo is reported once and never looked up', () => {
    const l = list();
    l.features[0].references = ['../outside.md'];
    l.features[0].evals = ['/tmp/outside.json'];
    const { out } = run(makeRepo(l));
    expect(out).toContain('"../outside.md" must be a path inside the repo');
    expect(out).toContain('"/tmp/outside.json" must be a path inside the repo');
    expect(out).not.toContain('is not in the repo');
  });

  test('a high-risk assistant feature with its sign-off recorded can be verified', () => {
    const l = list();
    Object.assign(l.features[0], { risk: 'high', status: 'verified', review: { role: 'Employment counsel', signed_by: 'A. Reviewer', signed_on: '2026-12-30' } });
    expect(run(makeRepo(l)).status).toBe(0);
  });

  test('a high-risk tool or content feature needs no reviewer, because it uses no AI', () => {
    const l = list();
    l.features[1].risk = 'high';
    l.features[2].risk = 'high';
    expect(run(makeRepo(l)).status).toBe(0);
  });
});

describe('files', () => {
  test('a reference that is not in the repo names the features that use it', () => {
    const l = list();
    l.features[1].references.push('references/resume-template.md');
    const { status, out } = run(makeRepo(l, { 'references/resume-template.md': null }));
    expect(status).toBe(1);
    expect(out).toContain('references: references/resume-template.md is not in the repo (used by: plan, resume)');
  });

  test('a missing evals file is a finding, and the part after # is not part of the path', () => {
    const { status, out } = run(makeRepo(list(), { 'evals/quality.json': null }));
    expect(status).toBe(1);
    expect(out).toContain('evals: evals/quality.json is not in the repo (used by: resume)');
  });

  test('a missing SKILL.md is a finding', () => {
    const { status, out } = run(makeRepo(list(), { 'SKILL.md': null }));
    expect(status).toBe(1);
    expect(out).toContain('skill_file: SKILL.md is not in the repo');
  });

  test('skill_file can point into a folder', () => {
    const l = list();
    l.skill_file = 'skill/SKILL.md';
    expect(run(makeRepo(l, { 'SKILL.md': null, 'skill/SKILL.md': FILES['SKILL.md'] })).status).toBe(0);
  });
});

describe('slash commands', () => {
  test('a command in a source that is not a feature is a finding', () => {
    const { status, out } = run(makeRepo(list(), { 'commands.md': FILES['commands.md'] + '| `/cover` | Write a cover letter |\n' }));
    expect(status).toBe(1);
    expect(out).toContain('commands: /cover is listed in commands.md, but no feature has that command');
  });

  test('command_ignore takes a placeholder such as /command out of the rule', () => {
    const files = { 'commands.md': FILES['commands.md'] + 'Type `/command` and press Enter.\n' };
    expect(run(makeRepo(list(), files)).status).toBe(1);
    const l = list();
    l.command_ignore = ['/command'];
    expect(run(makeRepo(l, files, 'ignored')).status).toBe(0);
  });

  test('a feature command that no source lists is a finding', () => {
    const l = list();
    l.features[0].command = '/cv';
    const { status, out } = run(makeRepo(l));
    expect(status).toBe(1);
    expect(out).toContain('features[0] (resume): command /cv is not found in the command sources (commands.md)');
    expect(out).toContain('commands: /resume is listed in commands.md, but no feature has that command');
  });

  test('a command with arguments counts, and a path in backticks does not', () => {
    const { status, out } = run(makeRepo());
    expect(status).toBe(0);
    expect(out).not.toContain('/v1');
  });

  test('a source that is not in the repo is a finding', () => {
    const l = list();
    l.command_sources.push('docs/commands.md');
    const { status, out } = run(makeRepo(l));
    expect(status).toBe(1);
    expect(out).toContain('command_sources: docs/commands.md is not in the repo');
  });

  test('with no command_sources, commands are not compared and the log says so', () => {
    const l = list();
    delete l.command_sources;
    l.features[0].command = '/cv';
    const { status, out } = run(makeRepo(l));
    expect(status).toBe(0);
    expect(out).toContain('No command_sources set');
  });
});

describe('cover folders', () => {
  test('a file in a cover folder that belongs to no feature is a finding', () => {
    const { status, out } = run(makeRepo(list(), { 'templates/letters/thank-you.md': '# Thank you\n' }));
    expect(status).toBe(1);
    expect(out).toContain('cover: templates/letters/thank-you.md belongs to no feature');
  });

  test('cover_ignore takes a file out of the rule', () => {
    const l = list();
    l.cover_ignore = [];
    const { status, out } = run(makeRepo(l));
    expect(status).toBe(1);
    expect(out).toContain('cover: templates/README.md belongs to no feature');
  });

  test('a cover folder that does not exist is a finding', () => {
    const l = list();
    l.cover.push('modules');
    const { status, out } = run(makeRepo(l));
    expect(status).toBe(1);
    expect(out).toContain('cover: modules is not a folder in the repo');
  });
});

describe('install zip (--zip)', () => {
  const ALL = ['SKILL.md', 'commands.md', 'references/resume-template.md', 'references/glossary.md', 'templates/action-plan.md'];

  test('a zip with every reference and command source passes', () => {
    const dir = makeRepo();
    const { status, out } = run(dir, ['--zip', makeZip(dir, ALL)]);
    expect(out).not.toContain('[ERROR]');
    expect(status).toBe(0);
    expect(out).toContain('Install zip: checked');
  });

  test('a reference or a command source left out of the zip is a finding', () => {
    const dir = makeRepo();
    const { status, out } = run(dir, ['--zip', makeZip(dir, ['SKILL.md', 'references/resume-template.md', 'references/glossary.md'])]);
    expect(status).toBe(1);
    expect(out).toContain('install zip: templates/action-plan.md is not in the zip, so an installed skill cannot read it (used by: plan)');
    expect(out).toContain('install zip: command source commands.md is not in the zip, so an installed skill does not carry its 3 slash command(s)');
  });

  test('a flat zip, with SKILL.md at the top, is read as it is', () => {
    const dir = makeRepo();
    expect(run(dir, ['--zip', makeZip(dir, ALL, { flat: true })]).status).toBe(0);
  });

  test('when SKILL.md sits in a folder, that folder is the root of the zip', () => {
    const l = list();
    l.skill_file = 'skill/SKILL.md';
    l.command_sources = ['skill/commands.md'];
    l.cover = [];
    l.cover_ignore = [];
    l.features[0].references = ['skill/references/resume-template.md'];
    l.features[1].references = ['skill/templates/action-plan.md'];
    l.features[2].references = ['skill/references/glossary.md'];
    const files = { 'SKILL.md': null, 'commands.md': null };
    Object.keys(FILES).filter((rel) => !rel.startsWith('evals/')).forEach((rel) => { files[rel] = null; files[`skill/${rel}`] = FILES[rel]; });
    const dir = makeRepo(l, files);
    const inZip = ALL.map((rel) => `skill/${rel}`);
    expect(run(dir, ['--zip', makeZip(dir, inZip, { strip: 'skill/' })]).status).toBe(0);
  });

  test('a file that is not a zip is a finding', () => {
    const dir = makeRepo();
    const { status, out } = run(dir, ['--zip', path.join(dir, 'SKILL.md')]);
    expect(status).toBe(1);
    expect(out).toContain('install zip: SKILL.md cannot be read as a zip');
  });

  test('a zip path that does not exist stops the check', () => {
    const { status, out } = run(makeRepo(), ['--zip', path.join(tmp, 'none.zip')]);
    expect(status).toBe(1);
    expect(out).toContain('Install zip not found');
  });
});

describe('web app (--app)', () => {
  test('parity is the share of features that run at the level their mode needs', () => {
    const counts = path.join(tmp, 'counts.json');
    const { status, out } = run(makeRepo(), ['--app', appFile({ skill: 'access-to-sample', features: { resume: 1, plan: 2, glossary: 1 } }), '--json', counts]);
    expect(out).not.toContain('[ERROR]');
    expect(status).toBe(0);
    expect(out).toContain('Working in the app: 2 of 3 (66%)');
    expect(JSON.parse(fs.readFileSync(counts, 'utf8')).app).toEqual({ checked: true, in_app: 3, working: 2, parity: 66 });
  });

  test('all three levels reached is 100%', () => {
    const { out } = run(makeRepo(), ['--app', appFile({ features: { resume: 3, plan: 2, glossary: 1 } })]);
    expect(out).toContain('Working in the app: 3 of 3 (100%)');
  });

  const cases = [
    ['a feature the list does not have', { features: { resume: 1, plan: 2, glossary: 1, ghost: 2 } }, 'app: "ghost" is in the app but not on the feature list'],
    ['a feature missing from the app', { features: { resume: 1, plan: 2 } }, 'features[2] (glossary): is not in the app'],
    ['a level that is not 1, 2 or 3', { features: { resume: 4, plan: 2, glossary: 1 } }, 'app: "resume" has level 4; a level is 1, 2 or 3'],
    ['a built feature the app runs at too low a level', { features: { resume: 1, plan: 1, glossary: 1 } }, 'features[1] (plan): is marked built, but the app runs it at level 1; a feature with mode tool needs level 2'],
    ['a built-feature list for another skill', { skill: 'access-to-other', features: { resume: 1, plan: 2, glossary: 1 } }, 'app: the built-feature list is for access-to-other, but this feature list is for access-to-sample'],
    ['a built-feature list in the wrong shape', ['resume', 'plan'], 'app: the built-feature list must be an object with a "features" object'],
  ];

  test.each(cases)('%s is a finding', (_name, app, message) => {
    const { status, out } = run(makeRepo(), ['--app', appFile(app)]);
    expect(out).toContain(message);
    expect(status).toBe(1);
  });

  test('a high-risk assistant feature cannot run at level 3 before its sign-off', () => {
    const l = list();
    Object.assign(l.features[0], { risk: 'high', review: { role: 'Employment counsel' } });
    const app = appFile({ features: { resume: 3, plan: 2, glossary: 1 } });
    const blocked = run(makeRepo(l), ['--app', app]);
    expect(blocked.status).toBe(1);
    expect(blocked.out).toContain('features[0] (resume): the app runs this high-risk feature through the assistant, but review.signed_by and review.signed_on are not filled');

    Object.assign(l.features[0].review, { signed_by: 'A. Reviewer', signed_on: '2026-12-30' });
    expect(run(makeRepo(l, {}, 'signed'), ['--app', app]).status).toBe(0);
  });

  test('the same feature below level 3 needs no sign-off yet', () => {
    const l = list();
    Object.assign(l.features[0], { risk: 'high', review: { role: 'Employment counsel' } });
    expect(run(makeRepo(l), ['--app', appFile({ features: { resume: 1, plan: 2, glossary: 1 } })]).status).toBe(0);
  });

  test('a built-feature list that is not JSON stops the check', () => {
    const { status, out } = run(makeRepo(), ['--app', appFile('{ nope')]);
    expect(status).toBe(1);
    expect(out).toContain('is not valid JSON');
  });
});

describe('reports', () => {
  test('--json writes the counts', () => {
    const counts = path.join(tmp, 'counts.json');
    run(makeRepo(), ['--json', counts]);
    expect(JSON.parse(fs.readFileSync(counts, 'utf8'))).toEqual({
      skill: 'access-to-sample',
      format: 1,
      updated: '2026-12-23',
      features: 3,
      by_mode: { content: 1, tool: 1, assistant: 1 },
      by_risk: { low: 3, medium: 0, high: 0 },
      by_status: { planned: 1, built: 1, verified: 1 },
      commands: { listed: 3, in_sources: 3 },
      zip_checked: false,
      app: { checked: false },
      findings: 0,
    });
  });

  test('--report writes a markdown report that opens with a machine-readable line and lists each finding', () => {
    const report = path.join(tmp, 'report.md');
    const l = list();
    l.features[0].audience = ['employer'];
    const { status } = run(makeRepo(l), ['--report', report]);
    const text = fs.readFileSync(report, 'utf8');
    expect(status).toBe(1);
    expect(text.split('\n')[0]).toBe('<!-- check-features skill=access-to-sample findings=1 -->');
    expect(text).toContain('## Feature list check: access-to-sample');
    expect(text).toContain('| Features | 3 |');
    expect(text).toContain('### Findings');
    expect(text).toContain('audience "employer" is not defined in audiences');
  });

  test('the report also goes to the GitHub step summary', () => {
    const summary = path.join(tmp, 'summary.md');
    fs.writeFileSync(summary, '');
    run(makeRepo(), [], { GITHUB_STEP_SUMMARY: summary });
    expect(fs.readFileSync(summary, 'utf8')).toContain('## Feature list check: access-to-sample');
  });

  test('LOG_FORMAT=json gives one JSON object per line', () => {
    const { status, out } = run(makeRepo(), [], { LOG_FORMAT: 'json' });
    expect(status).toBe(0);
    out.trim().split('\n').forEach((line) => expect(() => JSON.parse(line)).not.toThrow());
  });
});
