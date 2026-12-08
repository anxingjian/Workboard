#!/usr/bin/env node
// Create a new personal board outside this source repository. No network calls.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), options = {};
if (args.includes('--help')) {
  console.log('node scripts/init.mjs --dest /absolute/new-board --timezone Europe/London --language en|zh-CN');
  process.exit(0);
}
for (let i = 0; i < args.length; i += 2) {
  if (!['--dest', '--timezone', '--language'].includes(args[i]) || !args[i + 1] || options[args[i]])
    throw new Error('Invalid or duplicate option. Use --help.');
  options[args[i]] = args[i + 1];
}
if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22 or newer required.');
if (!options['--dest'] || !path.isAbsolute(options['--dest'])) throw new Error('--dest must be absolute.');
const language = options['--language'] || 'en';
if (!['en','zh-CN'].includes(language)) throw new Error('Unsupported language.');
const timezone = options['--timezone'] || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
new Intl.DateTimeFormat('en', {timeZone: timezone}).format(); // Reject invalid zones before writing.
const requested = path.resolve(options['--dest']);
if (fs.existsSync(requested)) throw new Error('Destination already exists; refusing to overwrite.');
// Resolve the existing parent to reject aliases/symlinks into the source repo.
const dest = path.join(fs.realpathSync(path.dirname(requested)), path.basename(requested));
const source = fs.realpathSync(root);
if (dest === source || dest.startsWith(source + path.sep)) throw new Error('Keep personal boards outside the source repository.');
fs.mkdirSync(dest, {mode: 0o700});
for (const name of fs.readdirSync(path.join(root, 'template')))
  fs.cpSync(path.join(root, 'template', name), path.join(dest, name), {recursive:true, errorOnExist:true, force:false});
fs.cpSync(path.join(root, 'workboard-maintenance'), path.join(dest, 'agent-guidance/workboard-maintenance'), {recursive:true, errorOnExist:true, force:false});
const boardFile = path.join(dest, 'data/board.json');
const board = JSON.parse(fs.readFileSync(boardFile, 'utf8'));
board.boardId = `workboard-${randomUUID()}`;
board.timezone = timezone;
board.language = language;
fs.writeFileSync(boardFile, JSON.stringify(board,null,2)+'\n', {mode:0o600});
fs.appendFileSync(path.join(dest,'.gitignore'), '\n# Personal data must never be published.\n/data/\n');
const require = createRequire(path.join(dest, 'scripts/build.mjs'));
const Model = require('../src/state.js'), History = require('../src/history.js');
const run = path.join(dest, 'private/initialization');
fs.mkdirSync(run,{recursive:true,mode:0o700});
const stateFile = path.join(run,'state.json');
fs.writeFileSync(stateFile,JSON.stringify({schemaVersion:1,type:'workboard-backup',
  state:Model.validate(Model.empty()),history:History.validate(History.empty())}),{mode:0o600});
execFileSync(process.execPath,[path.join(dest,'scripts/build.mjs'),'--state',stateFile],{stdio:'inherit'});
console.log(`Created ${path.join(dest,'index.html')}\nNo sources connected, schedules created, or messages sent.\nSave the board backup before rebuilding after browser edits.`);
