// Praktika AI: payment integration. Disabled until explicitly configured.
// Paid PDFs belong in a private KV namespace, never in the public repository.
const FORM = "https://praktika-ii.payform.ru/";
const PRODUCTS = Object.freeze({
  clients: { title: "Первые 5 клиентов с помощью ИИ", file: "pervye_5_klientov_commercial_edition.pdf", kopecks: 49000, size: 2879197, sha256: "651896a325dd22b7227ad8c12a87f32910dd4d59aab2dcb7c632241b226f3d21" },
  prompts: { title: "100 промптов для ChatGPT", file: "100_prompts_chatgpt_praktika_ii.pdf", kopecks: 49000, size: 162693, sha256: "d2c66e09b77d40cc07345f6a7c42477bba8a8a4532a3596feb8eaef045314235" },
  daily_pdf: {"title":"ИИ для повседневных задач — PDF-самоучитель","file":"ii_povsednevnye_zadachi_praktika_ii.pdf","kopecks":79000,"size":101890,"sha256":"a712dd9c28b904d1551b35c712568e8a2d9f4426c30d08dfaf207ba8061fd23c","desc":"Научитесь составлять запросы, проверять ответы, планировать дела и решать повседневные задачи.","guide":true},
  work_pdf: {"title":"ИИ в вашей работе — PDF-самоучитель","file":"ii_v_rabote_praktika_ii.pdf","kopecks":149000,"size":101825,"sha256":"4073203623180d70c2a63fc99f1ecce05da18643dc32dd9bf4814397e6f20d4f","desc":"Применяйте ИИ в рабочих документах, анализе данных и организации процессов.","guide":true},
  team_pdf: {"title":"ИИ для команды — PDF-самоучитель","file":"ii_dlya_komandy_praktika_ii.pdf","kopecks":149000,"size":101876,"sha256":"083cd43e0e7abe5eec56bd6ef47bdc9ea2da2aae8c29a5c3cf7571d6726909f2","desc":"Выберите сценарии внедрения ИИ, распределите роли и настройте контроль качества.","guide":true},
  agent_pdf: {"title":"Создай своего ИИ-агента — PDF-самоучитель","file":"sozday_ii_agenta_praktika_ii.pdf","kopecks":199000,"size":101954,"sha256":"892ece406eb6929c92e899fcbe19f0504c3ef0143c3bacb2e9131355e590b721","desc":"Спроектируйте ИИ-агента: от задачи и инструкций до инструментов, тестов и защитных правил.","guide":true}
});
const SCHEMA = `CREATE TABLE IF NOT EXISTS prodamus_orders (
  id TEXT PRIMARY KEY, sku TEXT NOT NULL, kopecks INTEGER NOT NULL,
  created_at INTEGER NOT NULL, provider_id TEXT UNIQUE,
  email TEXT, paid_at INTEGER, attempt_at INTEGER, sent_at INTEGER, message_id TEXT
)`;
const encoder = new TextEncoder();
const jsonHeaders = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const reply = (body,status=200,type="text/plain; charset=utf-8") =>
  new Response(body,{status,headers:{...jsonHeaders,"content-type":type}});
const formatPrice = n => (n/100).toFixed(2);
const validEmail = s => typeof s === "string" && s.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
function product(sku){ return own(PRODUCTS,sku) ? PRODUCTS[sku] : null; }
function ready(e) {
  return e.PAYMENTS_ENABLED === "true" && !e.PDF_UPLOAD_TOKEN && e.PRODAMUS_SECRET && e.PRODAMUS_SYS &&
    e.PAYMENTS_DB && e.PAID_PDFS && e.RESEND_API_KEY && e.PAYMENT_FROM;
}
async function db(e, sql, ...args){ return e.PAYMENTS_DB.prepare(sql).bind(...args); }
async function setup(e){ await (await db(e,SCHEMA)).run(); }
// Prodamus signs recursive key-sorted JSON with all scalars as strings and slashes escaped.
function canonical(x) {
  if(Array.isArray(x)) return x.map(canonical);
  if(x && typeof x === "object"){
    const out=Object.create(null);
    for(const k of Object.keys(x).sort()) out[k]=canonical(x[k]);
    return out;
  }
  if(x === null) return "";
  if(typeof x === "boolean") return x ? "1" : "";
  return String(x);
}
async function signature(data,secret){
  const key=await crypto.subtle.importKey("raw",encoder.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const bytes=await crypto.subtle.sign("HMAC",key,encoder.encode(JSON.stringify(canonical(data)).replace(/\//g,"\\/")));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
async function verify(data,received,secret){
  if(typeof received!=="string"||! /^[a-f0-9]{64}$/i.test(received)) return false;
  const expected=await signature(data,secret);
  let diff=0; for(let i=0;i<64;i++) diff|=expected.charCodeAt(i)^received.toLowerCase().charCodeAt(i);
  return diff===0;
}
// Strict parser for PHP-style form keys: products[0][name], submit[...].
function parseForm(raw){
  const root=Object.create(null);
  for(const [name,v] of new URLSearchParams(raw)){
    if(!/^[A-Za-z0-9_-]+(?:\[[A-Za-z0-9_-]+\]){0,8}$/.test(name)) throw Error("invalid key");
    const keys=name.match(/[A-Za-z0-9_-]+/g); let ptr=root;
    for(let i=0;i<keys.length;i++){
      const k=keys[i];
      if(["__proto__","constructor","prototype"].includes(k)) throw Error("invalid key");
      if(i===keys.length-1){
        if(own(ptr,k)) throw Error("duplicate key");
        ptr[k]=v;
      }else{
        const array=/^(0|[1-9][0-9]*)$/.test(keys[i+1]);
        if(array && Number(keys[i+1])>100) throw Error("invalid index");
        if(!own(ptr,k)) ptr[k]=array?[]:Object.create(null);
        if(!ptr[k]||typeof ptr[k]!=="object"||Array.isArray(ptr[k])!==array) throw Error("invalid structure");
        ptr=ptr[k];
      }
    }
  }
  return root;
}
function flatten(data,params=new URLSearchParams(),prefix=""){
  for(const [key,val] of Object.entries(data)){
    const k=prefix?prefix+"["+key+"]":key;
    if(val&&typeof val==="object") flatten(val,params,k);
    else params.append(k,String(val));
  }
  return params;
}
function money(s) {
  if(typeof s!=="string" || !/^\d{1,9}(?:\.\d{1,2})?$/.test(s)) return NaN;
  const [whole,fraction=""]=s.split(".");
  return Number(whole)*100+Number(fraction.padEnd(2,"0"));
}
function escapeHTML(s){ return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function page(title,body){
  return reply(`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHTML(title)} — Практика ИИ</title><style>body{font:16px/1.6 system-ui,sans-serif;background:#f6f7f5;color:#18251e;margin:0}main{max-width:560px;margin:10vh auto;padding:24px}article{background:white;border:1px solid #dfe5df;border-radius:20px;padding:28px}h1{font-size:30px;line-height:1.15}button{background:#16643b;color:white;border:0;border-radius:12px;padding:15px 20px;font:bold 16px system-ui;cursor:pointer;width:100%}a{color:#16643b}label{display:block;margin:20px 0}small{color:#58665c}</style><main><p><a href="/courses#courses">← Практика ИИ</a></p><article><h1>${escapeHTML(title)}</h1>${body}</article></main></html>`,200,"text/html; charset=utf-8");
}
async function checkout(e,request,sku) {
  const p=product(sku); if(!p) return reply("Unknown product",404);
  if(!ready(e)) return reply("Продажи пока недоступны",503);
  // An unavailable guide must never disable the other products.
  if(!await validAsset(e,p)) return reply("Продажи пока недоступны",503);
  await setup(e);
  const id=crypto.randomUUID();
  await (await db(e,"INSERT INTO prodamus_orders (id,sku,kopecks,created_at) VALUES (?,?,?,?)",id,sku,p.kopecks,Date.now())).run();
  const origin=new URL(request.url).origin;
  const data={do:"pay",sys:e.PRODAMUS_SYS,order_id:id,
    products:[{name:p.title,price:formatPrice(p.kopecks),quantity:"1",sku}],
    urlReturn:origin+"/api/prodamus?mode=return",
    urlSuccess:origin+"/api/prodamus?mode=success"};
  data.signature=await signature(data,e.PRODAMUS_SECRET);
  return new Response(null,{status:303,headers:{...jsonHeaders,location:FORM+"?"+flatten(data).toString()}});
}
function base64(buffer){
  let binary=""; const bytes=new Uint8Array(buffer);
  for(let i=0;i<bytes.length;i+=16384) binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}
async function fulfill(e,request){
  if(!ready(e)) return reply("Unavailable",503);
  if(!request.headers.get("Sign")) return reply("Missing signature",401);
  const type=(request.headers.get("content-type")||"").split(";")[0].trim();
  if(!["application/x-www-form-urlencoded","application/json"].includes(type)) return reply("Unsupported content type",415);
  if(Number(request.headers.get("content-length"))>100000) return reply("Too large",413);
  const raw=await request.text(); if(raw.length>100000) return reply("Too large",413);
  let payload; try{ payload=type==="application/json"?JSON.parse(raw):parseForm(raw); }catch{return reply("Invalid payload",400)}
  if(!payload||typeof payload!=="object"||Array.isArray(payload)) return reply("Invalid payload",400);
  const signed=own(payload,"submit")?payload.submit:payload;
  if(!signed||typeof signed!=="object"||Array.isArray(signed)||
    !await verify(signed,request.headers.get("Sign"),e.PRODAMUS_SECRET)) return reply("Invalid signature",401);
  // Never rely on a redirect, unsigned top-level fields, or user-supplied prices.
  if(signed.payment_status!=="success") return reply("success");
  if(signed.demo==="1"||signed.is_demo==="1"||signed.test==="1") return reply("Demo payment",400);
  if(typeof signed.order_num!=="string"||! /^[a-f0-9-]{36}$/.test(signed.order_num)) return reply("Unknown order",404);
  if(typeof signed.order_id!=="string"||! /^[A-Za-z0-9_-]{1,100}$/.test(signed.order_id)) return reply("Invalid provider order",400);
  if(String(signed.currency).toLowerCase()!=="rub") return reply("Invalid currency",400);
  if(!validEmail(signed.customer_email)) return reply("Missing customer email",400);
  if(signed.domain && !["praktika-ii.payform.ru",FORM,FORM.slice(0,-1)].includes(String(signed.domain))) return reply("Wrong merchant",400);
  const id=signed.order_num, pid=signed.order_id, email=signed.customer_email.trim().toLowerCase();
  await setup(e);
  let row=await (await db(e,"SELECT * FROM prodamus_orders WHERE id=?",id)).first();
  if(!row) return reply("Unknown order",404);
  const p=product(row.sku);
  const items=signed.products;
  if(!p || money(signed.sum)!==row.kopecks || !Array.isArray(items) || items.length!==1 ||
      items[0]?.name!==p.title || money(items[0]?.price)!==row.kopecks ||
      String(items[0]?.quantity)!=="1" || money(items[0]?.sum)!==row.kopecks) return reply("Order mismatch",400);
  if(row.provider_id && (row.provider_id!==pid||row.email!==email)) return reply("Payment mismatch",409);
  if(row.sent_at) return reply("success");
  const now=Date.now();
  // Persist verified payment before delivery; provider transaction IDs cannot be reused.
  try{
    await (await db(e,"UPDATE prodamus_orders SET provider_id=?,email=?,paid_at=COALESCE(paid_at,?) WHERE id=? AND (provider_id IS NULL OR (provider_id=? AND email=?))",pid,email,now,id,pid,email)).run();
  }catch{return reply("Payment conflict",409)}
  row=await (await db(e,"SELECT * FROM prodamus_orders WHERE id=?",id)).first();
  if(row.provider_id!==pid||row.email!==email) return reply("Payment mismatch",409);
  if(row.sent_at) return reply("success");
  // Resend's idempotency window is 24h. Do not retry an uncertain delivery after 23h.
  if(row.attempt_at && now-row.attempt_at>=23*3600000) return reply("Manual reconciliation required",503);
  const attachment=await validAsset(e,p);
  if(!attachment) return reply("Asset unavailable",503);
  await (await db(e,"UPDATE prodamus_orders SET attempt_at=COALESCE(attempt_at,?) WHERE id=? AND sent_at IS NULL",now,id)).run();
  const send=await fetch("https://api.resend.com/emails",{method:"POST",
    headers:{"Authorization":"Bearer "+e.RESEND_API_KEY,"Content-Type":"application/json","Idempotency-Key":"prodamus/"+id},
    body:JSON.stringify({from:e.PAYMENT_FROM,to:[email],subject:"Практика ИИ — ваш PDF: "+p.title,
      text:"Спасибо за покупку! Ваш материал «"+p.title+"» приложен к письму в формате PDF. Номер заказа: "+id+".",
      attachments:[{filename:p.file,content:base64(attachment)}]})});
  if(!send.ok) return reply("Delivery temporarily unavailable",503);
  const result=await send.json();
  if(!result.id) return reply("Delivery result unknown",503);
  await (await db(e,"UPDATE prodamus_orders SET sent_at=COALESCE(sent_at,?),message_id=COALESCE(message_id,?) WHERE id=?",Date.now(),result.id,id)).run();
  return reply("success");
}
async function sha256(bytes){
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function hasMarker(e,p){
  return await e.PAID_PDFS.get("verified:"+p.file)===p.sha256;
}
async function validAsset(e,p){
  if(!await hasMarker(e,p)) return null;
  const bytes=await e.PAID_PDFS.get(p.file,"arrayBuffer");
  if(!bytes || bytes.byteLength!==p.size || await sha256(bytes)!==p.sha256) return null;
  return bytes;
}
async function verifyUploadToken(input,secret){
  if(typeof input!=="string"||input.length>256) return false;
  const a=await sha256(encoder.encode(input));
  const b=await sha256(encoder.encode(secret));
  let diff=0; for(let i=0;i<64;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
// Temporary setup only. Requires a separate secret; no downloads or public asset links.
async function uploadPDF(e,request,url){
  if(e.PAYMENTS_ENABLED==="true"||typeof e.PDF_UPLOAD_TOKEN!=="string"||e.PDF_UPLOAD_TOKEN.length<24||!e.PAID_PDFS) return reply("Not found",404);
  if(request.method==="GET")return page("Загрузка платных PDF",`<p>Для владельца сайта. Оплата отключена во время настройки.</p><form method="post" enctype="multipart/form-data" action="/api/prodamus?mode=upload"><label>Код загрузки <input type="password" name="token" required autocomplete="off"></label><label>Продукт <select name="sku">${Object.entries(PRODUCTS).map(([sku,p])=>`<option value="${escapeHTML(sku)}">${escapeHTML(p.title)}</option>`).join("")}</select></label><label>PDF <input type="file" name="pdf" accept="application/pdf,.pdf" required></label><button>Загрузить PDF</button></form>`);
  if(request.method!=="POST") return reply("Method not allowed",405);
  if(request.headers.get("origin")!==url.origin) return reply("Invalid origin",403);
  const length=Number(request.headers.get("content-length"));
  if(!length||length>4*1024*1024) return reply("Invalid size",413);
  const f=await request.formData();
  if(!await verifyUploadToken(f.get("token"),e.PDF_UPLOAD_TOKEN))return reply("Неверный код загрузки",403);
  const p=product(f.get("sku")),file=f.get("pdf");
  if(!p||!file||typeof file.arrayBuffer!=="function"||file.size!==p.size)return reply("Выбран не тот PDF или файл изменился",400);
  const bytes=await file.arrayBuffer();
  if(await sha256(bytes)!==p.sha256)return reply("Файл не совпадает с утверждённым PDF",400);
  if(await validAsset(e,p))return page("Файл уже загружен","<p>Материал сохранён.</p><a href='/api/prodamus?mode=upload'>Назад</a>");
  await e.PAID_PDFS.put(p.file,bytes);
  await e.PAID_PDFS.put("verified:"+p.file,p.sha256);
  return page("PDF сохранён","<p>Файл загружен в закрытое хранилище.</p><a href='/api/prodamus?mode=upload'>Загрузить ещё один PDF</a>");
}
function catalogScript(available){
  const items=available.map(([sku,p])=>({sku,title:p.title,price:(p.kopecks/100).toLocaleString('ru-RU'),guide:!!p.guide,desc:p.desc||''}));
  return `(()=>{const items=${JSON.stringify(items)};const patch=()=>{for(const {sku,title,price,guide} of items){if(guide)continue;const a=[...document.querySelectorAll('a')].find(x=>x.getAttribute('aria-label')==='Оставить заявку: '+title);if(!a)continue;const b=a.cloneNode(true);b.href='/api/prodamus?product='+encodeURIComponent(sku);b.setAttribute('aria-label','Купить: '+title+' — '+price+' ₽');b.title='Купить PDF за '+price+' ₽';const label=a.parentElement?.querySelector('.price-label');if(label)label.textContent='КУПИТЬ PDF';a.replaceWith(b)}const section=document.getElementById('courses');const guides=items.filter(x=>x.guide);if(!section||!guides.length||document.getElementById('pdf-guides'))return;const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};const wrap=el('div');wrap.id='pdf-guides';wrap.style.marginTop='48px';const heading=el('div','courses-heading');heading.append(el('h2','','PDF-самоучители'),el('p','','Самостоятельное обучение: 16 страниц, 10 уроков, 16 шаблонов запросов. PDF приходит на email после оплаты.'));wrap.append(heading);const grid=el('div','course-grid');for(const {sku,title,price,desc} of guides){const card=el('article','course-card');const top=el('div','course-top');top.append(el('span','course-tag','PDF • САМОСТОЯТЕЛЬНО'));card.append(top,el('h3','',title.replace(' — PDF-самоучитель','')),el('p','course-desc',desc));const inc=el('div','course-includes');for(const t of ['Практические упражнения','Готовые запросы и примеры','План занятий на 7 дней'])inc.append(el('span','','✓ '+t));card.append(inc);const bottom=el('div','course-bottom'),sum=el('div');sum.append(el('span','price-label','КУПИТЬ PDF'),el('strong','',price+' ₽'));const a=el('a','','↗');a.href='/api/prodamus?product='+encodeURIComponent(sku);a.setAttribute('aria-label','Купить: '+title+' — '+price+' ₽');a.title='Купить PDF за '+price+' ₽';bottom.append(sum,a);card.append(bottom);grid.append(card)}wrap.append(grid);section.append(wrap)};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',patch);patch();const observer=new MutationObserver(patch);observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),15000)})();`;
}
export async function onRequest({request,env}){
  const url=new URL(request.url),mode=url.searchParams.get("mode");
  try{
    if(mode==="upload")return await uploadPDF(env,request,url);
    if(request.method==="GET"&&mode==="catalog"){
      const available=[];
      if(ready(env)){for(const [sku,p] of Object.entries(PRODUCTS)){if(await hasMarker(env,p)) available.push([sku,p]);}}
      return reply(available.length?catalogScript(available):"",200,"application/javascript; charset=utf-8");
    }
    if(request.method==="GET"&&mode==="success")return page("Спасибо за покупку!","<p>Если платёж подтверждён Продамусом, PDF поступит на почту, которую вы указали при оплате. Проверьте также папку «Спам».</p><p><a href='/courses#courses'>Вернуться к курсам</a></p>");
    if(request.method==="GET"&&mode==="return")return page("Оплата не завершена","<p>Если нужно, выберите продукт заново. Если деньги списались, дождитесь подтверждения.</p><a href='/courses#courses'>Назад к курсам</a>");
    if(request.method==="GET"){
      const sku=url.searchParams.get("product"),p=product(sku);
      if(!p)return reply("Not found",404);
      if(!ready(env)||!await validAsset(env,p))return reply("Продажи пока недоступны",503);
      return page(p.title,`<p>Электронный PDF • ${p.kopecks/100} ₽</p><p>После подтверждённой оплаты материал поступит на email, указанный на защищённой странице Продамус.</p><form method="post" action="/api/prodamus?mode=checkout"><input name="sku" type="hidden" value="${escapeHTML(sku)}"><label><input required name="consent" value="yes" type="checkbox"> Я ознакомился с <a href="/oferta.html" target="_blank" rel="noopener">офертой</a> и <a href="/privacy.html" target="_blank" rel="noopener">политикой обработки данных</a>.</label><button>Перейти к оплате — ${p.kopecks/100} ₽</button></form><small>Платёжные данные вводятся только на странице Продамус.</small>`);
    }
    if(request.method==="POST"&&mode==="checkout"){
      if(request.headers.get("origin")!==url.origin) return reply("Invalid origin",403);
      const f=await request.formData();
      if(f.get("consent")!=="yes")return reply("Необходимо согласие",400);
      return await checkout(env,request,f.get("sku"));
    }
    if(request.method==="POST"&&mode==="webhook") return await fulfill(env,request);
    return reply("Method not allowed",405);
  }catch(e){ console.error("Payment integration error",e?.name||"Error"); return reply("Temporarily unavailable",503); }
}
