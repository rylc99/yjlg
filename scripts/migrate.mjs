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
