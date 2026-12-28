"use client";

import { useEffect, useState } from "react";
import workshops from "@/lib/level-workshops.json";
import type { FrenchLevel } from "@/lib/learning-levels";

function Listen({ text, slow }: { text: string; slow: boolean }) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    return () => window.speechSynthesis?.cancel();
  }, []);
  function play() {
    const engine = window.speechSynthesis;
    const voice = engine?.getVoices().find(v => v.localService && /^fr[-_]/i.test(v.lang));
    if (!voice) {
      setNotice("No local French voice available. Try again or open the transcript.");
      return;
    }
    engine.cancel();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = voice.lang;
    line.voice = voice;
    line.rate = slow ? 0.8 : 1;
    line.onerror = () => setNotice("Playback unavailable. Open the transcript below.");
    setNotice("");
    engine.speak(line);
  }
  return <div className="space-y-3">
    <button className="button button-secondary" onClick={play}>Play French audio</button>
    <p role="status">{notice}</p>
    <details><summary className="cursor-pointer">Show transcript</summary><p lang="fr">{text}</p></details>
  </div>;
}

export function LevelWorkshop({ level }: { level: FrenchLevel }) {
  const pack = workshops[level];
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const q = pack.questions[step];
  const answer = answers[step];
  const score = pack.questions.filter((item,i) => item.key === answers[i]).length;
  const labels = ["Language", "Grammar", "Reading", "Listening", "Writing", "Speaking"];
  return <details className="my-6 rounded-2xl border border-violet-200 bg-white p-5 dark:bg-slate-900">
    <summary className="cursor-pointer font-semibold">
      {level[0] === "c" ? "DALF" : "DELF"} practice · {level.toUpperCase()} · {pack.title}
    </summary>
    <p className="mt-4 font-medium">{pack.path}</p>
    <p className="my-3">{pack.tip}</p>
    <p className="text-sm">Original draft practice. Self-check only. Answers and notes clear when you leave or change levels.</p>
    <nav aria-label="Workshop activities" className="my-5 flex flex-wrap gap-2">
      {labels.map((label,i) => <button key={label} aria-pressed={i===step}
        className={i===step ? "button button-primary" : "button button-secondary"}
        onClick={() => setStep(i)}>{label}</button>)}
    </nav>
    <div className="space-y-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
      {(step===2 || step===4) && <p lang="fr" className="whitespace-pre-line">{pack.reading}</p>}
      {(step===3 || step===5) && <Listen text={pack.audio} slow={level.startsWith("a")} />}
      {q ? <>
        <fieldset className="space-y-2">
          <legend className="mb-2 font-semibold">{q.prompt}</legend>
          {!answer && <details key={q.prompt} className="rounded-xl bg-violet-50 p-3 text-violet-950"><summary className="cursor-pointer font-semibold">Hint</summary><p className="mt-2">{q.hint}</p></details>}
          {q.options.map(option => <button key={option} disabled={!!answer}
            className="block w-full rounded-lg border p-3 text-left enabled:hover:border-violet-500 disabled:cursor-default"
            onClick={() => setAnswers(old => {const next = [...old]; next[step]=option; return next;})}>
            {answer===option ? "Your choice · " : ""}{option}
          </button>)}
        </fieldset>
        <p role="status">{answer && <><strong>{answer===q.key ? "Correct. " : "Correct answer: "} {q.key}</strong><span className="mt-2 block">{q.why}</span></>}</p>
        <p>{score} correct · {answers.filter(Boolean).length} of 4 answered</p>
        {answer && <button className="button button-secondary" onClick={() => setAnswers(answers.map((a,i)=>i===step?"":a))}>Try again</button>}
      </> : <>
        <p>{step===4 ? pack.write : pack.speak}</p>
        <details key={step}><summary className="cursor-pointer font-semibold">Hint</summary>{step===4 ? "Plan one main idea, add an example, then check verb endings and accents." : "Say your main point first. Pause, give a reason with parce que, then add an example."}</details>
        {step===4 && <label className="block">French draft
          <textarea lang="fr" className="mt-2 block w-full rounded border bg-transparent p-3" rows={7}
            value={draft} onChange={event => setDraft(event.target.value)} />
          {draft.trim().split(/\s+/).filter(Boolean).length} words
        </label>}
        <p><strong>Self-review · </strong>{pack.check}</p>
      </>}
      <button className="button button-primary" onClick={() => setStep((step+1)%6)}>
        {step===5 ? "Back to language" : "Next · "+labels[step+1]}
      </button>
    </div>
  </details>;
}
