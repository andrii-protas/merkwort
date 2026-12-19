// Заранее озвучивает все фразы уроков голосом ElevenLabs и кладёт mp3 в apps/web/public/audio.
// Запуск: ELEVENLABS_API_KEY=... pnpm tts   (уже озвученное пропускается, платишь только за новое)
// Голоса: ELEVEN_VOICE_DE, ELEVEN_VOICE_RU (id из библиотеки ElevenLabs), модель ELEVEN_MODEL.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { allUtterances, audioKeySource, speakable, type ContentBundle, type Utterance, type VoiceConfig } from '../packages/core/src/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'apps/web/public/audio');
const key = process.env.ELEVENLABS_API_KEY;
const limit = Number(process.argv.find(a => a.startsWith('--limit='))?.split('=')[1] ?? Infinity);
const dry = process.argv.includes('--dry');
// Бюджет символов на запуск (Free: 10 000 кредитов в месяц): берём фразы по порядку, пока влезают.
const budget = Number(process.argv.find(a => a.startsWith('--chars='))?.split('=')[1] ?? Infinity);

// Sarah: мягкий многоязычный голос из стандартной библиотеки. Заменяется переменными без правки кода.
const DEFAULT_VOICE = 'EXAVITQu4vr4xnSDxMaL';
const cfg: VoiceConfig = {
  provider: 'elevenlabs',
  model: process.env.ELEVEN_MODEL || 'eleven_multilingual_v2',
  voices: { 'de-DE': process.env.ELEVEN_VOICE_DE || DEFAULT_VOICE, 'ru-RU': process.env.ELEVEN_VOICE_RU || process.env.ELEVEN_VOICE_DE || DEFAULT_VOICE },
};

const content = JSON.parse(fs.readFileSync(path.join(root, 'apps/web/src/content/deck.json'), 'utf8')) as ContentBundle;
const all = allUtterances(content);
const name = (u: Utterance) => crypto.createHash('sha1').update(audioKeySource(u, cfg)).digest('hex').slice(0, 16);
fs.mkdirSync(out, { recursive: true });
let spent = 0;
const todo = all.filter(u => !fs.existsSync(path.join(out, name(u) + '.mp3'))).slice(0, limit)
  .filter(u => (spent + u.text.length <= budget ? ((spent += u.text.length), true) : false));
console.log(`фраз всего ${all.length}, новых ${todo.length}, символов ${todo.reduce((a, u) => a + u.text.length, 0)}`);
if (dry) process.exit(0);
if (!key) { console.error('нет ELEVENLABS_API_KEY'); process.exit(1); }

async function synth(u: Utterance) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${cfg.voices[u.lang]}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'xi-api-key': key!, accept: 'audio/mpeg' },
    body: JSON.stringify({ text: speakable(u.text), model_id: cfg.model, voice_settings: { stability: 0.5, similarity_boost: 0.8, speed: u.lang === 'de-DE' ? 0.92 : 1.0 } }),
  });
  if (res.status === 429) { await new Promise(r => setTimeout(r, 3000)); return synth(u); }
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  fs.writeFileSync(path.join(out, name(u) + '.mp3'), Buffer.from(await res.arrayBuffer()));
}

let done = 0, failed = 0;
const queue = [...todo];
await Promise.all(Array.from({ length: 2 }, async () => {
  for (let u = queue.shift(); u; u = queue.shift()) {
    try { await synth(u); done++; } catch (e) { failed++; console.warn('✗', u.text.slice(0, 60), (e as Error).message); if (failed > 5 && done === 0) process.exit(1); }
    if ((done + failed) % 50 === 0) console.log(`… ${done + failed}/${todo.length}`);
  }
}));
const have = fs.readdirSync(out).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, 16));
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ ...cfg, keys: have.sort() }) + '\n');
console.log(`готово: ${done}, ошибок ${failed}, файлов в банке ${have.length}`);
