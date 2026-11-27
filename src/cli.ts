#!/usr/bin/env node
import { readFileSync } from 'node:fs';

const USAGE = `Usage: crewload [options]

Options:
  --version  print the version and exit
  --help     print this help and exit
`;

// The version is read from package.json at run time (the package root is one level above dist/).
function version(): string {
  const file = new URL('../package.json', import.meta.url);
  return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
}

function main(args: string[]): number {
  const [first] = args;
  if (first === undefined || first === '--help' || first === '-h') {
    process.stdout.write(USAGE);
    return 0;
  }
  if (first === '--version') {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  process.stderr.write(`crewload: unknown option '${first}'\nRun 'crewload --help'\n`);
  return 2;
}

process.exitCode = main(process.argv.slice(2));
