"use strict";
const page=document.querySelector("#page");
const levels=["A1","A2","B1","B2","C1","C2"];
const names=["First words","Everyday life","Independent French","Make your case","Precision and style","Nuance and rhetoric"];
const key="fluentloop.guest.progress.v1";
let catalog,progress={},mic;
function el(tag,text,cls){
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function button(label,fn,cls){
  const b=el("button",label,cls);b.type="button";b.onclick=fn;return b;
}
function link(text,path,cls){
  const a=el("a",text,cls);a.href="#"+path;return a;
}
function details(label,body){
  const d=el("details");d.append(el("summary",label),el("p",body));return d;
}
function storeError(){document.querySelector("#saved").textContent="Browser storage unavailable. Changes last only in this tab."}
function read(){
  try{
    const data=JSON.parse(localStorage.getItem(key)||"{}");
    progress=Object.fromEntries(Object.entries(data).filter(([id,v])=>/^[ABC][12]-\d+-\d+$/.test(id)&&v===true));
  }catch{storeError()}
}
read();
function mark(id){
  read();progress[id]=true;
  try{localStorage.setItem(key,JSON.stringify(progress))}catch{storeError()}
}
document.querySelector("#clear").onclick=()=>{
  if(!confirm("Clear guest progress in this browser?"))return;
  try{localStorage.removeItem(key)}catch{storeError()}
  progress={};render();
};
window.addEventListener("storage",e=>{if(e.key===key){read();render()}});
let consent=false;
const consentKey="fluentloop.voice.tab.v1";
try{consent=sessionStorage.getItem(consentKey)==="yes"}catch{}
window.speechSynthesis?.getVoices?.();
let activeAudio,playId=0;
function silence(){
  playId++;
  activeAudio?.pause();
  window.speechSynthesis?.cancel();
}
function play(text,ticket){
  let audio;
  return button("Listen",async event=>{
    silence();
    const id=playId,b=event.currentTarget;
    const voices=window.speechSynthesis?.getVoices?.()||[];
    const fr=voices.find(v=>/^fr[-_]FR$/i.test(v.lang))||voices.find(v=>/^fr([-_]|$)/i.test(v.lang));
    if(!fr&&ticket){
      b.textContent="Preparing audio…";
      try{
        if(!audio){
          const response=await fetch("/voice",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({answer:text,ticket})});
          if(!response.ok)throw Error();
          const url=URL.createObjectURL(await response.blob());
          audio=new Audio(url);
          audio.onloadeddata=()=>URL.revokeObjectURL(url);
        }
        b.textContent="Listen";
        if(id!==playId||!b.isConnected)return;
        activeAudio=audio;audio.currentTime=0;
        await audio.play();
      }catch{b.textContent="Tap to retry playback"}
      return;
    }
    if(!window.speechSynthesis){b.textContent="Speech unavailable";return}
    const voice=new SpeechSynthesisUtterance(text);
    if(!fr&&voices.length){b.textContent="Add a French speech voice to your device, then retry";return}
    if(fr)voice.voice=fr;
    voice.lang=fr?.lang||"fr-FR";voice.rate=.9;
    b.textContent="Listen";
    voice.onerror=e=>{if(!["canceled","interrupted"].includes(e.error))b.textContent="Audio unavailable · Retry"};
    speechSynthesis.speak(voice);
  });
}
function tutor(level,scenario){
  const chat=catalog[level].chats[scenario];
  const box=el("section",null,"search");
  const thread=el("div");thread.setAttribute("aria-live","polite");
  const history=[];
  if(chat){
    box.append(el("h2",chat.title),el("p",chat.description),el("p",chat.words.join(" · ")));
    thread.append(el("p",chat.opening),play(chat.opening));history.push(chat.opening);
  }else box.append(el("h2","Ask your French tutor"));
  const form=el("form",null,"row"),input=el("input"),send=el("button",chat?"Send":"Ask","primary");
  input.placeholder="Ask in French or English…";input.maxLength=800;input.required=true;
  input.setAttribute("aria-label","Your question");
  const note=el("small","Only messages you send and recent turns go to Groq. Avoid personal details.");
  const status=el("p");status.setAttribute("role","status");
  form.append(input,send);
  let toggle,spoken=false;
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(Speech){
    toggle=button("Mic",()=>{
      if(mic){mic.stop();return}
      if(!consent){
        if(!confirm("Your browser may send audio to its speech service. Each Mic question is automatically sent as text to Groq and the French reply plays aloud. Allow for this tab session?"))return;
        consent=true;
        try{sessionStorage.setItem(consentKey,"yes")}catch{}
      }
      silence();
      status.textContent="Listening…";
      send.disabled=true;
      const r=new Speech();r.lang=language.value;mic=r;
      let transcript="",failed=false;
      r.onresult=e=>{if(e.results[0].isFinal!==false)transcript=e.results[0][0].transcript.trim()};
      r.onerror=()=>{failed=true;status.textContent="Microphone unavailable. Check permission or type your question."};
      r.onend=()=>{
        if(mic!==r)return;
        mic=null;toggle.textContent="Mic";send.disabled=false;
        if(failed||!form.isConnected)return;
        if(!transcript||transcript.length>800){status.textContent="Try a short question again.";return}
        input.value=transcript;spoken=true;form.requestSubmit();
      };
      try{toggle.textContent="Stop";r.start()}catch{r.onerror();r.onend()}
    });
    const language=el("select");language.setAttribute("aria-label","Microphone language");
    language.append(new Option("FR","fr-FR"),new Option("EN","en-US"));
    form.append(language,toggle);
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const message=input.value.trim();
    if(!message||send.disabled)return;
    const autoplay=spoken;spoken=false;
    if(toggle)toggle.disabled=true;
    send.disabled=true;status.textContent="Thinking…";
    try{
      const response=await fetch("/ask",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({message,scenario,level,history:history.slice(-4).map(t=>t.slice(0,800))})});
      if(!response.ok){
        status.textContent=response.status===429?"Practice limit reached. Try again later.":response.status===503?"AI is offline. Lessons and exercises still work.":"Tutor unavailable. Please try again.";
        return;
      }
      const {answer,translation,ticket}=await response.json();
      if(!form.isConnected)return;
      const french=el("p",answer,"answer"),english=el("p",translation,"translation"),listen=play(answer,ticket);
      french.lang="fr";english.lang="en";
      thread.append(el("p",message),french,english,listen);
      if(autoplay)listen.click();
      history.push(message,answer);input.value="";status.textContent="";
    }catch{status.textContent="Connection lost. Try again."}finally{send.disabled=false;if(toggle)toggle.disabled=false}
  };
  box.append(thread,form,note,status);
  return box;
}
function home(){
  page.append(tutor("A1"),el("h1","Choose your French level"));
  const grid=el("div",null,"grid");
  levels.forEach((level,i)=>{
    const a=link("",level,"card"), lessons=catalog[level].lessons;
    const done=lessons.filter((l,j)=>completed(level,j,l)).length;
    a.append(el("strong",level),el("h3",names[i]),el("small",done+" / "+lessons.length+" lessons"));
    grid.append(a);
  });
  page.append(grid);
}
function completed(level,i,l){
  return (l.questions.length?l.questions:[null]).every((_,j)=>progress[level+"-"+i+"-"+j]);
}
function library(level,tab){
  const {lessons,chats}=catalog[level];
  page.append(link("← All levels",""),el("h1",level+" · "+names[levels.indexOf(level)]));
  const tabs=el("nav",null,"tabs");
  ["Lessons","Exercises","Conversations"].forEach((label,i)=>{
    const a=link(label,level+"/"+i,tab===i?"active":"");
    if(i===tab)a.setAttribute("aria-current","page");
    tabs.append(a);
  });
  page.append(tabs);
  if(tab===2){
    chats.forEach((c,i)=>{
      const a=link("",level+"/chat/"+i,"card");
      a.append(el("h3",c.title),el("span",c.description));page.append(a);
    });
    return;
  }
  const input=el("input"),list=el("div");
  input.type="search";input.placeholder="Find a lesson or topic";input.setAttribute("aria-label",input.placeholder);
  input.oninput=()=>{
    list.replaceChildren();
    lessons.forEach((l,i)=>{
      if(!(l.title+" "+l.summary).toLowerCase().includes(input.value.toLowerCase().trim()))return;
      const a=link("",level+"/"+(tab?"practice":"lesson")+"/"+i,"card");
      const count=l.questions.length;
      const done=l.questions.filter((q,j)=>progress[level+"-"+i+"-"+j]).length;
      a.append(el("small",(i+1)+" · "+(completed(level,i,l)?"✓ Completed":count?done+" / "+count+" exercises":"Writing & speaking")),el("h3",l.title));
      list.append(a);
    });
    if(!list.children.length)list.append(el("p","No matches. Try another word."));
  };
  input.oninput();page.append(input,list);
}
function reading(l){
  const body=el("div");
  for(const [heading,text] of l.sections){
    if(["Exercise preview","Key vocabulary"].includes(heading))continue;
    body.append(el("h3",heading),el("p",text));
  }
  return body;
}
function norm(s){return s.normalize("NFC").toLowerCase().replaceAll("’","'").replace(/\s*'\s*/g,"'").replace(/\s+/g," ").trim().replace(/[.!?]+$/,"").trim()}
function question(q,pass,next){
  const card=el("article"),feedback=el("div"),fields=el("fieldset");
  feedback.setAttribute("role","status");
  const check=button("Check answer",validate,"primary");
  let grade,answer;
  const recall=q.help?.startsWith("This exact-model recall drill") && q.answers?.[0];
  card.append(el("h2",recall?q.prompt.replace("Recall the French model for:","Say in French:"):q.prompt));
  if(q.audio)card.append(play(q.audio),details("Show transcript",q.audio));
  if(q.help)card.append(details("Hint",q.help));
  if(q.choices){
    answer=q.choices[q.key];
    q.choices.forEach((text,i)=>{
      const input=el("input");input.type="radio";input.name="choice";input.value=String(i);
      const label=el("label",null,"choice");label.append(input," "+text);fields.append(label);
    });
    grade=()=>fields.querySelector("input:checked")?.value===String(q.key);
  }else if(q.answers){
    const input=el("input");input.placeholder="Your answer";input.setAttribute("aria-label","Your answer");input.lang="fr";
    input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)validate()};
    fields.append(input,el("br"));
    if(recall){
      const bank=el("div",null,"buttons");
      const words=recall.split(/\s+/).sort((a,b)=>a.localeCompare(b,"fr"));
      for(const word of words)bank.append(button(word,()=>{
        input.value=(input.value.trim()+" "+word).trim();
      }));
      bank.append(button("Undo word",()=>{input.value=input.value.trim().split(/\s+/).slice(0,-1).join(" ")}));
      fields.append(bank);
    }
    for(const c of "àâçéèêëîïôœùûü")fields.append(button(c,()=>{
      input.setRangeText(c,input.selectionStart,input.selectionEnd,"end");input.focus();
    }));
    answer=q.answers[0];grade=()=>q.answers.some(a=>norm(a)===norm(input.value));
  }else if(q.tiles){
    const picked=[],line=el("p"),tiles=el("div");
    function refresh(){
      line.textContent=picked.map(i=>q.tiles[i]).join(" ")||"Tap words in order";
      tiles.replaceChildren();
      q.tiles.forEach((word,i)=>{if(!picked.includes(i))tiles.append(button(word,()=>{picked.push(i);refresh()}))});
    }
    refresh();fields.append(line,tiles,button("Undo word",()=>{picked.pop();refresh()}));
    answer=q.orders[0].map(i=>q.tiles[i]).join(" ");
    grade=()=>q.orders.some(order=>order.length===picked.length && order.every((tile,i)=>q.tiles[tile]===q.tiles[picked[i]]));
  }else{
    const selects=q.left.map(word=>{
      const label=el("label",word),select=el("select");select.append(new Option("Choose…",""));
      q.right.forEach((w,i)=>select.append(new Option(w,String(i))));
      label.append(select);fields.append(label);return select;
    });
    answer=q.left.map((w,i)=>w+" → "+q.right[q.pairs[i]]).join("\n");
    grade=()=>selects.every((s,i)=>s.value===String(q.pairs[i]));
  }
  function validate(){
    const correct=grade();
    const accent=q.answers?.find(a=>norm(a).normalize("NFD").replace(/\p{M}/gu,"")===
      norm(fields.querySelector("input").value).normalize("NFD").replace(/\p{M}/gu,""));
    feedback.replaceChildren(el("h3",correct?"Correct!":"Try again"),el("p",correct?q.why:
      (accent?"Check the accents in “"+accent+"”.":"Example: "+answer)+"\n"+q.why));
    if(correct){fields.disabled=true;check.hidden=true;pass();feedback.append(next)}
  }
  card.append(fields,check,feedback);
  return card;
}
function openLesson(level,i,practice){
  const lesson=catalog[level].lessons[i],id=level+"-"+i+"-",qs=lesson.questions;
  const back=level+(practice?"/1":"/0");
  page.append(link("← "+level+(practice?" exercises":" lessons"),back),el("h1",lesson.title));
  if(!practice || !qs.length)page.append(reading(lesson));
  if(!qs.length){
    const draft=el("textarea");draft.placeholder="Write in French…";draft.rows=7;draft.setAttribute("aria-label","French draft");
    page.append(draft,el("p","Read your answer aloud. Check agreement, accents and word order. Only completion is saved."),
      button("Mark as practised",()=>{mark(id+0);location.hash=back},"primary"));
  }else if(!practice){
    page.append(link("Start exercises →",level+"/practice/"+i,"card"));
  }else{
    const ref=el("details");ref.append(el("summary","Lesson notes"),reading(lesson));page.append(ref);
    const slot=el("div");page.append(slot);
    function show(j){
      if(j>=qs.length){slot.replaceChildren(el("h2","Lesson complete"),link("Choose another lesson →",back));return}
      const next=button(j+1===qs.length?"Finish":"Next",()=>show(j+1),"primary");
      slot.replaceChildren(el("p","Question "+(j+1)+" of "+qs.length),question(qs[j],()=>mark(id+j),next));
    }
    show(Math.max(0,qs.findIndex((q,j)=>!progress[id+j])));
  }
}
function render(){
  if(!catalog)return;
  mic?.abort();silence();
  page.replaceChildren();
  const [level,tab,index]=location.hash.slice(1).split("/");
  if(!levels.includes(level))home();
  else if(tab==="chat" && /^\d+$/.test(index)&&catalog[level].chats[+index])
    page.append(link("← Conversations",level+"/2"),tutor(level,+index));
  else if(["practice","lesson"].includes(tab)&&/^\d+$/.test(index)&&catalog[level].lessons[+index])
    openLesson(level,+index,tab==="practice");
  else library(level,tab==="1"?1:tab==="2"?2:0);
  page.focus();scrollTo(0,0);
}
window.addEventListener("hashchange",render);
fetch("/catalog.json").then(r=>r.json()).then(data=>{catalog=data;render()}).catch(()=>{page.textContent="Lessons unavailable. Reload to try again."});
