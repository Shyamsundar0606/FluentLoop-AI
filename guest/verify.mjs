import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(new URL("../frontend/package.json",import.meta.url))("@playwright/test");
const base="http://127.0.0.2:"+(Number(process.env.GUEST_TEST_PORT)||3100)+"/";
const b=await chromium.launch();
try{
 const a=await b.newContext({viewport:{width:390,height:844}});
 const p=await a.newPage(),errors=[];
 p.on("pageerror",e=>errors.push(e.message));
 p.on("request",r=>{if(!r.url().startsWith(base))errors.push("Non-guest request")});
 await p.goto(base);
 await p.waitForSelector(".grid a");
 assert.equal(await p.locator(".grid a").count(),6);
 await p.click('a[href="#A1"]');
 await p.click('a[href="#A1/1"]');
 await p.click('a[href="#A1/practice/0"]');
 await p.locator("input[type=radio]").nth(1).check();
 await p.getByText("Check answer").click();
 await p.getByText("Try again").waitFor();
 await p.locator("input[type=radio]").first().check();
 await p.getByText("Check answer").click();
 await p.getByText("Correct!").waitFor();
 await p.reload();
 await p.getByText(/Question 2 of/).waitFor();
 const other=await b.newPage();
 await other.goto(base+"#A1/practice/0");
 await other.getByText(/Question 1 of/).waitFor();
 assert.equal(await other.evaluate(()=>localStorage.length),0);
 await other.close();
 p.on("dialog",d=>d.accept());
 await p.click("#clear");
 await p.getByText(/Question 1 of/).waitFor();
 console.log("Wrong answer, correct answer, resume, separate browser and reset passed");
 const result=await p.evaluate(async()=>{
   const all=await (await fetch("/catalog.json")).json();
   const counts=[0,0,0,0];
   const find=(s)=>document.querySelector(s);
   function go(path){history.replaceState(null,"","#"+path);window.dispatchEvent(new Event("hashchange"))}
   function check(ok,msg){if(!ok)throw Error(location.hash+" "+msg)}
   for(const [level,g] of Object.entries(all)){
     go(level);
     check(document.querySelectorAll("a.card").length===g.lessons.length,"missing lessons");
     check(document.documentElement.scrollWidth<=innerWidth,"mobile overflow");
     g.lessons.forEach((l,i)=>{
       go(level+"/lesson/"+i);
       check(find("h1").textContent===l.title,"title");counts[0]++;
       go(level+"/practice/"+i);
       if(!l.questions.length){
         check(find("textarea"),"missing writing area");counts[2]++;return;
       }
       l.questions.forEach((q,j)=>{
         const f=find("fieldset");
         const recall=q.help.startsWith("This exact-model recall drill");
         const expected=recall?q.prompt.replace("Recall the French model for:","Say in French:"):q.prompt;
         check(find("article h2")?.textContent===expected,"question "+j);
         if(q.choices)f.querySelectorAll("input")[q.key].click();
         else if(recall){
           for(const word of q.answers[0].split(/\s+/)){
             Array.from(f.querySelectorAll(".buttons button")).find(b=>b.textContent===word).click();
           }
           check(f.querySelector("input").value===q.answers[0],"word bank");
         }
         else if(q.answers)f.querySelector("input").value=q.answers[0];
         else if(q.tiles)for(const t of q.orders[0])Array.from(f.querySelectorAll("div button")).find(b=>b.textContent===q.tiles[t]).click();
         else f.querySelectorAll("select").forEach((s,k)=>s.value=q.pairs[k]);
         find("article > button.primary").click();
         check(find("article [role=status] h3")?.textContent==="Correct!","grading "+j);
         find("article [role=status] button").click();
         counts[1]++;
       });
     });
     g.chats.forEach((c,i)=>{
       go(level+"/chat/"+i);
       check(find("h2").textContent===c.title&&find("form input"),"missing conversation");
       counts[3]++;
     });
   }
   return counts;
 });
 assert.deepEqual(result,[317,892,118,27]);
 console.log("Rendered lessons, graded exercises, writing tasks, conversations:",result);
 await p.goto(base);
 await p.waitForSelector(".grid a");
 if(process.argv.includes("--live")){
   for(const path of ["#A1/chat/0","#C2/chat/0"]){
     await p.goto(base+path);
     await p.waitForSelector("form input");
     await p.fill("form input","Bonjour, commençons une courte conversation.");
     await p.click("form button.primary");
     await p.waitForFunction(()=>document.querySelector(".answer")||document.querySelector("[role=status]")?.textContent.includes("unavailable"),null,{timeout:25000});
     assert.ok((await p.locator(".answer").count())===1);
     console.log(path,"Groq response received");
   }
 }
 assert.deepEqual(errors,[]);
 console.log("Browser checks passed");
}finally{await b.close()}
