// Regenerate the checked-in web and iOS sizes from the two transparent masters.
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const source = (name) => fileURLToPath(new URL("packages/design/brand/" + name, root));
const mark = source("scholarium-mark.png");
const wordmark = source("scholarium-wordmark.png");
const native = "apps/ios/Scholarium/Assets.xcassets/";
const apps = ["apps/research", "apps/web"];

async function save(path, bytes) {
  const url = new URL(path, root);
  await mkdir(new URL(".", url), { recursive: true });
  await writeFile(url, bytes);
}

async function tile(size, scale) {
  const glyph = await sharp(mark).resize({ height: Math.round(size * scale) }).png().toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 3, background: "#edf1fc" },
  }).composite([{ input: glyph, gravity: "centre" }]).removeAlpha().png().toBuffer();
}

// A multi-resolution ICO contains a directory and one PNG payload per size.
async function favicon() {
  const sizes = [16, 32, 48];
  const frames = await Promise.all(sizes.map((size) => tile(size, 0.84)));
  const directory = Buffer.alloc(6 + 16 * frames.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length;
  for (const [index, frame] of frames.entries()) {
    const entry = 6 + 16 * index;
    directory[entry] = directory[entry + 1] = sizes[index];
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(frame.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += frame.length;
  }
  return Buffer.concat([directory, ...frames]);
}

const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
const logo = await sharp(wordmark).resize({ width: 700 }).webp({ lossless: true }).toBuffer();
const glyph = await sharp(mark).resize(128, 128, { fit: "contain", background: transparent }).webp({ lossless: true }).toBuffer();
const browser = await favicon();
const home = await tile(192, 0.74);
const apple = await tile(180, 0.74);
const social = await sharp({
  create: { width: 1200, height: 630, channels: 3, background: "#edf1fc" },
}).composite([{ input: await sharp(wordmark).resize({ width: 850 }).png().toBuffer(), gravity: "centre" }]).removeAlpha().png().toBuffer();
for (const app of apps) {
  await save(app + "/public/brand/scholarium.webp", logo);
  await save(app + "/public/brand/scholarium-social.png", social);
  await save(app + "/app/favicon.ico", browser);
  await save(app + "/app/icon.png", home);
  await save(app + "/app/apple-icon.png", apple);
}
await save("apps/research/public/brand/scholarium-mark.webp", glyph);
await save("apps/research/public/brand/scholarium-192.png", home);
await save("apps/research/public/brand/scholarium-512.png", await tile(512, 0.74));
await save(native + "AppIcon.appiconset/Scholarium.png", await tile(1024, 0.74));
const nativeWordmark = native + "ScholariumWordmark.imageset/";
await save(nativeWordmark + "Scholarium.png", await sharp(wordmark).resize({ width: 700 }).png().toBuffer());
await save(nativeWordmark + "Scholarium-dark.png", await sharp(wordmark).resize({ width: 700 }).negate({ alpha: false }).modulate({ hue: 180 }).png().toBuffer());
