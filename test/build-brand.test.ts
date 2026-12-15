import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { after, test, type TestContext } from 'node:test';

const script = fileURLToPath(
  new URL('../skills/docs/build-brand/templates/brand.py', import.meta.url)
);
interface FontSource {
  npm: string;
  tarball: string;
  integrity: string;
  file: string;
  sha256: string;
}

const { font: fontSource } = JSON.parse(
  readFileSync(
    new URL('../docs/_assets/brand/brand.json', import.meta.url),
    'utf8'
  )
) as { font: FontSource };
const fontOverride = process.env.BUILD_BRAND_FONT;
const fontArgs = fontOverride ? ['--font', fontOverride] : [];
const fixtureRoot = mkdtempSync(join(tmpdir(), 'build-brand-font-'));
after(() => rmSync(fixtureRoot, { force: true, recursive: true }));

function cachePath(root: string) {
  return join(root, 'tituskirch-skills', 'fonts', `${fontSource.sha256}.ttf`);
}

const font = fontOverride ?? cachePath(fixtureRoot);
let skipFont: string | false = false;
if (!fontOverride) {
  const bootstrap = join(fixtureRoot, 'bootstrap.json');
  writeFileSync(
    bootstrap,
    JSON.stringify({
      name: 'Geist fixture',
      colors: {
        text: { light: '#000000', dark: '#ffffff' },
        accent: { light: '#000000', dark: '#ffffff' }
      },
      segments: [{ text: 'T', color: 'text' }],
      font: fontSource,
      outputs: [join(fixtureRoot, 'bootstrap-outputs')]
    })
  );
  const result = runPython([script, bootstrap], fixtureRoot);
  if (
    result.status === 2 &&
    result.stderr.includes('npm font download unavailable:')
  ) {
    skipFont = result.stderr.trim();
  } else {
    assert.equal(result.status, 0, result.stderr);
  }
}
const withFont = { skip: skipFont };

function runPython(args: string[], cacheRoot = fixtureRoot) {
  return spawnSync('python3', args, {
    encoding: 'utf8',
    env: { ...process.env, XDG_CACHE_HOME: cacheRoot }
  });
}

const colors = {
  text: { light: '#15171e', dark: '#e8ebf2' },
  accent: { light: '#0f766e', dark: '#2dd4bf' }
};
const custom = { light: '#445566', dark: '#aabbcc' };
const assets = ['favicon.svg', 'wordmark-dark.svg', 'wordmark.svg'];

interface BrandConfig {
  segments: { text: string; color: string | typeof custom }[];
  mark?: { light: string; dark: string };
  faviconText?: string;
  faviconSegments?: { text: string; color: string | typeof custom }[];
}

interface SvgNode {
  tag: string;
  attrs: Record<string, string>;
  children: SvgNode[];
}

const parseSvg = `
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

def svg(node):
    namespace = '{http://www.w3.org/2000/svg}'
    assert node.tag.startswith(namespace), node.tag
    return dict(tag=node.tag[len(namespace):], attrs=node.attrib, children=[svg(item) for item in node])

print(json.dumps(svg(ET.parse(Path(sys.argv[1])).getroot())))
`;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'build-brand-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));

  function python(...args: string[]) {
    const result = runPython(args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }

  return {
    file(name: string, value: string) {
      writeFileSync(join(root, name), value);
      return name;
    },
    python,
    config(config: BrandConfig) {
      const file = join(root, 'brand.json');
      writeFileSync(
        file,
        JSON.stringify({
          name: 'Acme & Co.',
          colors,
          font: fontSource,
          outputs: [join(root, 'raw')],
          ...config
        })
      );
      return file;
    },
    build(config: BrandConfig, output = 'out') {
      const target = join(root, output);
      const publicTarget = join(root, `${output}-public`);
      const file = join(root, 'brand.json');
      writeFileSync(
        file,
        JSON.stringify({
          name: 'Acme & Co.',
          colors,
          font: fontSource,
          outputs: [target, publicTarget],
          ...config
        })
      );
      python(script, file, ...fontArgs);
      assert.deepEqual(readdirSync(target).sort(), assets);
      assert.deepEqual(readdirSync(publicTarget).sort(), assets);
      for (const asset of assets) {
        assert.deepEqual(
          readFileSync(join(target, asset)),
          readFileSync(join(publicTarget, asset))
        );
      }
      return {
        read(name: string) {
          return readFileSync(join(root, output, name), 'utf8');
        },
        svg(name: string): SvgNode {
          return JSON.parse(python('-c', parseSvg, join(root, output, name)));
        }
      };
    }
  };
}

function paths(svg: SvgNode): SvgNode[] {
  assert.ok(['svg', 'g', 'path', 'style'].includes(svg.tag), svg.tag);
  return svg.tag === 'path' ? [svg] : svg.children.flatMap(paths);
}

function attribute(node: SvgNode | undefined, key: string) {
  const value = node?.attrs[key];
  assert.ok(value, `missing SVG attribute ${key}`);
  return value;
}

function matrix(node: SvgNode | undefined) {
  const transform = attribute(node, 'transform');
  assert.match(transform, /^matrix\(.*\)$/);
  const values = transform.slice(7, -1).split(' ').map(Number);
  assert.equal(values.length, 6);
  assert.ok(values.every(Number.isFinite));
  return values as [number, number, number, number, number, number];
}

function near(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 0.001, `${value} != ${expected}`);
}

test(
  'produces deterministic, well-formed SVG outlines and per-segment colors',
  withFont,
  (t) => {
    const brand = fixture(t);
    const mark = brand.file(
      'source.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="M30 40H160V160H30Z" fill="#aa5500"/></svg>'
    );
    const config = {
      mark: { light: mark, dark: mark },
      segments: [
        { text: 'T', color: 'text' },
        { text: '/', color: 'accent' },
        { text: 'é', color: custom }
      ]
    };
    const first = brand.build(config);
    const second = brand.build(config, 'again');
    for (const asset of assets) {
      assert.equal(second.read(asset), first.read(asset), asset);
      assert.match(
        first.read(asset),
        /^<!-- Generated by brand\.py from brand\.json, do not edit -->\n/
      );
      const svg = first.svg(asset);
      assert.equal(svg.tag, 'svg');
      assert.equal(svg.attrs['aria-label'], 'Acme & Co.');
      assert.ok(
        paths(svg).every((node) => attribute(node, 'd').startsWith('M'))
      );
    }
    for (const mode of ['light', 'dark'] as const) {
      const svg = first.svg(
        mode === 'light' ? 'wordmark.svg' : 'wordmark-dark.svg'
      );
      assert.equal(svg.attrs.height, '20');
      const ink = paths(svg);
      assert.deepEqual(
        ink.map(({ attrs }) => attrs.fill),
        ['#aa5500', colors.text[mode], colors.accent[mode], custom[mode]]
      );
    }
    assert.match(first.read('favicon.svg'), /prefers-color-scheme:dark/);
  }
);

test(
  'sets the same cap height and ink-to-ink gap for marks of different widths',
  withFont,
  (t) => {
    const brand = fixture(t);
    const input = (name: string, transform: string, path: string) =>
      brand.file(
        name,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g transform="${transform}"><path d="${path}"/></g></svg>`
      );
    // The quadratic reaches y=-10 (before translation), although its control is at -30.
    const wide = input(
      'wide.svg',
      'translate(15 40) scale(2 1)',
      'M10 10Q30 -30 50 10V30H10Z'
    );
    const narrow = input(
      'narrow.svg',
      'translate(40 20) scale(0.5 2)',
      'M30 50H50V90H30Z'
    );
    const output = brand.build({
      mark: { light: wide, dark: narrow },
      segments: [{ text: 'T/', color: 'text' }]
    });
    const rightEdges = [];
    for (const [file, [left, top, right, bottom]] of [
      ['wordmark.svg', [35, 30, 115, 70]],
      ['wordmark-dark.svg', [55, 120, 65, 200]]
    ] as const) {
      const svg = output.svg(file);
      const [mark, text] = svg.children;
      assert.ok(mark && text);
      const [scale, , , , markX, markY] = matrix(mark);
      const [fontScale, , , , glyphX, baseline] = matrix(paths(text)[0]);
      const textX = matrix(text)[4];
      // Geist Bold's T has xMin 11 and reaches the font's 710-unit cap line.
      const firstInk = textX + glyphX + 11 * fontScale;
      const markRight = right * scale + markX;
      near(left * scale + markX, 0);
      near(top * scale + markY, baseline - 710 * fontScale);
      near(bottom * scale + markY, baseline);
      const height = Number(attribute(svg, 'viewBox').split(' ')[3]);
      near(((firstInk - markRight) * 20) / height, 5);
      rightEdges.push(markRight);
    }
    const [wideEdge, narrowEdge] = rightEdges;
    assert.ok(
      wideEdge !== undefined &&
        narrowEdge !== undefined &&
        wideEdge > narrowEdge + 30
    );
  }
);

test(
  'applies Geist GPOS kerning across segments in a text-only wordmark',
  withFont,
  (t) => {
    const output = fixture(t).build({
      segments: [
        { text: 'T', color: 'text' },
        { text: 'o', color: 'accent' }
      ]
    });
    const svg = output.svg('wordmark.svg');
    assert.equal(svg.children.length, 1);
    const glyphs = paths(svg);
    assert.equal(glyphs.length, 2);
    // From the fixture: advances T=599, o=618, cap height 710, GPOS To=-80.
    const width = Number(attribute(svg, 'viewBox').split(' ')[2]);
    assert.ok(width < ((599 + 618) * 20) / 710);
    near(width, ((599 + 618 - 80) * 20) / 710);
    near(matrix(glyphs[1])[4], ((599 - 80) * 20) / 710);
  }
);

test(
  'gives text with and without descenders one glyph size at equal height',
  withFont,
  (t) => {
    const brand = fixture(t);
    const sizes = ['nun', 'gun'].map((text, index) => {
      const svg = brand
        .build({ segments: [{ text, color: 'text' }] }, `line-${index}`)
        .svg('wordmark.svg');
      assert.equal(svg.attrs.height, '20');
      const [, top = NaN, , height = NaN] = attribute(svg, 'viewBox')
        .split(' ')
        .map(Number);
      return { top, height, scale: matrix(paths(svg)[0])[0] };
    });
    const [plain, descending] = sizes;
    assert.ok(plain && descending);
    near(plain.height, descending.height);
    near(plain.top, descending.top);
    near(plain.scale, descending.scale);
    // From the fixture: a-z reach from g's -162 up to i's 722, cap height 710.
    near(plain.height, ((722 + 162) * 20) / 710);
  }
);

test(
  'derives favicon artwork from the accented span, faviconText or faviconSegments',
  withFont,
  (t) => {
    const brand = fixture(t);
    const segments = [
      { text: '[', color: 'text' },
      { text: 'd', color: 'accent' },
      { text: ']uxt', color: 'text' }
    ];
    const output = brand.build({ segments });
    assert.equal(paths(output.svg('wordmark.svg')).length, 6);
    assert.deepEqual(
      paths(output.svg('favicon.svg')).map(({ attrs }) => attrs.fill),
      [
        colors.text.light,
        colors.accent.light,
        colors.text.light,
        colors.text.dark,
        colors.accent.dark,
        colors.text.dark
      ]
    );
    const explicit = brand.build({ segments, faviconText: 'x' }, 'override');
    assert.deepEqual(
      paths(explicit.svg('favicon.svg')).map(({ attrs }) => attrs.fill),
      [colors.accent.light, colors.accent.dark]
    );
    const colored = brand.build(
      {
        segments,
        faviconSegments: [
          { text: '#', color: 'accent' },
          { text: 'g', color: 'text' }
        ]
      },
      'colored'
    );
    assert.deepEqual(
      paths(colored.svg('favicon.svg')).map(({ attrs }) => attrs.fill),
      [
        colors.accent.light,
        colors.text.light,
        colors.accent.dark,
        colors.text.dark
      ]
    );
  }
);

test('rejects CFF OpenType fonts with an actionable diagnostic', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'build-brand-cff-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  writeFileSync(join(root, 'font.ttf'), 'OTTO');
  const config = join(root, 'brand.json');
  writeFileSync(config, JSON.stringify({ label: 'Test', font: 'font.ttf' }));
  const result = spawnSync('python3', [script, config], { encoding: 'utf8' });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /CFF\/OTF fonts are unsupported; use a TrueType/);
});

test('rejects a local font override with the wrong SHA-256 before reading glyph data', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'build-brand-sha-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const override = join(root, 'font.ttf');
  writeFileSync(override, 'arbitrary bytes');
  const config = join(root, 'brand.json');
  writeFileSync(config, JSON.stringify({ label: 'Test', font: fontSource }));
  const result = spawnSync('python3', [script, config, '--font', override], {
    encoding: 'utf8'
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /font SHA-256 mismatch/);
});

test(
  'reads the base and accent contours from a composite Geist glyph',
  withFont,
  (t) => {
    const brand = fixture(t);
    const numberOfContours = brand.python(
      '-c',
      `
from pathlib import Path
import struct
import sys

data = Path(sys.argv[1]).read_bytes()
def fields(fmt, offset):
    return struct.unpack_from(">" + fmt, data, offset)

count, = fields("H", 4)
tables = {}
for i in range(count):
    tag, _, offset, _ = fields("4sIII", 12 + i * 16)
    tables[tag] = offset

# The pinned Geist cmap maps U+00E9 to glyph 263.
glyph = 263
location_format, = fields("h", tables[b"head"] + 50)
stride, fmt, unit = (2, "H", 2) if location_format == 0 else (4, "I", 1)
offset, = fields(fmt, tables[b"loca"] + glyph * stride)
contours, = fields("h", tables[b"glyf"] + unit * offset)
print(contours)
`,
      font
    );
    assert.equal(Number(numberOfContours), -1);
    const output = brand.build({ segments: [{ text: 'é', color: 'text' }] });
    const [glyph] = paths(output.svg('wordmark.svg'));
    assert.equal(attribute(glyph, 'd').match(/M/g)?.length, 3);
  }
);

test(
  'normalizes arc and cubic extrema after rotate and skewX',
  withFont,
  (t) => {
    const brand = fixture(t);
    const source = brand.file(
      'curves.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">' +
        '<g transform="translate(40 50) rotate(90) skewX(45)">' +
        '<path d="M0 0A10 10 0 0 1 20 0L0 0Z M0 4C-16 20 4 20 20 4Z"/>' +
        '</g></svg>'
    );
    const output = brand.build({
      mark: { light: source, dark: source },
      segments: [{ text: 'T', color: 'text' }]
    });
    const [mark] = output.svg('wordmark.svg').children;
    const [scale, , , , x, y] = matrix(mark);
    // The transform maps (x,y) to (40-y, 50+x+y). The cubic has yMax=16,
    // and the arc contributes yMin=-10 and min(x+y)=10-10*sqrt(2).
    const top = 60 - 10 * Math.SQRT2;
    near(24 * scale + x, 0);
    near(top * scale + y, 0);
    near(74 * scale + y, 20);
    near(50 * scale + x, (26 * 20) / (74 - top));
  }
);

const mockRun = `
import io
import runpy
import sys
import urllib.request
from unittest.mock import patch

script, config, response = sys.argv[1:]
sys.argv = [script, config]
if response == 'offline':
    mock = patch.object(urllib.request, 'urlopen', side_effect=AssertionError("unexpected font download"))
else:
    mock = patch.object(urllib.request, 'urlopen', return_value=io.BytesIO(response.encode()))
with mock:
    runpy.run_path(script, run_name='__main__')
`;

test('rejects a response that differs from npm integrity before writing the cache', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'build-brand-integrity-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const config = fixture(t).config({
    segments: [{ text: 'T', color: 'text' }]
  });
  const result = runPython(
    ['-c', mockRun, script, config, 'not the pinned tarball'],
    root
  );
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /npm tarball integrity mismatch/);
  assert.deepEqual(readdirSync(root), []);
});

test(
  'reuses verified cache files offline and repairs a corrupt cache',
  withFont,
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'build-brand-cache-'));
    t.after(() => rmSync(root, { force: true, recursive: true }));
    const cached = cachePath(root);
    const content = readFileSync(font);
    mkdirSync(join(root, 'tituskirch-skills', 'fonts'), { recursive: true });
    writeFileSync(cached, content);
    const config = fixture(t).config({
      segments: [{ text: 'T', color: 'text' }]
    });
    const reuse = () =>
      runPython(['-c', mockRun, script, config, 'offline'], root);
    const offline = reuse();
    assert.equal(offline.status, 0, offline.stderr);

    writeFileSync(cached, 'corrupt font');
    const repair = runPython(
      [
        '-c',
        `
import base64
import hashlib
import io
import json
from pathlib import Path
import runpy
import sys
import tarfile
import urllib.request
from unittest.mock import patch

script, file, font = sys.argv[1:]
config = Path(file)
settings = json.loads(config.read_text())
settings = settings["font"]
data = Path(font).read_bytes()
archive = io.BytesIO()
with tarfile.open(fileobj=archive, mode="w:gz") as tar:
    entry = tarfile.TarInfo(settings["file"])
    entry.size = len(data)
    tar.addfile(entry, io.BytesIO(data))
payload = archive.getvalue()
settings["integrity"] = "sha512-" + base64.b64encode(hashlib.sha512(payload).digest()).decode()
patched_config = config.with_name("repair.json")
original = json.loads(config.read_text())
original["font"] = settings
patched_config.write_text(json.dumps(original))
sys.argv = [script, str(patched_config)]
with patch.object(urllib.request, "urlopen", return_value=io.BytesIO(payload)) as download:
    runpy.run_path(script, run_name="__main__")
    download.assert_called_once()
`,
        script,
        config,
        font
      ],
      root
    );
    assert.equal(repair.status, 0, repair.stderr);
    assert.match(repair.stderr, /cached font SHA-256 mismatch/);
    assert.deepEqual(readFileSync(cached), content);
    const repaired = reuse();
    assert.equal(repaired.status, 0, repaired.stderr);
  }
);
