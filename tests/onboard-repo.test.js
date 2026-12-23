/**
 * onboard-repo.sh must accept every pillar the registry schema allows.
 * It checks the pillar before the repo name, so an invalid repo name lets
 * these tests stop the script before it reaches the network.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, '.github/scripts/onboard-repo.sh');
const schema = JSON.parse(fs.readFileSync(path.join(ROOT, '.github/schemas/repos.schema.json'), 'utf8'));
const pillars = schema.properties.repos.items.properties.pillar.enum;

const run = (pillar) => {
  const r = spawnSync('bash', [SCRIPT, 'Not_A_Valid_Name', pillar, 'nationwide'], { encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
};

describe('onboard-repo.sh pillar check', () => {
  test.each(pillars)('accepts the %s pillar', (pillar) => {
    const { status, out } = run(pillar);
    expect(status).toBe(1);
    expect(out).not.toContain('Invalid pillar');
    expect(out).toContain('Invalid repo name');
  });

  test('rejects a pillar that is not in the schema', () => {
    const { status, out } = run('not-a-pillar');
    expect(status).toBe(1);
    expect(out).toContain('Invalid pillar');
  });
});
