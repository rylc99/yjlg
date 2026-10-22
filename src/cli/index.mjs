#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContentIndex, readContentIndex } from '../core/indexer.mjs';

export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function runCli(argv = process.argv.slice(2), root = PROJECT_ROOT, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const command = argv[0] || 'index';
  const options = {};
  for (const arg of argv.slice(1)) {
    if (arg.startsWith('--index-file=')) options.indexFile = arg.slice('--index-file='.length);
    else if (arg === '--no-write') options.write = false;
  }

  const commands = {
    index: () => buildContentIndex(root, options),
    'index-check': () => readContentIndex(root, options),
  };
  const run = commands[command];
  if (!run) {
    stderr.write(`Unknown command: ${command}\nAvailable: ${Object.keys(commands).join(', ')}\n`);
    return 2;
  }
  try {
    const result = run();
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result && result.ok === false ? 1 : 0;
  } catch (error) {
    stderr.write(`${error.name}: ${error.message}\n`);
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli();
}
