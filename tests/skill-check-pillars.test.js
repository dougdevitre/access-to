/**
 * The reusable skill check (.github/workflows/reusable-skill-check.yml) runs in
 * the calling repo, where it cannot read the hub's repos.json. So it carries
 * its own list of pillars. This test keeps that list equal to the pillars in
 * repos.json, so a new pillar cannot be added to the registry and then be
 * rejected by the shared check.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'reusable-skill-check.yml');
const REPOS = path.join(ROOT, '.github', 'config', 'repos.json');

describe('reusable skill check: pillar list', () => {
  const workflow = fs.readFileSync(WORKFLOW, 'utf8');
  const registry = JSON.parse(fs.readFileSync(REPOS, 'utf8'));

  test('the workflow declares one pillar list', () => {
    expect(workflow.match(/VALID_PILLARS="[^"]*"/g)).toHaveLength(1);
  });

  test('the list holds exactly the pillars in repos.json', () => {
    const listed = workflow.match(/VALID_PILLARS="([^"]*)"/)[1].trim().split(/\s+/).sort();
    const pillars = [...new Set(registry.repos.map((repo) => repo.pillar))].sort();
    expect(pillars.length).toBeGreaterThan(0);
    expect(listed).toEqual(pillars);
  });

  test('no pillar is listed twice', () => {
    const listed = workflow.match(/VALID_PILLARS="([^"]*)"/)[1].trim().split(/\s+/);
    expect(new Set(listed).size).toBe(listed.length);
  });
});
