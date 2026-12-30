import sharp from 'sharp';
import katex from 'katex';
import { createHash } from 'node:crypto';
import { settings } from './config.js';
import { check } from '../validation/fields.js';

export function text(value, max = 120, required = true) {
  check(
    typeof value === 'string' &&
      !value.includes('\0') &&
      value.trim().length <= max &&
      (!required || value.trim()),
    'Check required text and length.',
  );
  return value.trim();
}
function content(value, max, required) {
  const src = text(value, max, required);
  const parts = src.split('$');
  check(parts.length % 2 === 1 && parts.length <= 101, 'Use matching $ signs around each formula.');
  for (let i = 1; i < parts.length; i += 2) {
    try {
      katex.renderToString(parts[i], { output: 'mathml', trust: false, maxExpand: 200, maxSize: 10 });
    } catch {
      check(false, 'Check the LaTeX formula in your question, options or solution.');
    }
  }
  return src;
}
export async function diagram(encoded) {
  check(typeof encoded === 'string' && encoded.length <= 800000, 'Image too large.');
  const bytes = Buffer.from(encoded, 'base64');
  check(bytes.length <= settings.maxImageBytes, 'Choose an image under 500 KB.');
  try {
    const image = sharp(bytes, { limitInputPixels: 12000000 });
    const info = await image.metadata();
    if (!['png', 'jpeg', 'webp'].includes(info.format) || (info.pages || 1) > 1) throw Error();
    return await image
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
  } catch {
    check(false, 'Choose a valid PNG, JPG or WebP up to 12 megapixels.');
  }
}

export async function questionContent(body, prior, images) {
  const { type, difficulty, answer, options, marks, penalty, seconds } = body;
  check(
    settings.types.includes(type) && settings.difficulties.includes(difficulty),
    'Invalid question type or difficulty.',
  );
  check(
    [marks, penalty, seconds].every(Number.isSafeInteger) &&
      marks > 0 &&
      marks <= 100 &&
      penalty >= 0 &&
      penalty <= 100 &&
      seconds >= 1 &&
      seconds <= 10800,
    'Check marks, penalty and time.',
  );
  const mcq = type === 'MCQ';
  check(
    typeof answer === 'string' && (mcq ? /^[0-3]$/.test(answer) : /^-?\d{1,12}$/.test(answer)),
    'Enter the correct answer.',
  );
  check(Array.isArray(options) && options.length === (mcq ? 4 : 0), 'Provide four options for an MCQ.');
  const draft = {
    type,
    difficulty,
    marks,
    penalty,
    seconds,
    answer: mcq ? answer : String(Number(answer)),
    prompt: content(body.prompt, 6000, true),
    options: options.map((v) => content(v, 1500, false)),
    solution: content(body.solution, 8000, false),
    tags: text(body.tags, 200, false),
    source: text(body.source, 150, false),
    topic: text(body.topic, 100, false),
    images: {},
  };
  const uploads = [];
  let uploadBytes = 0;
  for (const slot of ['prompt', 'solution', ...options.map((_, i) => String(i))]) {
    const input = body.images?.[slot];
    if (!input) continue;
    if (input === 'keep') {
      check(prior?.images[slot], 'Original diagram unavailable.');
      draft.images[slot] = prior.images[slot];
      continue;
    }
    check(typeof input === 'string', 'Invalid diagram.');
    uploadBytes += Buffer.byteLength(input, 'base64');
    check(uploadBytes <= 2 * 1024 * 1024, 'Reduce the combined diagram size to 2 MB.');
    const bytes = await diagram(input);
    const hash = createHash('sha256').update(bytes).digest('hex');
    draft.images[slot] = hash;
    uploads.push({ _id: hash, bytes });
  }
  const seen = new Set();
  draft.options.forEach((v, i) => {
    const key = JSON.stringify([v, draft.images[i]]);
    check((v || draft.images[i]) && !seen.has(key), 'Enter four distinct options.');
    seen.add(key);
  });
  for (const image of uploads)
    await images.updateOne({ _id: image._id }, { $setOnInsert: image }, { upsert: true });
  return draft;
}
