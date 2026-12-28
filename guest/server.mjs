import {createServer} from "node:http";
import {execFile} from "node:child_process";
import {readFileSync} from "node:fs";
import {randomUUID,randomBytes,createHmac,timingSafeEqual} from "node:crypto";

const hosted=process.env.RENDER==="true";
const port=Number(process.env.PORT||3100);
const origin=hosted?process.env.RENDER_EXTERNAL_URL:"http://127.0.0.2:"+port;
if(hosted && (!origin?.startsWith("https://") || process.env.GUEST_RELEASE!=="approved"))
  throw Error("A reviewed guest release and HTTPS origin are required.");
const assets=new Map();
for(const [path,file,type] of [
  ["/","public/index.html","text/html"],["/app.js","public/app.js","text/javascript"],
  ["/style.css","public/style.css","text/css"],["/catalog.json","catalog.json","application/json"]
]) assets.set(path,[readFileSync(new URL(file,import.meta.url)),type+"; charset=utf-8"]);
const catalog=JSON.parse(assets.get("/catalog.json")[0]);
const secret=randomBytes(32);
const sign=id=>createHmac("sha256",secret).update(id).digest("hex");
const buckets=new Map();
let busy=0;
let speaking=false;
function wav(raw){
  const h=Buffer.alloc(44);
  h.write("RIFF");h.writeUInt32LE(raw.length+36,4);h.write("WAVEfmt ",8);
  h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);
  h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);
  h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);
  h.write("data",36);h.writeUInt32LE(raw.length,40);
  return Buffer.concat([h,raw]);
}
function allowed(key,max,interval){
  const now=Date.now();
  const bucket=buckets.get(key);
  if(!bucket || bucket.until<=now){
    if(buckets.size>5000) return false;
    buckets.set(key,{count:1,until:now+interval});
    return true;
  }
  return ++bucket.count<=max;
}
setInterval(()=>{for(const [id,b] of buckets) if(b.until<=Date.now())buckets.delete(id)},60000).unref();
const server=createServer(async(req,res)=>{
  res.setHeader("Content-Security-Policy","default-src 'self'; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Cache-Control","no-store");
  const send=(status,value)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(value))};
  if(req.headers.host!==new URL(origin).host && !(hosted && req.url==="/health"))return send(403,{});
  const cookie=req.headers.cookie?.match(/(?:^|; )fl_guest=([a-f0-9-]{36})\.([a-f0-9]{64})(?:;|$)/);
  const guest=cookie && timingSafeEqual(Buffer.from(sign(cookie[1])),Buffer.from(cookie[2]))?cookie[1]:null;
  if(req.method==="GET" && req.url==="/health")return send(200,{ok:true});
  if(req.method==="GET" && assets.has(req.url)){
    if(req.url==="/"&&!guest){
      const id=randomUUID();
      res.setHeader("Set-Cookie","fl_guest="+id+"."+sign(id)+"; Path=/; HttpOnly; SameSite=Strict"+(hosted?"; Secure":""));
    }
    const [data,type]=assets.get(req.url);
    res.writeHead(200,{"Content-Type":type});res.end(data);return;
  }
  if(!["/ask","/voice"].includes(req.url) || req.method!=="POST")return send(404,{});
  if(!guest || req.headers.origin!==origin || req.headers["content-type"]!=="application/json")return send(403,{});
  if(!process.env.GROQ_API_KEY)return send(503,{});
  if(req.url==="/ask"&&(busy>=3 || !allowed(guest,10,60000)||!allowed("all",25,60000)||!allowed("day",500,86400000)))return send(429,{});
  let input;
  try{
    let size=0;const chunks=[];
    for await(const chunk of req){size+=chunk.length;if(size>8192)return send(413,{});chunks.push(chunk)}
    input=JSON.parse(Buffer.concat(chunks).toString());
  }catch{return send(400,{})}
  if(req.url==="/voice"){
    const {answer,ticket}=input||{};
    if(typeof answer!=="string"||ticket!==sign(guest+":"+answer))return send(403,{});
    if(speaking||!allowed("voice:"+guest,10,60000)||!allowed("voices",25,60000))return send(429,{});
    speaking=true;
    const child=execFile("/opt/piper/piper",["-m","/opt/piper/fr.onnx","--output_raw"],{
      env:{LD_LIBRARY_PATH:"/opt/piper",LANG:"C.UTF-8"},encoding:"buffer",timeout:40000,maxBuffer:6*1024*1024
    },(err,raw)=>{
      speaking=false;
      if(err||!raw.length)return send(503,{});
      res.writeHead(200,{"Content-Type":"audio/wav"});res.end(wav(raw));
    });
    child.stdin.on("error",()=>{});
    child.stdin.end(answer.replace(/\s+/g," ")+"\n");
    return;
  }
  const {level,message,scenario,history=[]}=input||{};
  if(typeof level!=="string"||!Object.hasOwn(catalog,level)||typeof message!=="string"||!message.trim()||message.length>800||
    !Array.isArray(history)||history.length>4||history.some(h=>typeof h!=="string"||h.length>800))return send(400,{});
  const chat=Number.isInteger(scenario)?catalog[level].chats[scenario]:null;
  busy++;
  try{
    const response=await fetch("https://api.groq.com/openai/v1/chat/completions",{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(20000),
      headers:{Authorization:"Bearer "+process.env.GROQ_API_KEY,"Content-Type":"application/json"},
      body:JSON.stringify({model:["B2","C1","C2"].includes(level)?"openai/gpt-oss-120b":"openai/gpt-oss-20b",
        include_reasoning:false,response_format:{type:"json_object"},max_completion_tokens:1400,messages:[
          {role:"system",content:"You are a French tutor at "+level+". Return JSON with two strings: french (a brief natural spoken reply in French only), english (its complete English translation). No labels or markdown. Gently correct errors. No live web access."+(chat?" Play the role of "+chat.role+". "+chat.description:"")},
          ...history.map((content,i)=>({role:(history.length-i)%2?"assistant":"user",content})),
          {role:"user",content:message}]})
    });
    if(!response.ok)return send(response.status===429?429:502,{});
    const {french,english}=JSON.parse((await response.json()).choices[0].message.content);
    if(![french,english].every(s=>typeof s==="string"&&s.trim()&&s.length<=1600))return send(502,{});
    send(200,{answer:french.trim(),translation:english.trim(),ticket:sign(guest+":"+french.trim())});
  }catch{send(502,{})}finally{busy--}
});
server.requestTimeout=15000;
server.listen(port,hosted?"0.0.0.0":"127.0.0.2",()=>console.log("Guest ready",origin));
