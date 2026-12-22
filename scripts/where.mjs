// Says where the work stands: the branches that hold something `main` does not have yet.
// Every session begins with it (CLAUDE.md, "Branches"). It changes nothing but the local copy of the branches.
import { execFileSync } from 'node:child_process';

function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

const say = (line) => process.stdout.write(`${line}\n`);

// A cloud session gets only the newest commits. Without the older ones, finished branches look unfinished.
if (git('rev-parse', '--is-shallow-repository') === 'true') git('fetch', '--unshallow', 'origin');
const asked = git('fetch', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*');

const main = git('log', '-1', '--format=%cr: %s', 'origin/main');
if (main === null) {
  say('There is no `main` on GitHub that can be read from here.');
  process.exit(1);
}
if (asked === null) say('GitHub did not answer. This is what was known before:\n');

const open = git(
  'for-each-ref',
  '--sort=-committerdate',
  '--format=%(refname:lstrip=3)%09%(committerdate:relative)%09%(subject)',
  '--no-merged=origin/main',
  'refs/remotes/origin',
)
  .split('\n')
  .map((row) => row.split('\t'))
  .filter(([name]) => name && name !== 'HEAD' && name !== 'windows-results');

say(`You are on   ${git('branch', '--show-current') || '(no branch)'}`);
say(`main         ${main}`);
say(open.length ? '\nNot in main yet, the newest first:' : '\nEverything on GitHub is in main.');
for (const [name, when, subject] of open) say(`  origin/${name}\n      ${when}: ${subject}`);
