#!/usr/bin/env node

import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises';
import { join, resolve, relative, dirname } from 'node:path';
import { parseArgs } from 'node:util';

interface StripOptions {
  jsdoc: boolean;
  inline: boolean;
  html: boolean;
  sourcemap: boolean;
  'dry-run': boolean;
  all: boolean;
  out?: string;
  help: boolean;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    jsdoc:      { type: 'boolean', default: false, short: 'j' },
    inline:     { type: 'boolean', default: false, short: 'i' },
    html:       { type: 'boolean', default: false, short: 'H' },
    sourcemap:  { type: 'boolean', default: false, short: 's' },
    all:        { type: 'boolean', default: false, short: 'a' },
    'dry-run':  { type: 'boolean', default: false, short: 'n' },
    out:        { type: 'string',                  short: 'o' },
    help:       { type: 'boolean', default: false, short: 'h' },
  },
});

const opts = values as StripOptions;

if (opts.help || positionals.length === 0) {
  console.log(`
strip-wc-comments — strip comments from distributed web component JS files

Usage:
  strip-wc-comments [options] <file-or-dir> [...]

Options:
  -j, --jsdoc       Strip JSDoc comments (/** ... */)
  -i, --inline      Strip single-line comments (// ...)
  -H, --html        Strip HTML comments inside template literals (<!-- ... -->)
  -s, --sourcemap   Strip //# sourceMappingURL lines
  -a, --all         Strip all comment types (default if no flags given)
  -n, --dry-run     Print what would change without writing files
  -o, --out <dir>   Write cleaned files to <dir> instead of modifying in place
  -h, --help        Show this help

Examples:
  strip-wc-comments ./node_modules/@my-lib/elements/
  strip-wc-comments --jsdoc --html -o dist-clean/ ./dist/
  strip-wc-comments --dry-run ./node_modules/@my-lib/elements/
`);
  process.exit(0);
}

if (opts.all || (!opts.jsdoc && !opts.inline && !opts.html && !opts.sourcemap)) {
  opts.jsdoc = opts.inline = opts.html = opts.sourcemap = true;
}

async function collectFiles(paths: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const p of paths) {
    const abs = resolve(p);
    const info = await stat(abs);
    if (info.isFile() && abs.endsWith('.js')) {
      files.push(abs);
    } else if (info.isDirectory()) {
      files.push(...await walkDir(abs));
    }
  }
  return files;
}

async function walkDir(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walkDir(full));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(full);
    }
  }
  return files;
}

function stripComments(source: string): string {
  let result = source;

  if (opts.jsdoc) {
    result = result.replace(/\/\*\*[\s\S]*?\*\//g, '');
  }

  if (opts.html) {
    result = stripHtmlCommentsInTemplateLiterals(result);
  }

  if (opts.inline) {
    result = stripInlineComments(result);
  }

  if (opts.sourcemap) {
    result = result.replace(/^\/\/# sourceMappingURL=.*$/gm, '');
  }

  result = result.replace(/\n{3,}/g, '\n\n');
  result = result.trimEnd() + '\n';

  return result;
}

function stripHtmlCommentsInTemplateLiterals(source: string): string {
  return source.replace(/html\s*`([\s\S]*?)`/g, (_match, inner: string) => {
    const cleaned = inner.replace(/<!--[\s\S]*?-->/g, '');
    return `html \`${cleaned}\``;
  });
}

function stripInlineComments(source: string): string {
  const lines = source.split('\n');
  const result: string[] = [];

  for (const line of lines) {
    const stripped = removeLineComment(line);
    if (stripped !== null) {
      result.push(stripped);
    }
  }

  return result.join('\n');
}

function removeLineComment(line: string): string | null {
  const trimmed = line.trimStart();

  if (trimmed.startsWith('//# source')) return line;
  if (trimmed.startsWith('//!')) return line;

  if (trimmed.startsWith('//')) {
    return null;
  }

  let inString = false;
  let stringChar = '';
  let inTemplate = 0;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (inString) {
      if (ch === '\\') { i++; continue; }
      if (ch === stringChar) { inString = false; }
      continue;
    }

    if (ch === '`') {
      inTemplate = inTemplate > 0 ? inTemplate - 1 : 1;
      continue;
    }

    if (inTemplate > 0) {
      if (ch === '$' && next === '{') { inTemplate++; i++; }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      const before = line.slice(0, i).trimEnd();
      return before || null;
    }
  }

  return line;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

async function run(): Promise<void> {
  const files = await collectFiles(positionals);

  if (files.length === 0) {
    console.error('No .js files found.');
    process.exit(1);
  }

  let changed = 0;
  let totalSaved = 0;

  for (const file of files) {
    const original = await readFile(file, 'utf8');
    const cleaned = stripComments(original);
    const saved = original.length - cleaned.length;

    if (saved <= 0) continue;
    changed++;
    totalSaved += saved;

    const display = relative(process.cwd(), file);

    if (opts['dry-run']) {
      console.log(`  ${display}  (−${formatBytes(saved)})`);
      continue;
    }

    if (opts.out) {
      const base = resolve(positionals[0]);
      const baseDir = (await stat(base)).isDirectory() ? base : dirname(base);
      const rel = relative(baseDir, file);
      const dest = join(resolve(opts.out), rel);
      const dir = dest.slice(0, dest.lastIndexOf('/'));
      await mkdir(dir, { recursive: true });
      await writeFile(dest, cleaned, 'utf8');
      console.log(`  ${display} → ${relative(process.cwd(), dest)}  (−${formatBytes(saved)})`);
    } else {
      await writeFile(file, cleaned, 'utf8');
      console.log(`  ${display}  (−${formatBytes(saved)})`);
    }
  }

  const verb = opts['dry-run'] ? 'would strip' : 'stripped';
  console.log(`\n${changed}/${files.length} files ${verb}, ${formatBytes(totalSaved)} total`);
}

run().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
