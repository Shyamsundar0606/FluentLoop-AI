import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(new URL("../frontend/package.json",import.meta.url))("@playwright/test");
const base="http://127.0.0.2:"+(Number(process.env.GUEST_TEST_PORT)||3100)+"/";
const b=await chromium.launch();
try{
 const p=await b.newPage({viewport:{width:360,height:800}});
 await p.addInitScript(()=>{
  window.SpeechRecognition=class {
    start(){window.lang=this.lang;this.onresult({results:[[{transcript:"Bonjour"}]]});this.onend()}
  };
  Object.defineProperty(window,"speechSynthesis",{value:{cancel(){},speak(v){window.played=v.text}}});
 });

 let dialogs=0,requests=0;
 p.on("dialog",d=>++dialogs===1?d.dismiss():d.accept());
 await p.route("**/ask",r=>{
   requests++;
   assert.equal(r.request().postDataJSON().message,"Bonjour");
   return r.fulfill(requests===1?{status:503,json:{}}:{json:{answer:"Salut !",translation:"Hi!"}});
 });
 await p.goto(base);
 const mic=p.getByText("Mic",{exact:true});
 await mic.click();
 assert.equal(await p.evaluate(()=>window.lang),undefined);
 await mic.click();
 await p.getByText(/AI is offline/).waitFor();
 assert.equal(await p.locator("form input").inputValue(),"Bonjour");
 for(const lang of ["en-US","fr-FR"]){
   await p.reload();
   await p.locator("select").selectOption(lang);
   await mic.click();
   await p.getByText("Hi!",{exact:true}).waitFor();
   assert.deepEqual(await p.evaluate(()=>[window.lang,window.played]),[lang,"Salut !"]);
 }
 assert.equal(dialogs,2);assert.equal(requests,3);
 console.log("Cancel, consent, retry, bilingual auto-send, French-only autoplay passed");
 const results=await p.evaluate(async()=>{
  const all=await (await fetch("/catalog.json")).json();
  const over=[],find=s=>document.querySelector(s);
  function go(path){history.replaceState(null,"","#"+path);window.dispatchEvent(new Event("hashchange"))}
  function check(){if(document.documentElement.scrollWidth>innerWidth)over.push(location.hash)}
  let played=0;
  for(const [level,g] of Object.entries(all)){
   for(const tab of [0,1,2]){go(level+"/"+tab);check()}
   for(const [i,l] of g.lessons.entries()){
    go(level+"/lesson/"+i);check();
    go(level+"/practice/"+i);check();
    for(const [j,q] of l.questions.entries()){
     if(!q.audio)continue;
     if(j)localStorage.setItem("fluentloop.guest.progress.v1",JSON.stringify(Object.fromEntries(Array.from({length:j},(_,idx)=>[level+"-"+i+"-"+idx,true]))));
     if(j){window.dispatchEvent(new StorageEvent("storage",{key:"fluentloop.guest.progress.v1"}))}
     const listen=Array.from(document.querySelectorAll("article button")).find(b=>b.textContent==="Listen");
     if(!listen)throw Error(location.hash);
     window.played=null;listen.click();
     if(window.played!==q.audio)throw Error("Playback mismatch");
     played++;
    }
   }
  }
  return {played,over:over.slice(0,8),overflowCount:over.length};
 });
 console.log(results);
 assert.equal(results.played,172);
 assert.equal(results.overflowCount,0);
 console.log("Simulated microphone, offline message and mobile layout passed");
}finally{await b.close()}
