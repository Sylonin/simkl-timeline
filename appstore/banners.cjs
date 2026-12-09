// Renders one appstore banner per platform. The store shows each watch the banner of its own
// platform, so each banner frames that platform's list screenshot.
//
// Run from the project root after appstore/screenshots.cjs:
//   node appstore/banners.cjs [platform ...]
// It writes appstore/banners/<platform>.png (720×320) with rsvg-convert.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, 'banners');
const SHOTS = path.join(__dirname, 'screenshots');
const PLATFORMS = ['aplite', 'basalt', 'chalk', 'diorite', 'emery', 'flint', 'gabbro'];
// Centre of the watch screen; screen sizes on the banner keep emery's 200×228 at its real size.
const CX = 568;
const CY = 160;
const RECT_HEIGHT = 228;
const ROUND_DIAMETER = 236;

const LOGO_AND_TEXT = `
  <rect width="720" height="320" fill="#E5243B"/>
  <g transform="translate(48 58) scale(3.4)" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">
    <path d="M11 6.5 6.5 1.5M11 6.5 15.5 1.5" stroke-width="1.5"/>
    <rect x="1" y="7" width="20" height="14" rx="2.75" stroke-width="2"/>
    <path d="M6 10.6v6.8l5-3.4z" fill="#fff" stroke-width="1"/>
    <circle cx="18.5" cy="18.5" r="7" fill="#E5243B" stroke="none"/>
    <circle cx="18.5" cy="18.5" r="5.9" fill="#fff" stroke="none"/>
    <path d="M18.5 15.6v2.9h2.4" stroke="#E5243B" stroke-width="1.3"/>
  </g>
  <g fill="#fff" font-family="Noto Sans, DejaVu Sans, sans-serif">
    <text x="48" y="208" font-size="44" font-weight="700">Simkl Timeline</text>
    <text x="48" y="246" font-size="21">Your shows, anime and movies</text>
    <text x="48" y="274" font-size="21">on the Pebble timeline</text>
  </g>`;

function watch(png) {
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const href = `data:image/png;base64,${png.toString('base64')}`;
  if (width === height) {
    const r = ROUND_DIAMETER / 2;
    return `
  <circle cx="${CX}" cy="${CY}" r="${r + 14}" fill="#1d1d1f"/>
  <clipPath id="screen"><circle cx="${CX}" cy="${CY}" r="${r}"/></clipPath>
  <image x="${CX - r}" y="${CY - r}" width="${ROUND_DIAMETER}" height="${ROUND_DIAMETER}" clip-path="url(#screen)" xlink:href="${href}"/>`;
  }
  const w = (width * RECT_HEIGHT) / height;
  const h = RECT_HEIGHT;
  return `
  <rect x="${CX - w / 2 - 12}" y="${CY - h / 2 - 14}" width="${w + 24}" height="${h + 28}" rx="18" fill="#1d1d1f"/>
  <image x="${CX - w / 2}" y="${CY - h / 2}" width="${w}" height="${h}" xlink:href="${href}"/>`;
}

fs.mkdirSync(OUT, { recursive: true });
for (const platform of process.argv.length > 2 ? process.argv.slice(2) : PLATFORMS) {
  const png = fs.readFileSync(path.join(SHOTS, `${platform}_3-list.png`));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 720 320" width="720" height="320">${LOGO_AND_TEXT}${watch(png)}
</svg>
`;
  const out = path.join(OUT, `${platform}.png`);
  const run = spawnSync('rsvg-convert', ['-o', out], { input: svg, stdio: ['pipe', 'inherit', 'inherit'] });
  if (run.status !== 0) throw new Error(`rsvg-convert failed for ${platform}`);
  console.log(out);
}
