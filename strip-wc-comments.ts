#!/usr/bin/env node

import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises';
import { join, resolve, relative, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import * as acorn from 'acorn';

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

interface Span { start: number; end: number }

function stripComments(source: string): string {
  const removals: Span[] = [];

  const comments: Array<{ block: boolean; text: string; start: number; end: number }> = [];
  const templateRanges: Span[] = [];

  try {
    for (const token of acorn.tokenizer(source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      onComment(block: boolean, text: string, start: number, end: number) {
        comments.push({ block, text, start, end });
      },
      allowHashBang: true,
    })) {
      if (token.type.label === 'template' || token.type.label === '`') {
        templateRanges.push({ start: token.start, end: token.end });
      }
    }
  } catch {
    return source;
  }

  for (const c of comments) {
    if (c.block) {
      const isJsdoc = c.text.startsWith('*');
      if (isJsdoc && opts.jsdoc) removals.push({ start: c.start, end: c.end });
      if (!isJsdoc) removals.push({ start: c.start, end: c.end });
    } else {
      const isSourcemap = c.text.startsWith('# sourceMappingURL=');
      const isShebang = c.text.startsWith('!');
      if (isSourcemap) {
        if (opts.sourcemap) removals.push({ start: c.start, end: c.end });
      } else if (isShebang) {
        continue;
      } else if (opts.inline) {
        removals.push({ start: c.start, end: c.end });
      }
    }
  }

  if (opts.html) {
    for (const t of templateRanges) {
      if (t.end - t.start < 7) continue;
      const content = source.slice(t.start, t.end);
      let searchFrom = 0;
      while (true) {
        const openIdx = content.indexOf('<!--', searchFrom);
        if (openIdx === -1) break;
        const closeIdx = content.indexOf('-->', openIdx + 4);
        if (closeIdx === -1) break;
        removals.push({ start: t.start + openIdx, end: t.start + closeIdx + 3 });
        searchFrom = closeIdx + 3;
      }
    }
  }

  if (removals.length === 0) return source;

  removals.sort((a, b) => a.start - b.start);

  const out: string[] = [];
  let pos = 0;
  for (const r of removals) {
    if (r.start > pos) {
      out.push(source.slice(pos, r.start));
    }
    const before = source.slice(source.lastIndexOf('\n', r.start - 1) + 1, r.start);
    const after = source.slice(r.end, source.indexOf('\n', r.end));
    if (before.trim() === '' && after.trim() === '') {
      const lineEnd = source.indexOf('\n', r.end);
      pos = lineEnd === -1 ? r.end : lineEnd + 1;
      if (out.length > 0 && out[out.length - 1].endsWith('\n')) {
        continue;
      }
    } else {
      pos = r.end;
    }
  }
  if (pos < source.length) {
    out.push(source.slice(pos));
  }

  let result = out.join('');
  result = result.replace(/[ \t]+$/gm, '');
  result = result.replace(/\n{3,}/g, '\n\n');
  result = result.trimEnd() + '\n';

  return result;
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
