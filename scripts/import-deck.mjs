#!/usr/bin/env node
// Переносит колоду Merkwort v1 (deck.js) в модель v2: lexemes + senses + examples.
// Выход: apps/web/src/content/deck.json (офлайн-контент в PWA) и supabase/seed.sql.
// UUIDv5 от ключа одинаковый везде, поэтому повторный импорт ничего не дублирует.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const NS = '6f0d5a8e-2b1c-4e7a-9a43-6d6572776f72'; // пространство имён Merkwort, не менять

function uuidv5(name, ns = NS) {
  const nsBytes = Buffer.from(ns.replace(/-/g, ''), 'hex');
  const h = crypto.createHash('sha1').update(nsBytes).update(name, 'utf8').digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'deck.js'), 'utf8'), ctx);
const rows = ctx.window.DECK;
const POS = { n: 'noun', v: 'verb', a: 'adj', p: 'expr' };

const lexemes = [], senses = [], examples = [], stories = [];
const storyFile = path.join(root, 'content/stories.ru.json');
const storyByLemma = fs.existsSync(storyFile) ? JSON.parse(fs.readFileSync(storyFile, 'utf8')) : {};
const seen = new Map();
for (const [topic, typ, art, word, plural, ru, ex, exRu, grammar] of rows) {
  const lemma = art ? `${art} ${word}` : word;
  const lexKey = `de|${lemma}`;
  let lex = seen.get(lexKey);
  if (!lex) {
    lex = { id: uuidv5(lexKey), key: lexKey, lang: 'de', lemma: word, pos: POS[typ], gender: art || null,
      forms: plural ? { plural } : {}, senseCount: 0 };
    seen.set(lexKey, lex);
    lexemes.push(lex);
  }
  const idx = lex.senseCount++;
  const senseKey = `${lexKey}#${idx}`;
  const sense = { id: uuidv5(senseKey), key: senseKey, lexeme_id: lex.id, idx, translation: ru,
    translation_lang: 'ru', topic, grammar: grammar || null, legacy_id: idx === 0 ? `b:${lemma}` : null };
  senses.push(sense);
  if (idx === 0 && storyByLemma[lemma]) stories.push({ sense_id: sense.id, lang: 'ru', text: storyByLemma[lemma] });
  if (ex) examples.push({ id: uuidv5(`${senseKey}|ex|0`), sense_id: sense.id, text: ex, translation: exRu || null, source: 'legacy' });
}
lexemes.forEach(l => delete l.senseCount);

const out = path.join(root, 'apps/web/src/content/deck.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ lexemes, senses, examples, stories }, null, 1) + '\n');

const q = v => v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`;
const j = v => `${q(JSON.stringify(v))}::jsonb`;
const sql = [
  '-- Сгенерировано scripts/import-deck.mjs из deck.js. Не редактировать руками.',
  ...lexemes.map(l => `insert into public.lexemes (id, key, lang, lemma, pos, gender, forms) values (${q(l.id)}, ${q(l.key)}, 'de', ${q(l.lemma)}, ${q(l.pos)}, ${q(l.gender)}, ${j(l.forms)}) on conflict (id) do nothing;`),
  ...senses.map(s => `insert into public.senses (id, key, lexeme_id, idx, translation, translation_lang, topic, grammar, legacy_id) values (${q(s.id)}, ${q(s.key)}, ${q(s.lexeme_id)}, ${s.idx}, ${q(s.translation)}, 'ru', ${q(s.topic)}, ${q(s.grammar)}, ${q(s.legacy_id)}) on conflict (id) do nothing;`),
  ...stories.map(st => `insert into public.mnemonics (id, sense_id, text, kind) values (${q(uuidv5(st.sense_id + '|story|ru'))}, ${q(st.sense_id)}, ${q(st.text)}, 'story') on conflict (id) do nothing;`),
  ...examples.map(e => `insert into public.examples (id, sense_id, text, translation, source) values (${q(e.id)}, ${q(e.sense_id)}, ${q(e.text)}, ${q(e.translation)}, 'legacy') on conflict (id) do nothing;`),
].join('\n') + '\n';
fs.writeFileSync(path.join(root, 'supabase/seed.sql'), sql);

console.log(`lexemes ${lexemes.length}, senses ${senses.length}, examples ${examples.length}, stories ${stories.length}`);
