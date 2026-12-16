const generated = new Map();
const themes = new Map();

export function coverURL(spec) {
  if (spec.src) return spec.src;
  const key = JSON.stringify(spec.type);
  if (!generated.has(key)) generated.set(key, drawTypeCover(spec.type));
  return generated.get(key);
}

function drawTypeCover({ hue, text, latin }) {
  const size = 640;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const ground = ctx.createLinearGradient(0, 0, size, size);
  ground.addColorStop(0, `hsl(${hue} 46% 36%)`);
  ground.addColorStop(1, `hsl(${(hue + 24) % 360} 52% 20%)`);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = `hsl(${hue} 40% 88%)`;
  ctx.font = 'italic 400 36px Didot, "Bodoni 72", Georgia, serif';
  ctx.fillText(latin, 44, 84);
  ctx.fillRect(44, 104, 64, 2);

  ctx.font = '500 15px "SF Mono", Menlo, monospace';
  ctx.letterSpacing = "4px";
  ctx.textAlign = "right";
  ctx.fillText("PLANET", size - 44, 80);
  ctx.textAlign = "left";
  ctx.letterSpacing = "0px";

  const glyphSize = text.length === 1 ? 380 : text.length === 2 ? 236 : 178;
  ctx.fillStyle = `hsl(${hue} 30% 94%)`;
  ctx.font = `900 ${glyphSize}px "Songti SC", "STSong", "Noto Serif SC", serif`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, 34, size - 46);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function toLinear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbToOklch(r, g, b) {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const H = (Math.atan2(B, A) * 180) / Math.PI;
  return { L, C: Math.hypot(A, B), H: H < 0 ? H + 360 : H };
}

export function oklchToRgb(L, C, H) {
  const hr = (H * Math.PI) / 180;
  const A = C * Math.cos(hr);
  const B = C * Math.sin(hr);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.max(c, 0) ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

function dominantColor(img) {
  const n = 48;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
  const { data } = ctx.getImageData(0, 0, n, n);

  const bins = new Float64Array(36);
  const samples = [];
  for (let i = 0; i < data.length; i += 4) {
    const px = rgbToOklch(data[i], data[i + 1], data[i + 2]);
    const lightWeight = px.L > 0.18 && px.L < 0.92 ? 1 : 0.25;
    const weight = px.C * lightWeight;
    bins[Math.floor(px.H / 10) % 36] += weight;
    samples.push({ ...px, weight });
  }

  let peak = 0;
  let best = -1;
  for (let i = 0; i < 36; i++) {
    const score = bins[(i + 35) % 36] + bins[i] * 2 + bins[(i + 1) % 36];
    if (score > best) {
      best = score;
      peak = i;
    }
  }

  let sx = 0;
  let sy = 0;
  let sc = 0;
  let sw = 0;
  for (const px of samples) {
    const bin = Math.floor(px.H / 10) % 36;
    const distance = Math.min((bin - peak + 36) % 36, (peak - bin + 36) % 36);
    if (distance > 1 || px.weight === 0) continue;
    const rad = (px.H * Math.PI) / 180;
    sx += Math.cos(rad) * px.weight;
    sy += Math.sin(rad) * px.weight;
    sc += px.C * px.weight;
    sw += px.weight;
  }
  if (sw < 0.5) return { hue: 260, chroma: 0.02 };
  const hue = ((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360;
  return { hue, chroma: sc / sw };
}

function oklch(L, C, H) {
  return `oklch(${L.toFixed(3)} ${C.toFixed(3)} ${H.toFixed(1)})`;
}

function buildTheme(hue, chroma) {
  const c = Math.min(0.16, Math.max(0.025, chroma));
  return {
    hue,
    vars: {
      "--bg": oklch(0.19, Math.min(0.055, c * 0.45), hue),
      "--bg2": oklch(0.245, Math.min(0.06, c * 0.5), hue),
      "--ink": oklch(0.965, Math.min(0.02, c * 0.12), hue),
      "--ink2": oklch(0.8, Math.min(0.045, c * 0.3), hue),
      "--ink3": oklch(0.62, Math.min(0.05, c * 0.32), hue),
      "--accent": oklch(0.8, Math.min(0.17, Math.max(0.07, c * 1.1)), hue),
      "--accent-ink": oklch(0.24, Math.min(0.06, c * 0.4), hue),
    },
    accentRgb: oklchToRgb(0.8, Math.min(0.17, Math.max(0.07, c * 1.1)), hue),
  };
}

export const fixedTheme = {
  hue: 150,
  vars: {
    "--bg": "oklch(0.17 0.006 270)",
    "--bg2": "oklch(0.22 0.008 270)",
    "--ink": "oklch(0.97 0 0)",
    "--ink2": "oklch(0.78 0.004 270)",
    "--ink3": "oklch(0.58 0.006 270)",
    "--accent": "#0fff83",
    "--accent-ink": "#032312",
  },
  accentRgb: [15, 255, 131],
};

export async function themeFor(spec) {
  const url = coverURL(spec);
  if (!themes.has(url)) {
    themes.set(
      url,
      loadImage(url).then((img) => {
        const { hue, chroma } = dominantColor(img);
        return buildTheme(hue, chroma);
      }),
    );
  }
  return themes.get(url);
}

export function applyTheme(el, theme) {
  for (const [name, value] of Object.entries(theme.vars)) el.style.setProperty(name, value);
}
