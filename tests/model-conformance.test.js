/**
 * Claude model name scan.
 *
 * model-conformance.sh finds every Claude model name written in a repo's
 * files and reports the ones that are not in the shared setting,
 * .github/config/models.json. It runs two ways: on one checkout on disk
 * (--checkout, no network), and across every public repo in repos.json through
 * `gh api`. The second way is tested with tests/helpers/fake-gh.js, which
 * serves fixture directories, so these tests need no network. Every test that
 * touches a date passes MODEL_CONFORMANCE_TODAY, so none depends on the clock.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, '.github/scripts/model-conformance.sh');
const CONFIG = path.join(ROOT, '.github/config/models.json');
const FAKE_GH = path.join(__dirname, 'helpers/fake-gh.js');
const WORKFLOW = path.join(ROOT, '.github/workflows/ecosystem-drift.yml');
const GUIDE = path.join(ROOT, 'docs/shared-models.md');

jest.setTimeout(30000);

let tmp;
let fixtures;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'models-'));
  fixtures = path.join(tmp, 'fixtures');
  fs.mkdirSync(path.join(tmp, 'bin'), { recursive: true });
  fs.mkdirSync(fixtures);
  fs.symlinkSync(FAKE_GH, path.join(tmp, 'bin', 'gh'));
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

// The tests use their own setting, so changing the shipped one breaks none of them.
const ANSWERS = 'claude-sonnet-5-6';
const CHECKS = 'claude-haiku-5-5';
const BASE = {
  source: 'https://example.org/model-deprecations',
  roles: {
    answers: { model: ANSWERS, use: 'Answers a person reads', retires_no_sooner_than: '2027-12-21' },
    checks: { model: CHECKS, use: 'Safety checks', retires_no_sooner_than: '2027-10-07' },
  },
  warn_days: 90,
  families: ['opus', 'sonnet', 'haiku', 'fable', 'mythos'],
  ignore_paths: ['CHANGELOG.md', '*/CHANGELOG.md', 'package-lock.json'],
  exceptions: [],
};

let configs = 0;
/** Write a setting file (BASE plus overrides) and return the env that points the script at it. */
function config(overrides = {}) {
  configs += 1;
  const f = path.join(tmp, `models-${configs}.json`);
  fs.writeFileSync(f, JSON.stringify({ ...BASE, ...overrides }));
  return { MODEL_CONFORMANCE_CONFIG: f };
}

function writeTree(dir, files) {
  fs.mkdirSync(dir, { recursive: true });
  Object.entries(files).forEach(([rel, content]) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  });
  return dir;
}

function exec(args, env = {}) {
  const report = path.join(tmp, 'report.md');
  fs.rmSync(report, { force: true });
  const r = spawnSync(SCRIPT, ['--report', report, ...args], {
    encoding: 'utf-8',
    env: {
      ...process.env, PATH: `${path.join(tmp, 'bin')}:${process.env.PATH}`, FAKE_GH_ROOT: fixtures, LOG_FORMAT: 'json',
      GITHUB_STEP_SUMMARY: '', MODEL_CONFORMANCE_TODAY: '2026-12-23', ...(env.MODEL_CONFORMANCE_CONFIG ? {} : config()), ...env,
    },
  });
  const rows = r.stdout.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)).filter((o) => o.repo);
  return { ...r, rows: Object.fromEntries(rows.map((o) => [o.repo, o])), report: fs.existsSync(report) ? fs.readFileSync(report, 'utf-8') : '' };
}

/** Scan one checkout on disk. files: { relPath: content }. */
function scan(files, { name = 'access-to-food', env = {}, args = [] } = {}) {
  const dir = writeTree(path.join(tmp, 'checkouts', name), files);
  const r = exec(['--checkout', dir, ...args], env);
  return { ...r, row: Object.values(r.rows)[0], dir };
}

/** Create a fixture repo for the fake gh. */
function repo(name, { files = {}, meta = {} } = {}) {
  const dir = writeTree(path.join(fixtures, name, 'files'), files);
  fs.writeFileSync(path.join(fixtures, name, 'meta.json'), JSON.stringify({ private: false, commits: {}, ...meta }));
  return dir;
}

function registry(repos) {
  const f = path.join(tmp, 'repos.json');
  fs.writeFileSync(f, JSON.stringify({ owner: 'dougdevitre', repos: repos.map((r) => (typeof r === 'string' ? { name: r } : r)) }));
  return f;
}

/** Scan every repo in a registry, through the fake gh. */
const run = (repos, env = {}) => exec([registry(repos)], env);

describe('model-conformance.sh', () => {
  test('exists and sources the shared logging library', () => {
    expect(fs.existsSync(SCRIPT)).toBe(true);
    expect(fs.readFileSync(SCRIPT, 'utf-8')).toMatch(/source "\$SCRIPT_DIR\/lib-log\.sh"/);
  });

  test('the shipped setting is valid: a model and an end date for answers and for checks, a reason on every exception', () => {
    const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf-8'));
    expect(Object.keys(cfg.roles)).toEqual(['answers', 'checks']);
    Object.values(cfg.roles).forEach((role) => {
      expect(role.model).toMatch(/^claude-[a-z]+(-[0-9]+)+$/);
      expect(role.use.length).toBeGreaterThan(0);
      expect(role.retires_no_sooner_than).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
    expect(cfg.source).toMatch(/^https:\/\//);
    cfg.exceptions.forEach((e) => {
      expect(e.repo).toMatch(/^access-/);
      expect(e.reason.length).toBeGreaterThan(20);
    });
    // The script itself accepts it (a checkout run reads no dates).
    const r = scan({ 'README.md': '# App\n' }, { env: { MODEL_CONFORMANCE_CONFIG: CONFIG } });
    expect(r.status).toBe(0);
  });

  test('an invalid setting stops the scan with exit 1 instead of passing every repo', () => {
    const files = { 'api/claude.ts': "export const MODEL = 'claude-opus-4-1';\n" };
    const bad = [
      { families: [] },
      { families: ['sonnet|.*'] },
      { roles: {} },
      { roles: { answers: { model: 'Sonnet 5.6' } } },
      { roles: { answers: { model: ANSWERS, retires_no_sooner_than: '2027-13-45' } } },
      { roles: { answers: { model: ANSWERS, retires_no_sooner_than: 'next year' } } },
      { exceptions: [{ repo: 'access-to-food', model: 'claude-opus-4-1' }] },
      { warn_days: -1 },
      { ignore_paths: 'CHANGELOG.md' },
    ];
    bad.forEach((overrides) => {
      const r = scan(files, { env: config(overrides) });
      expect(r.status).toBe(1);
      expect(r.stdout + r.stderr).toMatch(/Invalid config/);
    });
  });

  test('a shared model or an exception the scan could never find is a config error, named', () => {
    const r = scan({ 'README.md': '# App\n' }, { env: config({ roles: { answers: { model: 'claude-sonet-5-6' } } }) });
    expect(r.status).toBe(1);
    expect(r.stdout + r.stderr).toMatch(/"claude-sonet-5-6" is not a model name this scan can find/);
    const r2 = scan({ 'README.md': '# App\n' }, { env: config({ exceptions: [{ repo: 'access-to-food', model: 'claude-code', reason: 'A reason that is long enough.' }] }) });
    expect(r2.status).toBe(1);
    expect(r2.stdout + r2.stderr).toMatch(/"claude-code" is not a model name/);
  });

  test('an unknown option stops the run', () => {
    const r = spawnSync(SCRIPT, ['--fix'], { encoding: 'utf-8', env: { ...process.env, LOG_FORMAT: 'json' } });
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/Unknown option: --fix/);
  });

  describe('what counts as a model name', () => {
    test('the shared models are ok: plain, as a dated snapshot, and inside a cloud provider id', () => {
      const r = scan({
        'api/claude.ts': `export const MODEL = '${ANSWERS}';\nexport const CHECKS = '${CHECKS}';\n`,
        'infra/bedrock.ts': `const id = 'anthropic.${ANSWERS}-v1:0';\nconst pinned = '${CHECKS}-20261001';\n`,
      });
      expect(r.status).toBe(0);
      expect(r.row).toMatchObject({ status: 'ok', found: 4, shared: 4, allowed: 0, different: 0, hits: [] });
      expect(r.row.models).toEqual([CHECKS, `${CHECKS}-20261001`, ANSWERS]);
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=0 errors=0 skipped=0 private=0 -->');
      expect(r.report).toContain('| access-to-food | 4 | 4 | 0 | 0 |');
      expect(r.report).not.toContain('### Findings');
    });

    test('any other model is a finding, with its file and line: exit 1', () => {
      const r = scan({ 'api/_lib/claude.ts': "import x from 'y';\n\n\nexport const MODEL = 'claude-sonnet-5';\n" });
      expect(r.status).toBe(1);
      expect(r.row).toMatchObject({ status: 'findings', found: 1, shared: 0, different: 1 });
      expect(r.row.hits).toEqual([{ path: 'api/_lib/claude.ts', line: 4, model: 'claude-sonnet-5', kind: 'different' }]);
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=1 errors=0 skipped=0 private=0 -->');
      expect(r.report).toContain('- `api/_lib/claude.ts` line 4: `claude-sonnet-5`');
      expect(r.report).toContain('add an exception with a reason');
    });

    test('a newer or older version of a shared model is still a different model', () => {
      const r = scan({ 'a.ts': `'${ANSWERS}-1' '${ANSWERS.replace('5-6', '5')}' '${ANSWERS}0'\n` });
      expect(r.row).toMatchObject({ found: 3, shared: 0, different: 3 });
    });

    test('the older name order, -latest and -preview names are found', () => {
      const r = scan({ 'docs/setup.md': 'Use claude-3-5-sonnet-20241022, or claude-3-opus-latest.\nNot claude-mythos-preview.\nPinned: claude-opus-4-20250514.\n' });
      expect(r.row.hits.map((h) => `${h.line}:${h.model}`)).toEqual([
        '1:claude-3-5-sonnet-20241022', '1:claude-3-opus-latest', '2:claude-mythos-preview', '3:claude-opus-4-20250514',
      ]);
    });

    test('words that only start with "claude-" are not model names', () => {
      const r = scan({ 'README.md': 'Install claude-code. See claude-ai, claude-in-chrome and claude-skill-2.\nThe claude-sonnet family, claude-3-5 era, claude-haiku-fast and Claude-Sonnet-5-6 in a heading.\n' });
      expect(r.status).toBe(0);
      expect(r.row.found).toBe(0);
    });

    test('one name on several lines is one item; the report lists the lines in order', () => {
      const r = scan({ 'evals/run.mjs': "const M = 'claude-opus-5-5';\n\nconst P = { 'claude-opus-5-5': 4 };\nlog('claude-opus-5-5', 'claude-opus-5-5');\n", 'b.md': 'claude-opus-4-7 then claude-opus-4-6\n' });
      expect(r.row.different).toBe(6);
      expect(r.report).toContain('- `evals/run.mjs` lines 1, 3, 4: `claude-opus-5-5`');
      expect(r.report).toContain('- `b.md` line 1: `claude-opus-4-6`\n- `b.md` line 1: `claude-opus-4-7`');
      expect(r.report.indexOf('`b.md`')).toBeLessThan(r.report.indexOf('`evals/run.mjs`'));
    });

    test('the families come from the setting, not the script', () => {
      const files = { 'a.ts': "'claude-aurora-1' 'claude-opus-4-7'\n" };
      expect(scan(files).row.hits.map((h) => h.model)).toEqual(['claude-opus-4-7']);
      const r = scan(files, { env: config({ families: ['sonnet', 'haiku', 'aurora'] }) });
      expect(r.row.hits.map((h) => h.model)).toEqual(['claude-aurora-1']);
    });

    test('a repo with more than 25 places lists 25 and counts the rest', () => {
      const files = {};
      for (let i = 0; i < 30; i += 1) files[`src/f${String(i).padStart(2, '0')}.ts`] = "'claude-opus-4-7'\n";
      const r = scan(files);
      expect(r.row.different).toBe(30);
      expect(r.report.match(/^- `src\/f\d\d\.ts`/gm)).toHaveLength(25);
      expect(r.report).toContain('- and 5 more place(s)');
    });

    test('a path cannot break out of its code span or the table in the public report', () => {
      const r = scan({ 'docs/a`b|c.md': 'claude-opus-4-7\n' });
      expect(r.report).toContain("- `docs/a'b c.md` line 1: `claude-opus-4-7`");
    });
  });

  describe('files that are skipped', () => {
    test('paths that match ignore_paths are skipped, at any depth; the list comes from the setting', () => {
      const files = {
        'CHANGELOG.md': '- Moved off claude-sonnet-4-20250514.\n',
        'packages/api/CHANGELOG.md': '- Moved off claude-opus-4-1.\n',
        'package-lock.json': '{ "x": "claude-opus-4-1" }\n',
        'docs/CHANGELOG-notes.md': 'claude-opus-4-7\n',
      };
      const r = scan(files);
      expect(r.row.hits.map((h) => h.path)).toEqual(['docs/CHANGELOG-notes.md']);
      const all = scan(files, { env: config({ ignore_paths: [] }) });
      expect(all.row.different).toBe(4);
    });

    test('.git and node_modules are never read', () => {
      const r = scan({ '.git/packed-refs': 'claude-opus-4-7\n', 'node_modules/sdk/README.md': 'claude-opus-4-7\n', 'apps/web/node_modules/x/a.js': "'claude-opus-4-7'\n" });
      expect(r.status).toBe(0);
      expect(r.row.found).toBe(0);
    });

    test('binary files are not read, and symlinks are not followed', () => {
      const outside = path.join(tmp, 'outside.txt');
      fs.writeFileSync(outside, 'claude-opus-4-7\n');
      const dir = writeTree(path.join(tmp, 'checkouts', 'access-to-food'), { 'README.md': '# App\n' });
      fs.writeFileSync(path.join(dir, 'model.bin'), Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from('claude-opus-4-7\n')]));
      fs.symlinkSync(outside, path.join(dir, 'link.txt'));
      fs.symlinkSync(tmp, path.join(dir, 'up'));
      const r = exec(['--checkout', dir]);
      expect(r.status).toBe(0);
      expect(Object.values(r.rows)[0].found).toBe(0);
    });
  });

  describe('exceptions', () => {
    const files = { 'tests/content-checks.sh': 'assert_no_grep "claude-sonnet-4-20250514" "$f"\n', 'src/app.ts': "'claude-sonnet-4-20250514'\n" };
    const reason = 'The test names the retired model to check that no file still uses it.';

    test('an exception for this repo, model and path is allowed and shown with its reason; other paths are still findings', () => {
      const r = scan(files, { env: config({ exceptions: [{ repo: 'access-to-food', path: 'tests/content-checks.sh', model: 'claude-sonnet-4-20250514', reason }] }) });
      expect(r.status).toBe(1);
      expect(r.row).toMatchObject({ found: 2, allowed: 1, different: 1 });
      expect(r.row.hits).toEqual([
        { path: 'src/app.ts', line: 1, model: 'claude-sonnet-4-20250514', kind: 'different' },
        { path: 'tests/content-checks.sh', line: 1, model: 'claude-sonnet-4-20250514', kind: 'allowed', exception: 0 },
      ]);
      expect(r.report).toContain(`### Allowed on purpose\n\n- access-to-food \`tests/content-checks.sh\`: \`claude-sonnet-4-20250514\`. ${reason}`);
      expect(r.report).not.toMatch(/### Findings[\s\S]*tests\/content-checks\.sh[\s\S]*### Allowed/);
    });

    test('with no path, or a pattern, the exception covers every matching file: exit 0', () => {
      const whole = scan(files, { env: config({ exceptions: [{ repo: 'access-to-food', model: 'claude-sonnet-4-20250514', reason }] }) });
      expect(whole.status).toBe(0);
      expect(whole.row).toMatchObject({ status: 'ok', allowed: 2, different: 0 });
      const pattern = scan(files, { env: config({ exceptions: [{ repo: 'access-to-food', path: 'tests/*', model: 'claude-sonnet-4-20250514', reason }] }) });
      expect(pattern.row).toMatchObject({ allowed: 1, different: 1 });
    });

    test('an exception for another repo, another model or another path does not apply', () => {
      const exceptions = [
        { repo: 'access-to-hr', model: 'claude-sonnet-4-20250514', reason },
        { repo: 'access-to-food', model: 'claude-opus-4-7', reason },
        { repo: 'access-to-food', path: 'docs/*', model: 'claude-sonnet-4-20250514', reason },
      ];
      const r = scan(files, { env: config({ exceptions }) });
      expect(r.row).toMatchObject({ allowed: 0, different: 2 });
    });

    test('--repo names the repo when the folder is called something else', () => {
      const env = config({ exceptions: [{ repo: 'access-to-hr', model: 'claude-sonnet-4-20250514', reason }] });
      expect(scan(files, { name: 'work', env }).row).toMatchObject({ repo: 'work', different: 2 });
      expect(scan(files, { name: 'work', env, args: ['--repo', 'access-to-hr'] }).row).toMatchObject({ repo: 'access-to-hr', allowed: 2, different: 0 });
    });

    test('an exception that matched nothing is a note to remove it, not a finding', () => {
      const exceptions = [
        { repo: 'access-to-food', path: 'old/file.ts', model: 'claude-opus-4-7', reason },
        { repo: 'access-to-hr', model: 'claude-opus-4-7', reason },
      ];
      const r = scan({ 'README.md': '# App\n' }, { env: config({ exceptions }) });
      expect(r.status).toBe(0);
      expect(r.report).toContain('### Exceptions that matched nothing\n\n- access-to-food: `claude-opus-4-7` in `old/file.ts`.');
      // access-to-hr was not scanned in this run, so nothing is said about its exception.
      expect(r.report).not.toContain('- access-to-hr');
    });
  });

  describe('every public repo, through gh', () => {
    test('each repo is read from one archive of its default branch; findings exit 1', () => {
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });
      repo('access-to-food', { files: { 'api/_lib/claude.ts': "export const MODEL = 'claude-sonnet-5';\n", 'api/checks.ts': `'${CHECKS}'\n`, 'CHANGELOG.md': 'claude-opus-4-1\n' } });
      const r = run(['access-to-jobs', 'access-to-food']);
      expect(r.status).toBe(1);
      expect(r.rows['access-to-jobs']).toMatchObject({ status: 'ok', found: 0 });
      expect(r.rows['access-to-food']).toMatchObject({ status: 'findings', found: 2, shared: 1, different: 1 });
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=1 errors=0 skipped=0 private=0 -->');
      expect(r.report).toContain('across 2 repos (read-only)');
      expect(r.report).toContain('| access-to-jobs | 0 | 0 | 0 | 0 |\n| access-to-food | 2 | 1 | 0 | 1 |');
      expect(r.report).toContain('**access-to-food**\n\n- `api/_lib/claude.ts` line 1: `claude-sonnet-5`');
    });

    test('a repo marked private in repos.json is never downloaded and never described', () => {
      // If the script asked GitHub for this repo at all, the archive error would make it an error row.
      repo('access-to-energy', { files: { 'services/secret-plan/model.ts': "'claude-opus-4-7'\n" }, meta: { private: true, tarball: { error: 'the archive was requested (HTTP 500)' } } });
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });
      const r = run(['access-to-jobs', { name: 'access-to-energy', visibility: 'private' }, { name: 'access-to-care', visibility: 'private' }]);
      expect(r.status).toBe(0);
      expect(r.rows['access-to-energy']).toEqual(expect.objectContaining({ status: 'private' }));
      expect(r.rows['access-to-energy'].hits).toBeUndefined();
      expect(r.rows['access-to-care'].status).toBe('private');
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=0 errors=0 skipped=0 private=2 -->');
      expect(r.report).toContain('| access-to-energy | not reported here (private) | — | — | — |');
      expect(r.report).toContain('### Not reported here\n\n- access-to-energy: private\n- access-to-care: private');
      expect(r.report).toContain('model-conformance.sh --checkout <folder>');
      expect(r.stdout + r.report).not.toMatch(/secret-plan|claude-opus-4-7/);
      expect(r.stdout).not.toMatch(/::warning::/);
    });

    test('a repo that is private on GitHub but not marked so is not downloaded either, with a warning', () => {
      repo('access-to-care', { files: { 'app/model.ts': "'claude-opus-4-7'\n" }, meta: { private: true, tarball: { error: 'the archive was requested (HTTP 500)' } } });
      const r = run(['access-to-care']);
      expect(r.status).toBe(0);
      expect(r.rows['access-to-care'].status).toBe('private');
      expect(r.stdout).toMatch(/::warning::access-to-care: private on GitHub but not marked/);
      expect(r.stdout + r.report).not.toMatch(/app\/model\.ts|claude-opus-4-7/);
    });

    test('a repo the token cannot read is skipped with a warning, not a failure', () => {
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });
      const r = run(['access-to-jobs', 'access-to-gone']);
      expect(r.status).toBe(0);
      expect(r.rows['access-to-gone']).toMatchObject({ status: 'skipped' });
      expect(r.stdout).toMatch(/::warning::access-to-gone: not readable/);
      expect(r.report).toContain('### Not checked\n\n- access-to-gone: not readable with this token');
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=0 errors=0 skipped=1 private=0 -->');
    });

    test('an archive that cannot be downloaded is an error: exit 1, and the other repos are still scanned', () => {
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' }, meta: { tarball: { error: 'Server Error (HTTP 500)' } } });
      repo('access-to-food', { files: { 'api/claude.ts': `'${ANSWERS}'\n` } });
      const r = run(['access-to-jobs', 'access-to-food']);
      expect(r.status).toBe(1);
      expect(r.rows['access-to-jobs'].status).toBe('error');
      expect(r.rows['access-to-food']).toMatchObject({ status: 'ok', shared: 1 });
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=0 errors=1 skipped=0 private=0 -->');
      expect(r.report).toContain('### Errors\n\n- access-to-jobs: could not be read');
    });

    test('a registry entry that is not a repo name is an error and is never used as a path', () => {
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });
      const r = run(['../access-to-jobs', 'access-to-jobs']);
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/Not a repo name/);
      expect(r.rows['access-to-jobs']).toMatchObject({ status: 'ok' });
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=0 errors=1 skipped=0 private=0 -->');
      expect(r.report).toContain('| (not a repo name) | error |');
    });

    test('the hub is never scanned', () => {
      repo('access-to', { files: { 'tests/x.test.js': "'claude-opus-4-7'\n" } });
      repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });
      const r = run([{ name: 'access-to', role: 'hub' }, 'access-to-jobs']);
      expect(r.status).toBe(0);
      expect(r.rows['access-to']).toBeUndefined();
    });

    test('exceptions apply by repo name, and unused ones are noted only for repos that were scanned', () => {
      const reason = 'The evaluation set is graded with a stronger model on purpose.';
      repo('access-to-hr', { files: { 'scripts/run-evals.mjs': "'claude-opus-5-5'\n" } });
      repo('access-to-food', { files: { 'scripts/run-evals.mjs': "'claude-opus-5-5'\n" } });
      const exceptions = [
        { repo: 'access-to-hr', path: 'scripts/*', model: 'claude-opus-5-5', reason },
        { repo: 'access-to-energy', model: 'claude-opus-4-7', reason },
      ];
      const r = run(['access-to-hr', 'access-to-food', { name: 'access-to-energy', visibility: 'private' }], config({ exceptions }));
      expect(r.status).toBe(1);
      expect(r.rows['access-to-hr']).toMatchObject({ status: 'ok', allowed: 1, different: 0 });
      expect(r.rows['access-to-food']).toMatchObject({ status: 'findings', different: 1 });
      expect(r.report).toContain(`- access-to-hr \`scripts/run-evals.mjs\`: \`claude-opus-5-5\`. ${reason}`);
      expect(r.report).not.toContain('### Exceptions that matched nothing');
    });

    test('never writes to a child repo: the script has no write call to the GitHub API', () => {
      const src = fs.readFileSync(SCRIPT, 'utf-8');
      expect(src).not.toMatch(/gh api[^\n]*(-X|--method)\s*(POST|PUT|PATCH|DELETE)/);
      expect(src).not.toMatch(/\bgit (push|commit)\b/);
      expect(src).not.toMatch(/graphql/i);
      // One helper talks to GitHub, and nothing else does.
      expect(src.split('\n').filter((l) => !l.trim().startsWith('#') && /\bgh api\b/.test(l))).toEqual(['api() { gh api "$1"; }']);
    });

    test('never writes to the fixture or to a checkout (read-only)', () => {
      const dir = repo('access-to-food', { files: { 'api/claude.ts': "'claude-sonnet-5'\n" } });
      run(['access-to-food']);
      expect(fs.readdirSync(dir)).toEqual(['api']);
      expect(fs.readFileSync(path.join(dir, 'api/claude.ts'), 'utf-8')).toBe("'claude-sonnet-5'\n");
      const s = scan({ 'api/claude.ts': "'claude-sonnet-5'\n" });
      expect(fs.readdirSync(s.dir)).toEqual(['api']);
    });
  });

  describe('the shared models have an end date', () => {
    const clean = () => repo('access-to-jobs', { files: { 'README.md': '# Skill\n' } });

    test('far from the date: no finding, and the table says how far', () => {
      clean();
      const r = run(['access-to-jobs']);
      expect(r.status).toBe(0);
      expect(r.report).toContain(`| answers: Answers a person reads | \`${ANSWERS}\` | 2027-12-21 (363 days away) |`);
      expect(r.report).toContain(`| checks: Safety checks | \`${CHECKS}\` | 2027-10-07 (288 days away) |`);
    });

    test('from warn_days before the date, that job is a finding with what to do: exit 1', () => {
      clean();
      const r = run(['access-to-jobs'], { MODEL_CONFORMANCE_TODAY: '2027-07-09' });
      expect(r.status).toBe(1);
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=1 errors=0 skipped=0 private=0 -->');
      expect(r.report).toContain(`- The shared model for **checks**, \`${CHECKS}\`, can be retired from 2027-10-07, which is 90 day(s) away. Check the date at https://example.org/model-deprecations.`);
      expect(r.report).toContain("run each app's tests and evaluation sets on it");
      expect(r.report).not.toContain('The shared model for **answers**');
      expect(r.stdout).toMatch(/::warning::The shared model for checks/);
      // One day earlier it is not due yet.
      expect(run(['access-to-jobs'], { MODEL_CONFORMANCE_TODAY: '2027-07-08' }).status).toBe(0);
    });

    test('after the date it says how long ago, and both jobs can be due at once', () => {
      clean();
      const r = run(['access-to-jobs'], { MODEL_CONFORMANCE_TODAY: '2027-12-31' });
      expect(r.status).toBe(1);
      expect(r.report.split('\n')[0]).toBe('<!-- model-conformance findings=2 errors=0 skipped=0 private=0 -->');
      expect(r.report).toContain('can be retired from 2027-12-21, which was 10 day(s) ago');
      expect(r.report).toContain('| 2027-10-07 (85 days ago) |');
    });

    test('warn_days comes from the setting, and a job with no date is never due', () => {
      clean();
      expect(run(['access-to-jobs'], { MODEL_CONFORMANCE_TODAY: '2027-07-09', ...config({ warn_days: 30 }) }).status).toBe(0);
      const r = run(['access-to-jobs'], { MODEL_CONFORMANCE_TODAY: '2030-01-01', ...config({ roles: { answers: { model: ANSWERS } } }) });
      expect(r.status).toBe(0);
      expect(r.report).toContain(`| answers | \`${ANSWERS}\` | not set |`);
    });

    test("a checkout run never fails on the date: a child repo's CI cannot change it", () => {
      const r = scan({ 'api/claude.ts': `'${ANSWERS}'\n` }, { env: { MODEL_CONFORMANCE_TODAY: '2028-06-01' } });
      expect(r.status).toBe(0);
      expect(r.report).toContain(`| answers: Answers a person reads | \`${ANSWERS}\` | 2027-12-21 |`);
      expect(r.report).not.toContain('### Findings');
    });

    test('a date override that is not a date stops the run', () => {
      const r = scan({ 'README.md': '# App\n' }, { env: { MODEL_CONFORMANCE_TODAY: 'tomorrow' } });
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/MODEL_CONFORMANCE_TODAY must be YYYY-MM-DD/);
    });
  });
});

describe('ecosystem-drift.yml runs the scan', () => {
  const wf = () => fs.readFileSync(WORKFLOW, 'utf-8');

  test('a step runs model-conformance.sh with --report, on the read token', () => {
    expect(wf()).toMatch(/id: models\n\s+env:\n\s+GH_TOKEN: \$\{\{ secrets\.ECOSYSTEM_READ_TOKEN \|\| github\.token \}\}\n\s+run: \|\n\s+set \+e\n\s+\.github\/scripts\/model-conformance\.sh --report "\$RUNNER_TEMP\/models\.md"/);
  });

  test('its report goes into the one tracking issue, counted with the others', () => {
    const w = wf();
    expect(w).toContain('MODEL_RC: ${{ steps.models.outputs.rc }}');
    expect(w).toMatch(/FINDINGS=\$\(\(.*\$\(count findings "\$MODEL_REPORT"\)/);
    expect(w).toMatch(/ERRORS=\$\(\(.*\$\(count errors "\$MODEL_REPORT"\)/);
    expect(w).toMatch(/for EXTRA in "\$ZIP_REPORT" "\$CRISIS_REPORT" "\$MODEL_REPORT"/);
  });

  test('a missing report fails the job, and a finding keeps the run red', () => {
    const w = wf();
    expect(w).toMatch(/if \[ ! -s "\$MODEL_REPORT" \]; then[\s\S]*?exit 1/);
    expect(w).toMatch(/\[ "\$MODEL_RC" -ne 0 \]/);
  });

  test('the header line of a report is read the way the workflow reads it', () => {
    // count() in the workflow takes the number after "<name>=" on line 1.
    const line = '<!-- model-conformance findings=12 errors=3 skipped=4 private=5 -->';
    const count = (name) => Number(line.replace(new RegExp(`.*${name}=([0-9]+).*`), '$1'));
    expect([count('findings'), count('errors'), count('skipped')]).toEqual([12, 3, 4]);
  });
});

describe('docs/shared-models.md', () => {
  test('the guide names the script, the setting, and each job with its current model', () => {
    const guide = fs.readFileSync(GUIDE, 'utf-8');
    const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf-8'));
    expect(guide).toContain('.github/config/models.json');
    expect(guide).toContain('model-conformance.sh');
    Object.entries(cfg.roles).forEach(([role, { model, retires_no_sooner_than: date }]) => {
      expect(guide).toMatch(new RegExp(`\\| ${role} \\|[^\\n]*\`${model}\`[^\\n]*${date}`));
    });
    expect(guide).toContain(cfg.source);
  });

  test('the guide carries the shared notice with 911 and 988', () => {
    const guide = fs.readFileSync(GUIDE, 'utf-8');
    expect(guide).toContain('**Educational information only.**');
    expect(guide).toContain('Call 911');
    expect(guide).toContain('call or text 988');
  });
});
