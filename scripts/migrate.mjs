#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrationStatus, migrate, rollbackMigration, verifyMigration } from '../src/migration.mjs';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const COMMANDS = {
  migrate: () => migrate(PROJECT_ROOT),
  verify: () => verifyMigration(PROJECT_ROOT),
  status: () => migrationStatus(PROJECT_ROOT),
  rollback: () => rollbackMigration(PROJECT_ROOT),
};

function main() {
  const command = process.argv[2] || 'status';
  const run = COMMANDS[command];
  if (!run) {
    process.stderr.write(`Unknown command: ${command}\nAvailable: ${Object.keys(COMMANDS).join(', ')}\n`);
    process.exitCode = 2;
    return;
  }
  try {
    const result = run();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (result && result.ok === false) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`${error.name}: ${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
