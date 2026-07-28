import { readFile, writeFile, cp } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'chai';

const exec = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const CLI = join(__dirname, '..', 'strip-wc-comments.js');
const FIXTURE = join(__dirname, 'fixtures', 'wc-example.js');
const TMP = join(__dirname, 'fixtures', '_tmp.js');

async function run(...args) {
  const { stdout } = await exec('node', [CLI, ...args]);
  return stdout;
}

async function stripFixture(...flags) {
  await cp(FIXTURE, TMP);
  await run(...flags, TMP);
  return readFile(TMP, 'utf8');
}

describe('strip-wc-comments', function () {

  afterEach(async function () {
    try { await import('node:fs').then(fs => fs.unlinkSync(TMP)); } catch {}
  });

  describe('--all (default)', function () {
    it('should strip JSDoc comments', async function () {
      const result = await stripFixture();
      expect(result).to.not.match(/\/\*\*/);
      expect(result).to.not.include('@summary');
      expect(result).to.not.include('@alias');
    });

    it('should strip inline comments', async function () {
      const result = await stripFixture();
      expect(result).to.not.include('// workaround');
      expect(result).to.not.include('// TODO');
      expect(result).to.not.include('// container');
    });

    it('should strip HTML comments in template literals', async function () {
      const result = await stripFixture();
      expect(result).to.not.include('<!--');
      expect(result).to.not.include('-->');
    });

    it('should strip sourceMappingURL', async function () {
      const result = await stripFixture();
      expect(result).to.not.include('sourceMappingURL');
    });

    it('should preserve functional code', async function () {
      const result = await stripFixture();
      expect(result).to.include("import { LitElement, html } from 'lit'");
      expect(result).to.include('class WcExample');
      expect(result).to.include('render()');
      expect(result).to.include('<slot></slot>');
      expect(result).to.include('<slot name="header"></slot>');
      expect(result).to.include("customElement('wc-example')");
      expect(result).to.include('export { WcExample }');
    });
  });

  describe('individual flags', function () {
    it('--jsdoc should only strip JSDoc comments', async function () {
      const result = await stripFixture('--jsdoc');
      expect(result).to.not.match(/\/\*\*/);
      expect(result).to.include('// workaround');
      expect(result).to.include('<!--');
      expect(result).to.include('sourceMappingURL');
    });

    it('--inline should only strip inline comments', async function () {
      const result = await stripFixture('--inline');
      expect(result).to.not.include('// workaround');
      expect(result).to.not.include('// TODO');
      expect(result).to.include('/**');
      expect(result).to.include('<!--');
      expect(result).to.include('sourceMappingURL');
    });

    it('--html should only strip HTML comments', async function () {
      const result = await stripFixture('--html');
      expect(result).to.not.include('<!--');
      expect(result).to.include('/**');
      expect(result).to.include('// workaround');
      expect(result).to.include('sourceMappingURL');
    });

    it('--sourcemap should only strip sourceMappingURL', async function () {
      const result = await stripFixture('--sourcemap');
      expect(result).to.not.include('sourceMappingURL');
      expect(result).to.include('/**');
      expect(result).to.include('// workaround');
      expect(result).to.include('<!--');
    });
  });

  describe('--dry-run', function () {
    it('should not modify the file', async function () {
      await cp(FIXTURE, TMP);
      const before = await readFile(TMP, 'utf8');
      await run('--dry-run', TMP);
      const after = await readFile(TMP, 'utf8');
      expect(after).to.equal(before);
    });

    it('should report bytes saved', async function () {
      await cp(FIXTURE, TMP);
      const output = await run('--dry-run', TMP);
      expect(output).to.include('would strip');
    });
  });

  describe('--out', function () {
    const OUT_DIR = join(__dirname, 'fixtures', '_out');

    afterEach(async function () {
      try {
        const fs = await import('node:fs');
        fs.rmSync(OUT_DIR, { recursive: true, force: true });
      } catch {}
    });

    it('should write cleaned file to output dir without modifying original', async function () {
      const before = await readFile(FIXTURE, 'utf8');
      await run('--out', OUT_DIR, FIXTURE);
      const after = await readFile(FIXTURE, 'utf8');
      expect(after).to.equal(before);

      const cleaned = await readFile(join(OUT_DIR, 'wc-example.js'), 'utf8');
      expect(cleaned).to.not.match(/\/\*\*/);
      expect(cleaned).to.not.include('<!--');
    });
  });

  describe('regex literals', function () {
    it('should preserve regex containing escaped slashes', async function () {
      const result = await stripFixture();
      expect(result).to.include('/^\\.\\.\?\\//.test(path)');
    });

    it('should preserve regex with slashes in character classes', async function () {
      const result = await stripFixture();
      expect(result).to.include('[^./]');
    });

    it('should preserve regex flags', async function () {
      const result = await stripFixture();
      expect(result).to.include('$/i');
    });
  });

  describe('block comments', function () {
    it('should strip non-JSDoc block comments', async function () {
      const result = await stripFixture();
      expect(result).to.not.include('legacy method');
      expect(result).to.not.include('backwards compat');
    });

    it('should preserve block comments inside css template literals', async function () {
      const result = await stripFixture();
      expect(result).to.include('fallback color');
    });

    it('should preserve code around block comments', async function () {
      const result = await stripFixture();
      expect(result).to.include('getUrl()');
      expect(result).to.include('https://example.com');
    });
  });

  describe('multi-line template literals', function () {
    it('should preserve content inside css template literals', async function () {
      const result = await stripFixture();
      expect(result).to.include('display: block');
      expect(result).to.include('var(--my-color, #333)');
    });

    it('should preserve // inside template literals', async function () {
      const result = await stripFixture();
      expect(result).to.include('// this line inside css template should stay');
    });
  });

  describe('no excess blank lines', function () {
    it('should collapse 3+ consecutive newlines to 2', async function () {
      const result = await stripFixture();
      expect(result).to.not.match(/\n{3,}/);
    });
  });
});
