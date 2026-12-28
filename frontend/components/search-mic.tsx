"use client";
import { useEffect, useRef, useState } from "react";
import { apiAudio, apiRequest } from "@/lib/api";
import { Icon } from "@/components/ui";
import type { Transcript } from "@/lib/speech";

export function SearchMic({ disabled, onText, onActive }: {
  disabled:boolean; onText:(value:string)=>void; onActive:(value:boolean)=>void;
}) {
  const recorder = useRef<MediaRecorder|null>(null);
  const mounted = useRef(false);
  const [phase,setPhase] = useState("idle");
  const [hint,setHint] = useState("");
  useEffect(()=>{
    mounted.current=true;
    return ()=>{
      mounted.current=false;
      recorder.current?.stream.getTracks().forEach(t=>t.stop());
    };
  },[]);
  async function toggle(){
    if (recorder.current?.state==="recording") {
      recorder.current.stop();
      return;
    }
    setHint("");
    setPhase("asking");
    onActive(true);
    let stream:MediaStream|undefined;
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(!mounted.current){stream.getTracks().forEach(t=>t.stop());return;}
      const mic=new MediaRecorder(stream);
      recorder.current=mic;
      const chunks:Blob[]=[];
      mic.ondataavailable=e=>chunks.push(e.data);
      const timer=window.setTimeout(()=>{if(mic.state==="recording")mic.stop();},20000);
      mic.onstop=async()=>{
        window.clearTimeout(timer);
        mic.stream.getTracks().forEach(t=>t.stop());
        recorder.current=null;
        if(!mounted.current)return;
        setPhase("processing");
        try {
          const form=new FormData();
          form.append("audio",new Blob(chunks,{type:mic.mimeType}),"question");
          const result=await apiRequest<Transcript>("/speech/dashboard-transcribe",{method:"POST",body:form});
          if(!mounted.current)return;
          if(!result.text || !["transcribed","uncertain"].includes(result.status)){
            setHint("No clear English or French question. Please try again.");
          }else{
            onText(result.text);
            setHint(result.status==="uncertain"?"Check the wording before pressing Ask.":"Review your question, then press Ask.");
          }
        }catch{
          setHint("Couldn’t transcribe that recording. Try again or type your question.");
        }finally{
          if(mounted.current){setPhase("idle");onActive(false);}
        }
      };
      mic.start();
      setPhase("recording");
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      setHint("Microphone unavailable. Allow microphone access or type your question.");
      setPhase("idle");
      onActive(false);
    }
  }
  const recording=phase==="recording";
  const label=recording?"Stop recording":"Record a question in English or French";
  return <>
    <button type="button" aria-label={label} title={label} aria-pressed={recording}
      disabled={disabled || (!recording && phase!=="idle")} onClick={()=>void toggle()}
      className={"grid size-11 shrink-0 place-items-center rounded-full "+(recording?"bg-red-600 text-white":"bg-violet-100 text-violet-900")}>
      <Icon name={recording?"stop":"mic"}/>
    </button>
    <span role="status" className="absolute left-0 top-full mt-1 text-xs text-white">
      {recording?"Listening… Tap stop when finished (20 seconds max).":phase==="processing"?"Transcribing…":phase==="asking"?"Waiting for microphone permission…":hint}
    </span>
  </>;
}

type Pair={french:string;english:string};
export function SpokenReply({text,clock}:{text:string;clock:boolean}){
  const [pair,setPair]=useState<Pair>();
  const [notice,setNotice]=useState("Preparing French audio…");
  const player=useRef<HTMLAudioElement>(null);
  useEffect(()=>{
    let active=true;
    let url="";
    const audio=player.current;
    async function prepare(){
      const [english,french]=text.split("\n");
      const result=clock?{english,french}:await apiRequest<Pair>("/ai/dashboard-translation",{
        method:"POST",body:JSON.stringify({text:text.slice(0,4000)})
      });
      if(!active)return;
      setPair(result);
      try {
        const blob=await apiAudio("/speech/dashboard-audio",result.french);
        if(!active || !audio)return;
        url=URL.createObjectURL(blob);
        audio.src=url;
        setNotice("");
        try{await audio.play();}catch{if(active)setNotice("Press play to hear the French reply.");}
      }catch{if(active)setNotice("French audio unavailable. You can still read both versions.");}
    }
    const timer=window.setTimeout(()=>void prepare().catch(()=>{if(active)setNotice("Translation unavailable. Original answer shown below.");}),0);
    return ()=>{
      active=false;
      window.clearTimeout(timer);
      audio?.pause();
      if(url)URL.revokeObjectURL(url);
    };
  },[text,clock]);
  return <div className="mb-3 space-y-2">
    {pair && <><p lang="fr" className="font-semibold">{pair.french}</p>
      <p lang="en" className="text-slate-600">{pair.english}</p></>}
    <audio ref={player} controls aria-label="French reply" className="w-full"/>
    {notice && <p className="text-sm">{notice}</p>}
  </div>;
}
