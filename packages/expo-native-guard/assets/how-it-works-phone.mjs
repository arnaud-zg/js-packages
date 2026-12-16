// Builds assets/how-it-works-phone.svg, the diagram the README and docs show. Its text stays
// readable at 360px wide, the width of a phone.
//
//   node assets/how-it-works-phone.mjs
//
// The viewer's system draws the emoji in the SVG, so the README and docs show the PNG. To refresh
// it, screenshot the SVG with headless Chrome at twice its 1080x1536 size, then shrink the file:
//
//   chrome --headless=new --hide-scrollbars --window-size=1080,1536 --force-device-scale-factor=2 \
//     --screenshot=assets/how-it-works-phone.png file://$PWD/assets/how-it-works-phone.svg
//   pngquant --quality=85-98 --ext=.png --force assets/how-it-works-phone.png

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = import.meta.dirname;
const font = (file) => readFileSync(join(dir, "fonts", file)).toString("base64");

const INK = "#16181d";
const MUTED = "#5b616e";
const LINE = "#6f7684";
const GREEN = "#1a7f37";
const BLUE = "#0b5cd5";
const AMBER = "#8a5a00";
const RED = "#c4232d";
// The border and badge colour of src/ExpoGoIndicator.styles.ts.
const BADGE = "#FF3B30";

const box = (x, y, w, h) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="#fff" stroke="#e3dfd6" stroke-width="2.5" filter="url(#shadow)"/>`;

const icon = (x, y, char, tint) =>
  `<rect x="${x}" y="${y}" width="84" height="84" rx="24" fill="${tint}"/>
  <text x="${x + 42}" y="${y + 61}" text-anchor="middle" class="emoji">${char}</text>`;

const step = (y, { char, tint, name, color, caption, body }) => `<g>
  ${box(90, y, 900, 220)}
  ${icon(116, y + 36, char, tint)}
  <text x="224" y="${y + 98}" class="name" style="fill:${color}">${name}</text>
  ${caption}
  ${body}
</g>`;

const outcome = (x, { char, tint, where, color, frame, result, loader }) => `<g>
  ${box(x, 886, 435, 530)}
  ${icon(x + 26, 918, char, tint)}
  ${where.map((line, i) => `<text x="${x + 130}" y="${977 - (where.length - 1) * 24 + i * 48}" class="where" style="fill:${color}">${line}</text>`).join("\n  ")}
  ${frame}
  <text x="${x + 217.5}" y="1330" text-anchor="middle" class="result">${result}</text>
  <text x="${x + 217.5}" y="1382" text-anchor="middle" class="mono small" style="fill:${MUTED}">${loader}</text>
</g>`;

const fallback = `<rect x="110" y="1036" width="395" height="230" fill="#f2f2f7" stroke="${BADGE}" stroke-width="7" stroke-linecap="round" stroke-dasharray="0.1 13.34"/>
  <rect x="122" y="1048" width="371" height="54" rx="10" fill="${BADGE}"/>
  <text x="307.5" y="1087" text-anchor="middle" class="badge">CameraView · Expo Go</text>
  <rect x="172" y="1148" width="271" height="76" rx="18" fill="#007aff"/>
  <text x="307.5" y="1198" text-anchor="middle" class="button">Pick a photo</text>`;

const camera = `<rect x="575" y="1036" width="395" height="230" rx="18" fill="${INK}"/>
  <path d="M621,1104 V1086 Q621,1072 635,1072 H653 M892,1072 H910 Q924,1072 924,1086 V1104 M924,1198 V1216 Q924,1230 910,1230 H892 M653,1230 H635 Q621,1230 621,1216 V1198" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
  <circle cx="772.5" cy="1151" r="46" fill="none" stroke="#fff" stroke-width="7"/>
  <circle cx="772.5" cy="1151" r="31" fill="#fff"/>`;

// GitHub's logo, 16x16.
const GITHUB =
  "M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z";

const credit = (right, cy, size) => {
  const name = size * 4.52;
  return `<g fill="#5c606b">
    <path transform="translate(${right - size * 1.3 - name},${cy - size / 2}) scale(${size / 16})" d="${GITHUB}"/>
    <text x="${right - name}" y="${cy + size * 0.33}" textLength="${name}" style="font-size:${size}px;font-weight:600;fill:#5c606b">arnaud-zg</text>
  </g>`;
};

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1536" viewBox="0 0 1080 1536" role="img" aria-label="Will your screen crash Expo Go? Your screen uses a native component, CameraView. The guard, createExpoGoAwareComponent, checks where the app runs. In Expo Go, the expoGo loader shows the fallback in a dotted red border with a CameraView · Expo Go badge. In a dev build or the store app, the native loader shows the real component.">
  <style>
    @font-face { font-family: "Bricolage Grotesque"; font-weight: 200 800; src: url(data:font/woff2;base64,${font("bricolage-grotesque-latin.woff2")}) format("woff2"); }
    @font-face { font-family: "JetBrains Mono"; font-weight: 100 800; src: url(data:font/woff2;base64,${font("jetbrains-mono-latin.woff2")}) format("woff2"); }
    text { font-family: "Bricolage Grotesque", sans-serif; fill: ${INK}; }
    .mono { font-family: "JetBrains Mono", monospace; font-weight: 500; }
    .emoji { font-family: "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif; font-size: 54px; }
    .h1 { font-size: 102px; font-weight: 800; letter-spacing: -4px; }
    .name { font-size: 58px; font-weight: 800; letter-spacing: -1.2px; }
    .cap { font-size: 42px; font-weight: 600; }
    .where { font-size: 46px; font-weight: 800; letter-spacing: -0.8px; }
    .result { font-size: 44px; font-weight: 700; }
    .small { font-size: 34px; }
    .badge { font-size: 33px; font-weight: 700; letter-spacing: -0.8px; fill: #fff; }
    .button { font-size: 36px; font-weight: 700; fill: #fff; }
    .line { fill: none; stroke: ${LINE}; stroke-width: 7; stroke-linejoin: round; }
  </style>
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${LINE}"/></marker>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#2b2a24" flood-opacity="0.08"/></filter>
  </defs>
  <rect width="1080" height="1536" fill="#f7f5f0"/>

  <text x="540" y="122" text-anchor="middle" class="h1">Will your screen</text>
  <text x="540" y="224" text-anchor="middle" class="h1">crash Expo Go?</text>

  ${step(276, {
    char: "📱",
    tint: "#e7f0fd",
    name: "Your screen",
    color: BLUE,
    caption: '<text x="120" y="456" class="cap">Needs native code</text>',
    body: `<rect x="610" y="336" width="340" height="100" rx="20" fill="#fff" stroke="${BLUE}" stroke-width="5"/>
  <text x="780" y="398" text-anchor="middle" class="mono small">&lt;CameraView /&gt;</text>`,
  })}
  <path d="M540,496 V532" class="line" marker-end="url(#arrow)"/>
  ${step(546, {
    char: "🛡️",
    tint: "#faf0d9",
    name: "The guard",
    color: AMBER,
    caption: '<text x="120" y="726" class="mono small">createExpoGoAwareComponent</text>',
    body: `<rect x="690" y="606" width="260" height="100" rx="20" fill="#fff" stroke="${AMBER}" stroke-width="5" stroke-dasharray="14 10"/>
  <text x="820" y="671" text-anchor="middle" class="where" style="fill:${AMBER}">Expo Go?</text>`,
  })}
  <path d="M540,766 V819 M307.5,872 V841 Q307.5,819 329.5,819 H750.5 Q772.5,819 772.5,841 V872" class="line"/>
  <path d="M307.5,850 V872" class="line" marker-end="url(#arrow)"/>
  <path d="M772.5,850 V872" class="line" marker-end="url(#arrow)"/>

  ${outcome(90, { char: "🩹", tint: "#fdecec", where: ["Expo Go"], color: RED, frame: fallback, result: "Fallback + badge", loader: "expoGo loader" })}
  ${outcome(555, { char: "🚀", tint: "#e3f3e7", where: ["Dev build or", "store app"], color: GREEN, frame: camera, result: "Real component", loader: "native loader" })}

  ${credit(990, 1497, 28)}
</svg>
`;

writeFileSync(join(dir, "how-it-works-phone.svg"), svg);
