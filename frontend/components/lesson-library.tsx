'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/api';
import { useLearningContext } from '@/lib/use-learning-context';

interface Lesson { id: string; title: string; description: string; unit_id: string; unit_title:string; estimated_minutes: number; draft_preview: boolean; objectives: {id: string;title:string}[]; status: string; answered:number; total:number; session_id:string|null }
export function LessonLibrary({level,exercises=false}:{level:string;exercises?:boolean}) {
  return <Library exercises={exercises} key={level} level={level} />;
}

function Library({level,exercises=false}:{level:string;exercises?:boolean}) {
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("all");
  const {lessonId}=useLearningContext();
  const [loaded,setLoaded]=useState<{level:string;items:Lesson[];error?:string}|null>(null);
  useEffect(()=>{let active=true;apiRequest<{items:Lesson[]}>(`/learning/library?level=${level}`).then(r=>{if(active)setLoaded({level,items:r.items});}).catch(()=>{if(active)setLoaded({level,items:[],error:'Lesson progress is temporarily unavailable.'});});return()=>{active=false;};},[level]);
  if(loaded?.level!==level)return <p role="status">Loading lesson progress…</p>;
  if(loaded.error)return <p role="status">{loaded.error}</p>;
  if(!loaded.items.length)return <p className="mt-5">No lessons available for {level} yet.</p>;
  const items=loaded.items.filter(item=>{
    const state=item.status==="completed"?"done":item.session_id?"active":"new";
    return (filter==="all" || filter===state) && (item.title+" "+item.unit_title).toLowerCase().includes(query.trim().toLowerCase());
  });
  const resume=loaded.items.find(item=>item.session_id && item.status!=="completed");
  return <section aria-label="Available lessons" className="my-6 space-y-4"><h2 className="text-xl font-semibold">{level} {exercises ? "exercises by lesson" : "lessons"}</h2>
    {resume && <Link className="button button-primary" href={`/learning/sessions/${resume.session_id}`}>Resume · {resume.title}</Link>}
    <div className="flex flex-wrap gap-3">
      <input type="search" aria-label="Search lessons" placeholder="Find a lesson or topic" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-300 p-3" />
      <select aria-label="Filter lessons" className="rounded-xl border border-slate-300 p-3" value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">All lessons</option><option value="new">Not started</option>
        <option value="active">In progress</option><option value="done">Completed</option>
      </select>
    </div>
    {!items.length && <button className="button button-secondary" onClick={()=>{setFilter("all");setQuery("");}}>No matches · Reset filters</button>}
    {items.map((lesson,index)=><article key={lesson.id} id={`lesson-${lesson.id}`} aria-current={lessonId===lesson.id?'location':undefined} className={`rounded-2xl border bg-[var(--panel)] p-4 ${lessonId===lesson.id?'border-violet-500 ring-1 ring-violet-100':'border-violet-100'}`}>
      {(index===0 || items[index-1].unit_id!==lesson.unit_id)&&<p className="mb-3 text-sm text-violet-700">{lesson.unit_title}</p>}
      <p className="text-sm text-slate-500">{exercises && lesson.total > 0 ? lesson.total+" exercises" : lesson.estimated_minutes+" minutes"} · {lesson.status.replaceAll('_',' ')}</p>
      <h3 className="mt-2 text-lg font-semibold">{lesson.title}</h3><details className="my-2"><summary className="cursor-pointer text-sm">What you’ll learn</summary><p className="mt-2">{lesson.description}</p>
      <ul className="my-3 list-disc pl-5 text-sm">{lesson.objectives.map(o=><li key={o.id}>{o.title}</li>)}</ul></details>
      {process.env.NEXT_PUBLIC_PERSONAL_ENTRY !== "1" && lesson.draft_preview&&<p className="mb-3 text-sm text-amber-800">Draft Preview · independent review pending</p>}
      <progress className="block h-2 w-full accent-violet-600" aria-label={`${lesson.title} progress`} max={lesson.total||1} value={lesson.status==='completed'?(lesson.total||1):lesson.answered}/>
      <Link className="mt-4 inline-block rounded-xl bg-violet-700 px-5 py-3 font-semibold text-white" href={lesson.session_id?`/learning/sessions/${lesson.session_id}`:`/learn/${lesson.id}`}>{lesson.session_id?'Continue':lesson.status==='completed'?'Practice again':exercises?'Open practice lesson':'Start'}</Link>
    </article>)}
  </section>;
}
