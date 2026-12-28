import {test} from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const origin="http://127.0.0.2:3199";
const mock = 'globalThis.fetch=async (url,options)=>{if(url!=="https://api.groq.com/openai/v1/chat/completions")throw Error();const body=JSON.parse(options.body);return Response.json({choices:[{message:{content:JSON.stringify({french:body.model,english:"English"})}}]})}';
test("only guest assets and anonymous practice are available",async t=>{
  const child=spawn(process.execPath,["--import","data:text/javascript,"+encodeURIComponent(mock),"server.mjs"],{
    cwd:new URL(".",import.meta.url),
    env:{SystemRoot:process.env.SystemRoot,PORT:"3199",GROQ_API_KEY:"fake-key-private-marker",
      DATABASE_URL:"forbidden-db-marker",FLUENTLOOP_DIRECT_LOCAL:"1"},
    stdio:["ignore","pipe","inherit"]});
  t.after(()=>child.kill());
  await Promise.race([once(child.stdout,"data"),once(child,"exit").then(()=>{throw Error("Test server failed")})]);
  const home=await fetch(origin);
  assert.equal(home.status,200);
  assert.match(home.headers.get("content-security-policy"),/frame-ancestors 'none'/);
  const cookie=home.headers.get("set-cookie").split(";")[0];
  const second=(await fetch(origin)).headers.get("set-cookie").split(";")[0];
  assert.notEqual(cookie,second);
  for(const path of ["/","/catalog.json","/style.css","/app.js","/health"]){
    const res=await fetch(origin+path,{headers:{cookie:"fluentloop_personal_session=private-session-marker"}});
    assert.equal(res.status,200);
    const body=await res.text();
    if(/fake-key-private-marker|forbidden-db-marker|private-session-marker|gsk_|shyam|fluentloop_m08|\.publication-private|postgresql:|127\.0\.0\.1:8000|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.test(body))
      throw Error("Unexpected sensitive marker in "+path);
    if(path==="/catalog.json"){
      const digest=createHash("sha256").update(body).digest("hex");
      assert.equal(digest,createHash("sha256").update(readFileSync(new URL("./catalog.json",import.meta.url))).digest("hex"));
      const content=JSON.parse(body);
      for(const level of Object.values(content)){
        for(const row of level.lessons){
          assert.deepEqual(Object.keys(row).sort(),["questions","sections","summary","title"]);
          for(const q of row.questions){
            assert.ok(q.prompt&&q.help&&q.why);
            if(q.kind==="listening")assert.ok(q.audio);
          }
        }
      }
    }
  }
  for(const path of ["/.env","/server.mjs","/start-preview.ps1","/api/v1/auth/me","/api/v1/ai/conversations","/api/v1/learning/dashboard","/api/v1/auth/local-session","/api/v1/speech/history","/api/v1/users/me/profile","/.publication-private/personal-local/groq.key"]){
    for(const method of ["GET","POST"])assert.equal((await fetch(origin+path,{method})).status,404);
  }
  const ask=(body,headers={})=>fetch(origin+"/ask",{method:"POST",headers:{origin,cookie,"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
  const sample={level:"A1",message:"Bonjour"};
  assert.equal((await ask(sample,{origin:"https://other.invalid"})).status,403);
  assert.equal((await ask(sample,{cookie:""})).status,403);
  assert.equal((await ask(sample,{cookie:cookie+"x"})).status,403);
  assert.equal((await ask({level:"A0",message:"hello"})).status,400);
  assert.equal((await ask({...sample,message:"a".repeat(9000)})).status,413);
  const reply=await (await ask(sample)).json();
  assert.equal(reply.answer,"openai/gpt-oss-20b");
  const voice=(session,answer)=>fetch(origin+"/voice",{method:"POST",headers:{origin,cookie:session,"Content-Type":"application/json"},body:JSON.stringify({answer,ticket:reply.ticket})});
  assert.equal((await voice(second,reply.answer)).status,403);
  assert.equal((await voice(cookie,"different")).status,403);
  assert.equal((await (await ask({...sample,level:"C2"})).json()).answer,"openai/gpt-oss-120b");
  for(let i=0;i<6;i++)assert.equal((await ask(sample)).status,200);
  assert.equal((await ask(sample)).status,429);
  assert.equal((await ask(sample,{cookie:second})).status,200);
});
