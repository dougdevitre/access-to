/**
 * A play button speaks the words on the page, or it is not shown.
 *
 * On December 25, 2026 six descriptions changed while the ElevenLabs account
 * was out of credits. The old recordings kept playing over the new words, and
 * two clips that had been recorded were thrown away because the others failed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { JSDOM } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = read('index.html');
const data = JSON.parse(new JSDOM(html).window.document.getElementById('app-data').textContent);
const manifest = JSON.parse(read('audio/manifest.json'));

async function openHome(clips) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://dougdevitre.org/', pretendToBeVisual: true });
  const { window } = dom;
  const played = [];
  window.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  window.scrollTo = () => {};
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.Audio = function (src) { played.push(src); return { addEventListener() {}, pause() {}, play: () => Promise.resolve() }; };
  window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ clips }) });
  window.eval(read('app.js'));
  await new Promise((r) => setTimeout(r, 20));
  return { window, document: window.document, played };
}

const current = Object.fromEntries(
  Object.entries(data.clip_shas).map(([id, sha]) => [id, { file: `audio/${id}.mp3`, sha }]));

describe('homepage play buttons', () => {
  test('every script on the page carries the sha of its recording', () => {
    expect(Object.keys(data.clip_shas).sort()).toEqual(Object.keys(data.clips).sort());
    Object.values(data.clip_shas).forEach((sha) => expect(sha).toMatch(/^[0-9a-f]{16}$/));
  });

  test('a clip that matches is offered, and a new recording gets a new address', async () => {
    const { document, played } = await openHome(current);
    const welcome = document.querySelector('[data-clip="welcome"]');
    expect(welcome.hidden).toBe(false);
    welcome.click();
    expect(played).toEqual([`audio/welcome.mp3?v=${data.clip_shas.welcome}`]);
  });

  test('a clip of older words is not offered', async () => {
    const old = { ...current, welcome: { file: 'audio/welcome.mp3', sha: '0000000000000000' } };
    const { document, played } = await openHome(old);
    const welcome = document.querySelector('[data-clip="welcome"]');
    expect(welcome.hidden).toBe(true);
    welcome.click();
    expect(played).toEqual([]);
  });

  test('the sheet for a project hides Listen when its clip is older', async () => {
    const id = 'access-to-food';
    const open = async (clips) => {
      const { document } = await openHome(clips);
      const door = document.querySelector(`[data-id="${id}"], [data-project="${id}"], #door-${id}`)
        || [...document.querySelectorAll('.door')].find((d) => d.textContent.includes('Access to Food'));
      door.click();
      const listen = document.querySelector('.sheet-listen');
      expect(document.querySelector('.sheet-transcript p').textContent).toBe(data.clips[id]);
      return listen.hidden;
    };
    expect(await open(current)).toBe(false);
    expect(await open({ ...current, [id]: { file: `audio/${id}.mp3`, sha: 'ffffffffffffffff' } })).toBe(true);
  });
});

describe('recording', () => {
  test('the clips already recorded keep their sha, so nothing is recorded twice', () => {
    const upToDate = Object.keys(data.clip_shas).filter((id) => (manifest.clips[id] || {}).sha === data.clip_shas[id]);
    const out = spawnSync(path.join(ROOT, '.github/scripts/generate-narration.sh'), ['--dry-run'], { encoding: 'utf8' });
    const log = out.stdout + out.stderr;
    expect((log.match(/skipped/g) || []).length).toBe(upToDate.length);
  });

  test('when some clips fail, the ones that worked are saved and the job still fails', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'narration-'));
    fs.mkdirSync(path.join(tmp, '.github'));
    for (const d of ['config', 'scripts']) fs.cpSync(path.join(ROOT, '.github', d), path.join(tmp, '.github', d), { recursive: true });
    const bin = path.join(tmp, 'bin');
    fs.mkdirSync(bin);
    // Stands in for curl: refuses one script as out of credits, returns audio for the rest.
    fs.writeFileSync(path.join(bin, 'curl'), `#!/usr/bin/env bash
out=""; body=""
while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift;; --data-binary) body="$2"; shift;; esac; shift; done
if [[ "$body" == *'"text": "Access to Health.'* ]]; then echo '{"detail":{"code":"quota_exceeded"}}' > "$out"; printf 401
else { printf 'ID3'; head -c 4000 /dev/zero; } > "$out"; printf 200; fi
`, { mode: 0o755 });
    const run = spawnSync(path.join(tmp, '.github/scripts/generate-narration.sh'), [], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, ELEVENLABS_API_KEY: 'test-only' },
    });
    expect(run.status).toBe(1);
    const saved = JSON.parse(fs.readFileSync(path.join(tmp, 'audio/manifest.json'), 'utf8')).clips;
    expect(saved['access-to-health']).toBeUndefined();
    expect(saved['access-to-jobs'].sha).toBe(data.clip_shas['access-to-jobs']);
    expect(Object.keys(saved).length).toBe(Object.keys(data.clip_shas).length - 1);
  });

  test('the job keeps what was recorded, and both jobs can push at the same time', () => {
    const narration = read('.github/workflows/generate-narration.yml');
    expect(narration).toMatch(/- name: Commit audio\n\s+if: \$\{\{ !cancelled\(\) \}\}/);
    for (const wf of [narration, read('.github/workflows/generate-content.yml')]) {
      expect(wf).toContain('git pull --rebase --quiet origin "$GITHUB_REF_NAME" && git push');
    }
  });
});
