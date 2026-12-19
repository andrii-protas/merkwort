// Заранее озвучивает все фразы уроков нейроголосом Google Chirp 3 HD и кладёт mp3 в apps/web/public/audio.
// Запуск: GOOGLE_TTS_API_KEY=... pnpm tts  (уже озвученное пропускается, платишь только за новое)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { allUtterances, audioKeySource, VOICES, type ContentBundle, type Utterance } from '../packages/core/src/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'apps/web/public/audio');
const key = process.env.GOOGLE_TTS_API_KEY;
const limit = Number(process.argv.find(a => a.startsWith('--limit='))?.split('=')[1] ?? Infinity);
const dry = process.argv.includes('--dry');

const content = JSON.parse(fs.readFileSync(path.join(root, 'apps/web/src/content/deck.json'), 'utf8')) as ContentBundle;
const all = allUtterances(content);
const name = (u: Utterance) => crypto.createHash('sha1').update(audioKeySource(u)).digest('hex').slice(0, 16);
fs.mkdirSync(out, { recursive: true });
const todo = all.filter(u => !fs.existsSync(path.join(out, name(u) + '.mp3'))).slice(0, limit);
const chars = todo.reduce((a, u) => a + u.text.length, 0);
console.log(`фраз всего ${all.length}, новых ${todo.length}, символов ${chars}`);
if (dry) process.exit(0);
if (!key) { console.error('нет GOOGLE_TTS_API_KEY'); process.exit(1); }

async function synth(u: Utterance) {
  const v = VOICES[u.lang];
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key! },
    body: JSON.stringify({ input: { text: audioKeySource(u).split('|').slice(2).join('|') }, voice: { languageCode: u.lang, name: v.name }, audioConfig: { audioEncoding: 'MP3', speakingRate: v.rate } }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const { audioContent } = (await res.json()) as { audioContent: string };
  fs.writeFileSync(path.join(out, name(u) + '.mp3'), Buffer.from(audioContent, 'base64'));
}

let done = 0, failed = 0;
const queue = [...todo];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let u = queue.shift(); u; u = queue.shift()) {
    try { await synth(u); done++; } catch (e) { failed++; console.warn('✗', u.text, (e as Error).message.slice(0, 200)); }
    if ((done + failed) % 50 === 0) console.log(`… ${done + failed}/${todo.length}`);
  }
}));
const have = fs.readdirSync(out).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, 16));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ voices: VOICES, keys: have.sort() }) + '\n');
console.log(`готово: ${done}, ошибок ${failed}, файлов в банке ${have.length}`);
