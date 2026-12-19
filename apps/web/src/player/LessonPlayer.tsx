import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AttentionTracker, sentences, splitMixed, type LessonScript, type LessonStep } from '@merkwort/core';
import { Cancelled, Runner } from './runner';
import { audioUrl, speech } from '../adapters/speech';
import { lessonLog } from '../services';
import { isAudioUnlocked, justUnlocked, onAudioUnlock, sfx, unlockAudio } from '../adapters/audio';
import './player.css';

interface Props { script: LessonScript; userId: string | null; onExit: (finished: boolean) => void; onMore: () => void }
type Score = { recall: Record<string, boolean>; quiz: Record<string, boolean> };

export function LessonPlayer({ script, userId, onExit, onMore }: Props) {
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(isAudioUnlocked());
  useEffect(() => onAudioUnlock(setSound), []);
  const [score, setScore] = useState<Score>({ recall: {}, quiz: {} });
  const log = useMemo(() => lessonLog(script, userId), [script, userId]);
  const runner = useRef<Runner | null>(null);
  const step = script.steps[idx]!;

  useEffect(() => {
    const items: { text: string; lang: string }[] = [];
    for (const st of script.steps) {
      if (st.kind === 'word') items.push({ text: st.say, lang: 'de-DE' }, { text: st.ru, lang: 'ru-RU' }, ...(st.plural ? [{ text: st.plural, lang: 'de-DE' }] : []));
      if (st.kind === 'example') items.push({ text: st.say, lang: 'de-DE' }, ...(st.ru ? [{ text: st.ru, lang: 'ru-RU' }] : []));
      if (st.kind === 'story') for (const t of sentences(st.text)) items.push({ text: t, lang: 'ru-RU' });
    }
    speech.prefetch(items);
  }, [script]);
  useEffect(() => { log.session('start'); return () => { log.session('end', { reached: idxRef.current, total: script.steps.length }); }; }, [log, script.steps.length]);
  const idxRef = useRef(0); idxRef.current = idx;

  const next = useCallback(() => setIdx(i => Math.min(i + 1, script.steps.length - 1)), [script.steps.length]);

  // Пауза, когда приложение уходит в фон; продолжение, когда возвращается.
  useEffect(() => {
    const onVis = () => {
      log.attention(document.hidden ? 'hidden' : 'visible', step);
      if (document.hidden) { runner.current?.pause(); setPaused(true); }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [log, step]);

  const togglePause = () => {
    const r = runner.current; if (!r) return;
    if (!sound || justUnlocked()) { unlockAudio(); return; } // первое касание включает звук, а не паузу
    if (r.isPaused) { unlockAudio(); r.resume(); setPaused(false); log.interaction('resume', step); }
    else { r.pause(); setPaused(true); log.interaction('pause', step); }
  };

  return (
    <div className="player" onClick={e => { if (e.target === e.currentTarget) togglePause(); }}>
      <div className="bars">
        {script.steps.map((s, i) => <div key={s.id} className={`bar ${i < idx ? 'done' : i === idx ? 'now' : ''}`} />)}
      </div>
      <button className="x" aria-label="Schließen" onClick={() => { log.interaction('exit', step); onExit(false); }}>✕</button>
      {step.kind !== 'summary' && step.kind !== 'quiz' && step.kind !== 'recall' && (
        <button className="skip" aria-label="Weiter" onClick={() => { log.interaction('skip', step); next(); }}>›</button>
      )}
      <Scene key={step.id} step={step} runnerRef={runner} log={log} onDone={next} setScore={setScore} score={score} script={script}
        onFinish={() => onExit(true)} onMore={onMore} paused={paused} onTogglePause={togglePause} />
      {!sound && <button className="unmute" onClick={() => unlockAudio()}>🔇 Tippen für Ton</button>}
      {paused && <div className="pause" onClick={togglePause}><span>▶</span><small>Pausiert · tippen zum Fortsetzen</small></div>}
    </div>
  );
}

type Log = ReturnType<typeof lessonLog>;
interface SceneProps {
  step: LessonStep; runnerRef: React.MutableRefObject<Runner | null>; log: Log; onDone: () => void;
  score: Score; setScore: React.Dispatch<React.SetStateAction<Score>>; script: LessonScript;
  onFinish: () => void; onMore: () => void; paused: boolean; onTogglePause: () => void;
}

function Scene(p: SceneProps) {
  const { step, runnerRef, log, onDone } = p;
  const [phase, setPhase] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [timer, setTimer] = useState(false);
  const att = useRef(new AttentionTracker());

  useEffect(() => {
    const r = new Runner(); runnerRef.current = r;
    att.current.begin(Date.now());
    log.step(step);
    const run = async () => {
      switch (step.kind) {
        case 'intro':
          sfx('whoosh'); await r.wait(600); await r.say(`${step.title}. Los geht's!`); await r.wait(500); return onDone();
        case 'word':
          sfx('pop'); await r.wait(450); await r.say(step.say); await r.wait(500);
          setPhase(1); await r.say(step.ru, 'ru-RU'); await r.wait(600);
          if (step.plural) { await r.say(step.plural); await r.wait(300); }
          await r.say(step.say); await r.wait(800); return onDone();
        case 'example':
          await r.wait(400); await r.say(step.say); await r.wait(300);
          setPhase(1); if (step.ru) await r.say(step.ru, 'ru-RU'); await r.wait(900); return onDone();
        case 'story': {
          sfx('whoosh'); await r.wait(500);
          const parts = sentences(step.text);
          for (let k = 0; k < parts.length; k++) { setPhase(k + 1); await sayMixed(r, parts[k]!); await r.wait(250); }
          await r.wait(900); return onDone();
        }
        case 'recall':
          sfx('whoosh'); await r.wait(300); await r.say(step.prompt_ru, 'ru-RU');
          setTimer(true);
          for (let left = step.think_ms; left > 0; left -= 1000) { sfx('tick'); await r.wait(Math.min(1000, left)); }
          reveal(); return;
        case 'quiz':
          sfx('whoosh'); await r.wait(300);
          await r.say(step.prompt, step.prompt_lang === 'ru' ? 'ru-RU' : 'de-DE');
          return;
        case 'summary': sfx('done'); await r.wait(500); await r.say('Super gemacht!'); return;
      }
    };
    run().catch(e => { if (!(e instanceof Cancelled)) console.error(e); });
    const act = () => att.current.activity(Date.now());
    const vis = () => (document.hidden ? att.current.hidden(Date.now()) : att.current.visible(Date.now()));
    addEventListener('pointerdown', act, true); document.addEventListener('visibilitychange', vis);
    return () => { r.cancel(); removeEventListener('pointerdown', act, true); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.id]);

  const revealedAt = useRef<number | null>(null);
  function reveal() {
    if (step.kind !== 'recall' || revealedAt.current) return;
    revealedAt.current = Date.now();
    log.reveal(step, att.current.finish(revealedAt.current));
    setPhase(1); sfx('pop');
    runnerRef.current?.say(step.say).catch(() => {});
  }

  switch (step.kind) {
    case 'intro':
      return <div className="scene center"><div className="kicker fade">Merkwort · Lektion</div><h1 className="big rise">{step.title}</h1><p className="sub fade d2">{step.subtitle}</p><p className="hint fade d3">Tippe auf den Hintergrund zum Pausieren</p></div>;

    case 'word':
      return (
        <div className="scene center">
          {step.article && <div className={`article rise art-${step.article}`}>{step.article}</div>}
          <h1 className="word pop">{step.lemma}</h1>
          {step.plural && <div className="plural fade d2">{step.plural}</div>}
          {step.grammar && <div className="grammar fade d3">{step.grammar}</div>}
          <div className={`ru ${phase ? 'show' : ''}`}>{step.ru}</div>
          <button className="replay" onClick={() => { log.interaction('replay', step); runnerRef.current?.say(step.say).catch(() => {}); }} aria-label="Nochmal hören">🔊</button>
        </div>
      );

    case 'example': {
      const words = step.de.split(/\s+/);
      return (
        <div className="scene center">
          <div className="kicker fade">Im Kontext</div>
          <p className="sentence">
            {words.map((w, i) => (
              <span key={i} className={`w ${step.highlight && w.includes(step.highlight) ? 'hl' : ''}`} style={{ animationDelay: `${0.15 + i * 0.12}s` }}>{w}</span>
            ))}
          </p>
          {step.ru && <p className={`ru small ${phase ? 'show' : ''}`}>{step.ru}</p>}
        </div>
      );
    }

    case 'story': {
      const parts = sentences(step.text);
      return (
        <div className="scene center">
          <div className="kicker fade">💡 Wusstest du?</div>
          <h2 className="storyhead rise">{step.headline}</h2>
          <div className="story">
            {parts.map((t, k) => <p key={k} className={`line ${k < phase ? 'show' : ''} ${k === phase - 1 ? 'now' : ''}`}>{t}</p>)}
          </div>
        </div>
      );
    }

    case 'recall':
      return (
        <div className="scene center">
          <div className="kicker fade">Erinnerst du dich?</div>
          <h2 className="prompt rise">{step.prompt_ru}</h2>
          {phase === 0 ? (
            <>
              {timer ? <Ring ms={step.think_ms} paused={p.paused} /> : <div className="ring-ph" />}
              <button className="ghostbtn fade d2" onClick={() => { log.interaction('reveal_early', step); reveal(); }}>Zeigen</button>
            </>
          ) : (
            <>
              <h1 className="word pop">{step.article && <span className={`art-${step.article}`}>{step.article} </span>}{step.answer}</h1>
              <div className="choices two rise">
                <button className="choice bad" onClick={() => answerRecall(false)}>Nicht gewusst</button>
                <button className="choice good" onClick={() => answerRecall(true)}>Gewusst ✓</button>
              </div>
            </>
          )}
        </div>
      );

    case 'quiz':
      return (
        <div className="scene center">
          <div className="kicker fade">Test · {step.prompt_lang === 'ru' ? 'Wie heißt das auf Deutsch?' : 'Was bedeutet das?'}</div>
          <h2 className="prompt rise">{step.prompt}</h2>
          <div className="choices four">
            {step.options.map((o, i) => (
              <button key={i} disabled={picked !== null}
                className={`choice rise ${picked !== null && i === step.correct ? 'good' : ''} ${picked === i && i !== step.correct ? 'bad' : ''}`}
                style={{ animationDelay: `${0.1 + i * 0.07}s` }} onClick={() => answerQuiz(i)}>
                <b>{'ABCD'[i]}</b> {o}
              </button>
            ))}
          </div>
        </div>
      );

    case 'summary': {
      const r = Object.values(p.score.recall), q = Object.values(p.score.quiz);
      const ok = [...r, ...q].filter(Boolean).length, all = r.length + q.length;
      return (
        <div className="scene center">
          <div className="kicker fade">Geschafft</div>
          <h1 className="big pop">{ok} / {all}</h1>
          <p className="sub fade d2">Erinnert: {r.filter(Boolean).length} von {r.length} · Test: {q.filter(Boolean).length} von {q.length}</p>
          <div className="choices two rise d3">
            <button className="choice" onClick={p.onFinish}>Fertig</button>
            <button className="choice good" onClick={() => { unlockAudio(); p.onMore(); }}>Noch 5 Wörter</button>
          </div>
        </div>
      );
    }
  }

  function answerRecall(knew: boolean) {
    if (step.kind !== 'recall') return;
    sfx(knew ? 'good' : 'bad');
    log.recall(step, knew);
    p.setScore(s => ({ ...s, recall: { ...s.recall, [step.sense_id]: knew } }));
    onDone();
  }

  function answerQuiz(i: number) {
    if (step.kind !== 'quiz' || picked !== null) return;
    setPicked(i);
    const ok = i === step.correct;
    sfx(ok ? 'good' : 'bad');
    log.quiz(step, i, ok, att.current.finish(Date.now()));
    p.setScore(s => ({ ...s, quiz: { ...s.quiz, [step.sense_id]: ok } }));
    const r = runnerRef.current!;
    (async () => {
      const answerDe = step.prompt_lang === 'ru' ? step.options[step.correct]! : step.prompt;
      await r.wait(500); await r.say(answerDe); await r.wait(ok ? 400 : 1200); onDone();
    })().catch(e => { if (!(e instanceof Cancelled)) console.error(e); });
  }
}

function Ring({ ms, paused }: { ms: number; paused: boolean }) {
  return (
    <svg className="ring" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="44" className="track" />
      <circle cx="50" cy="50" r="44" className="prog" style={{ animationDuration: `${ms}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
    </svg>
  );
}

/** Есть mp3 всей фразы (один многоязычный голос) — играем целиком, иначе кусками разными голосами. */
async function sayMixed(r: Runner, text: string) {
  if (await audioUrl(text, 'ru-RU')) return r.say(text, 'ru-RU');
  for (const u of splitMixed(text)) await r.say(u.text, u.lang);
}
