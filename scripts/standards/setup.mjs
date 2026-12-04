import {accessSync, constants, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import husky from 'husky';
import {git} from './git.mjs';

export function checkNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 19)) {
    throw new Error(
      'package.json:1:1 node-version Use Node >=22.19.0 (see .nvmrc).',
    );
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  checkNode();
  if (process.argv.includes('--doctor')) {
    if (git('.', 'config', '--get', 'core.hooksPath').trim() !== '.husky/_') {
      throw new Error('Run npm run setup:dev to install the Git hooks.');
    }
    for (const [name, mode] of [
      ['pre-commit', '--index'],
      ['pre-push', '--push'],
    ]) {
      accessSync('.husky/_/' + name, constants.X_OK);
      if (
        readFileSync('.husky/' + name, 'utf8') !==
        'node scripts/standards/gate.mjs ' + mode + '\n'
      ) {
        throw new Error(
          '.husky/' + name + ':1:1 hook Missing or incorrect gate command.',
        );
      }
    }
    console.log('Husky commit and push hooks are installed.');
  } else if (process.env.CI !== 'true' && process.env.HUSKY !== '0') {
    const error = husky();
    if (error) {
      throw new Error(error);
    }
    console.log('Installed Husky hooks.');
  }
}
