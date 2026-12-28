"use client";

import { useEffect, useState, useRef } from "react";
import { SearchMic, SpokenReply } from "./search-mic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui";
import { ai, type Scenario, type Conversation } from "@/lib/ai";
import { apiRequest } from "@/lib/api";
import { clockAnswer } from "@/lib/dashboard-clock";
import { LessonLibrary } from "./lesson-library";
import { PracticeOptions } from "./practice-options";
import { useSearchParams } from "next/navigation";
import { FRENCH_LEVELS, isFrenchLevel } from "@/lib/learning-levels";

const tracks = {
  a1: ["First words", "Greetings, numbers and introductions", "Order at a café", "Bonjour ! Je voudrais un café, s’il vous plaît."],
  a2: ["Everyday life", "Travel, shopping and past events", "Change a train ticket", "Bonjour, j’aimerais changer mon billet pour demain."],
  b1: ["Independent French", "Tell stories and explain choices", "Resolve a housing issue", "Je vous appelle parce que le chauffage ne marche plus depuis hier."],
  b2: ["Make your case", "Debate ideas and defend a position", "Discuss remote work", "Je défends le télétravail. Quels arguments pourriez-vous m’opposer ?"],
  c1: ["Precision and style", "Synthesis, register and inference", "Negotiate a reform", "Débattons de la dématérialisation des services publics. Comment préserver l’accès de tous ?"],
  c2: ["Nuance and rhetoric", "Implicit meaning, irony and persuasion", "Challenge a premise", "Vous soutenez que la neutralité du langage est possible. Défendez ce postulat, que je conteste."],
};

type Source = {title:string; url:string; date?:string};
type LiveResult = {text:string; sources:Source[]; checked:string};

function searchKind(q:string, force:boolean) {
  if (!force && /translate|how (do|can) i say|in french|grammar|traduire|comment dit/i.test(q)) return null;
  if (/weather|temperature|forecast|météo|température|quel temps|will it rain/i.test(q)) return "weather";
  if (/\b(news|headlines|nouvelles)\b|actualités/i.test(q)) return "news";
  return force || /\b(latest|current|today|now|live|recent|yesterday|tomorrow|dernières|actuel|actuelle|maintenant|demain)\b|aujourd.hui|who is (the )?(president|prime minister)/i.test(q) ? "web" : null;
}

function Conversations({level, disabled, start}: {
  level: string; disabled: boolean; start: (id?: string) => void;
}) {
  const [items,setItems] = useState<Scenario[]>();
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    ai.scenarios(level).then(data => { if(active) setItems(data); })
      .catch(() => { if(active) setFailed(true); });
    return () => {active=false;};
  },[level]);
  return <div className="mt-5 grid gap-3 sm:grid-cols-2">
    {failed ? <p role="alert">Could not load scenarios. Try reopening Conversations.</p> :
      !items && <p role="status">Loading conversations…</p>}
    {items?.filter(item=>item.cefr_level===level).map(item=>
      <button key={item.id} disabled={disabled} onClick={()=>start(item.id)}
        className="rounded-2xl border border-violet-200 p-5 text-left hover:border-violet-500">
        <strong>{item.title}</strong><span className="mt-2 block text-sm">{item.description}</span>
      </button>)}
  </div>;
}

export function StudyHub() {
  const params = useSearchParams();
  const requested = params.get("level");
  const level = isFrenchLevel(requested) ? requested : null;
  const section = params.get("section") ?? "lessons";
  const [, , scenario, opener] = tracks[level ?? "a1"];
  const [query, setQuery] = useState("");
  const [live, setLive] = useState(false);
  const [reply, setReply] = useState<{text:string; source:string; id?:string; sources?:Source[]}>();
  const [recording,setRecording]=useState(false);
  const [voice,setVoice]=useState(false);
  const [speakReply,setSpeakReply]=useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const router = useRouter();

  async function run(question: string, chat = false, scenarioId?: string) {
    if (recording || lock.current || !question.trim()) return;
    setError("");
    if (!chat) {
      setSpeakReply(voice);
      setQuery(question);
      const text = clockAnswer(question);
      setReply(text ? {text, source:"Device clock"} : undefined);
      if (text) return;
    }
    lock.current = true;
    setBusy(true);
    try {
      if (chat && level) {
        const c = scenarioId ? await ai.start(scenarioId, level.toUpperCase()) : await apiRequest<Conversation>("/ai/conversations", {
          method: "POST", body: JSON.stringify({mode:"roleplay", practice_level:level.toUpperCase(), title:scenario})
        });
        if (!scenarioId) sessionStorage.setItem("tutor-draft-"+c.id, opener);
        router.push("/ai-tutor/"+c.id);
      } else {
        const kind = searchKind(question, live);
        if (kind) {
          if (question.length > 400) throw new Error("Shorten your live search to 400 characters.");
          const result = await apiRequest<LiveResult>("/ai/live-search", {
            method:"POST", body:JSON.stringify({query:question,kind})
          });
          setReply({...result,source:"Checked " + new Date(result.checked).toLocaleString()});
          return;
        }
        const c = await ai.create("tutor", question.trim().slice(0, 90));
        const result = await ai.send(c.id, question.trim(), crypto.randomUUID());
        setReply({text:result.answer, source:result.model.provider === "groq" ? "Groq" : "Ollama", id:c.id});
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Tutor unavailable. Try again shortly.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="mb-8 space-y-6" aria-label="French study hub">
    <div className="rounded-3xl bg-linear-to-br from-indigo-950 via-violet-900 to-indigo-800 p-5 text-white sm:p-8">
      <div className="mb-4 flex items-center gap-2 text-xl font-semibold">
        <Icon name="chat" /> Ask your French tutor
      </div>
      <form role="search" className="relative mb-3 flex items-center gap-2 rounded-2xl bg-white p-2 text-slate-950"
        onSubmit={event => {event.preventDefault(); void run(query);}}>
        <input aria-label="Ask in French or English" className="min-w-0 flex-1 rounded-xl px-2 py-3 text-base"
          placeholder="Ask in French or English…" value={query} maxLength={1000} disabled={recording || busy}
          onChange={event => setQuery(event.target.value)} />
        <SearchMic disabled={busy} onActive={active=>{setRecording(active);if(active)setReply(undefined);}}
          onText={value=>{setQuery(value);setVoice(true);setError("");}} />
        <button className="button button-primary" disabled={recording || busy || !query.trim()}>{busy ? "…" : "Ask"}<Icon name="arrow" /></button>
      </form>
      <details><summary className="cursor-pointer text-sm">Search options</summary>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={voice} onChange={e=>setVoice(e.target.checked)} />
        Speak French replies with English translation
      </label>
      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={live} disabled={recording || busy} onChange={event=>setLive(event.target.checked)} />
        Live search for any topic
      </label>
      </details>
      <div aria-live="polite">
        {reply && <div className="mb-4 rounded-xl bg-white p-4 text-slate-900">
          {speakReply && <SpokenReply key={reply.text} text={reply.text} clock={reply.source==="Device clock"} />}
          {speakReply ? <details><summary className="cursor-pointer text-sm">Original answer</summary>
            <p className="whitespace-pre-wrap break-words">{reply.text}</p></details>
            : <p className="whitespace-pre-wrap break-words">{reply.text}</p>}
          {reply.sources && <ol className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-sm">
            {reply.sources.map((item,index)=><li key={index} className="break-words">
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-violet-800 underline">[{index+1}] {item.title}</a>
              {item.date && <span className="ml-2 text-xs text-slate-600">{new Date(item.date).toLocaleString()}</span>}
            </li>)}
          </ol>}
          <div className="mt-3 flex flex-wrap justify-between text-sm">{reply.source}
            {reply.id && <Link className="font-semibold text-violet-800 underline" href={"/ai-tutor/"+reply.id}>Continue chat →</Link>}
          </div>
        </div>}
      </div>
    </div>
    <div>
      <nav aria-label="French levels" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {FRENCH_LEVELS.map(code => <Link key={code} href={"/dashboard?level="+code} scroll={false}
          aria-current={level===code ? "page" : undefined}
          className={"rounded-2xl border p-5 transition-colors "+(level===code ? "border-violet-700 bg-violet-700 text-white" : "border-[var(--line)] bg-[var(--panel)] hover:border-violet-400")}>
          <strong className="block text-2xl">{code.toUpperCase()}</strong>
          <span className="mt-1 block text-sm">{tracks[code][0]}</span>
        </Link>)}
      </nav>
      {level && <section key={level} className="mt-6" aria-label={level.toUpperCase()+" activities"}>
        <nav className="flex flex-wrap gap-2" aria-label="Activities">
          {["Lessons","Exercises","Conversations"].map(label=>
            <Link key={label} scroll={false} href={"/dashboard?level="+level+"&section="+label.toLowerCase()}
              aria-current={section===label.toLowerCase()?"page":undefined}
              className="rounded-xl border border-violet-200 px-3 py-3 text-sm font-semibold aria-[current=page]:bg-violet-100 aria-[current=page]:text-violet-900">{label}</Link>)}
        </nav>
        {section==="exercises" ? <>
          <PracticeOptions selected={level.toUpperCase()} />
          <LessonLibrary level={level.toUpperCase()} exercises />
        </> : section==="conversations" ? <>
          <button className="button button-primary mt-5" disabled={recording || busy} onClick={()=>void run(opener,true)}>{scenario}</button>
          <Conversations level={level.toUpperCase()} disabled={recording || busy} start={id=>void run(opener,true,id)} />
        </> : <LessonLibrary level={level.toUpperCase()} />}
      </section>}
    </div>
    {error && <p role="alert" className="text-rose-700 dark:text-rose-300">{error}</p>}
  </section>;
}
