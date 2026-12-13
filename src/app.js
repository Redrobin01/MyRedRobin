/* ---------- My Red Robin – the parents' app (started as Red Robin Swaps) (24-Nov-2026) ----------
   The screens come from the Rocker's Portal tab (portal.js, unchanged). This file supplies what the Rocker would:
   the family's data (from the bridge script that runs as Carla), the login by email (remembered on the phone),
   "remember me" on this phone, and the add-to-home-screen help. Swaps are a DEMO for now: nothing is saved. */

/* ----- small helpers the portal screens use (same as in the Rocker) ----- */
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const $ = (s, el=document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const num = v => { const n = parseFloat(String(v ?? "").replace(/[£,\s]/g,"")); return isFinite(n) ? n : 0; };
function isoDate(v){ const s = String(v||"").trim(); let m;
  if((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return new Date(+m[1], +m[2]-1, +m[3]);
  if((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return new Date(+m[3], +m[2]-1, +m[1]);
  return null; }
function toIso(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
const isAdultClass = c => /^adult/i.test(String((c||{}).Group||""));
const isWorkshop = c => /^workshop/i.test(String((c||{}).Type||""));
function shortDay(d){ const s = String(d||"").trim(); return /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*day$/i.test(s) ? s.slice(0,3) : s; }
function classLabel(c){ if(!c) return ""; return [shortDay(c.Day), c.Time].filter(x=>String(x||"").trim()).join(" "); }
function classById(id){ return S.classes.find(c=>c.ClassID===id); }
function capOf(cid){ const c = classById(cid), n = num(c && c.Capacity) || num(c && c.Max); return n>0 ? n : 0; } /* bridge v12 sends each class's Max (students + 3 up to 17; adults 16) */
function termDates(){ return APP.data && APP.data.termEnd ? {End: APP.data.termEnd} : null; }
function isPhone(){ return window.matchMedia("(max-width:600px)").matches; }
function openDialog(html){ const m = $("#modal"), layer = document.createElement("div"); layer.className = "overlay";
  layer.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
  layer.addEventListener("click", e=>{ if(e.target===layer) closeDialog(); }); m.appendChild(layer);
  const f = layer.querySelector("button.primary, button"); f && f.focus({preventScroll:true}); }
function closeDialog(){ const l = $("#modal").lastElementChild; if(l) l.remove(); if(APP.pend && !$("#modal").children.length){ const d = APP.pend; APP.pend = null; freshData(d, true); } }
function closeAllDialogs(){ $("#modal").innerHTML = ""; }
function toast(t){ document.querySelectorAll(".toast").forEach(x=>x.remove());
  const d = document.createElement("div"); d.className = "banner info toast"; d.setAttribute("role","status");
  d.style.cssText = "position:fixed;bottom:calc(16px + env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);z-index:60;box-shadow:0 8px 24px rgba(0,0,0,.2)";
  d.textContent = t; document.body.appendChild(d); setTimeout(()=>d.remove(), 3200); }
function render(){ $("#main").innerHTML = viewPortal() + (APP.stale && APP.state==="in" ? `<div class="rrupd" role="status">Checking for the latest spaces…</div>` : ""); }

let S = { classes:[], settings:{}, term:"", parent:true, byRef:new Map(), enrol:[] };
const APP = { data:null, state:"start", msg:"", installEvt:null };
/* TEST VERSION (08-Dec-2026): the copy at /test/ keeps its sign-ins under its own names, so trying it can't sign anyone
   out of the normal app on the same phone or mix up what each remembers. */
const PFX = CONFIG.test ? "rrtest-" : "rrswaps-";
const STORE = PFX+"code";
const store = { get(){ try{ return localStorage.getItem(STORE)||""; }catch(e){ return ""; } },
  set(v){ try{ v ? localStorage.setItem(STORE, v) : localStorage.removeItem(STORE); }catch(e){} } };

/* ONE-TIME MEANS ONE-TIME (Chris, 03-Dec-2026 11:12): once an email has been confirmed with a code on this phone, its link code
   is kept here – even after Log out – so typing that email again signs straight back in with no new code. */
const TRUST = PFX+"trusted";
const trusted = { get(email){ try{ return (JSON.parse(localStorage.getItem(TRUST)||"{}")||{})[email]||""; }catch(e){ return ""; } },
  set(email, code){ try{ const o = JSON.parse(localStorage.getItem(TRUST)||"{}")||{}; o[email] = code; localStorage.setItem(TRUST, JSON.stringify(o)); }catch(e){} },
  drop(email){ try{ const o = JSON.parse(localStorage.getItem(TRUST)||"{}")||{}; delete o[email]; localStorage.setItem(TRUST, JSON.stringify(o)); }catch(e){} } };
/* ----- talking to the bridge ----- */
async function api1(params){
  const u = new URL(CONFIG.api); Object.entries(params).forEach(([k,v])=>u.searchParams.set(k, v));
  const ctl = new AbortController(), t = setTimeout(()=>ctl.abort(), 45000); /* was 25 s (30-Nov): a slow first load could time out */
  try{ const r = await fetch(u, {signal:ctl.signal, redirect:"follow"}); if(!r.ok) throw new Error("HTTP "+r.status); return await r.json(); }
  finally{ clearTimeout(t); }
}
async function api(params){ /* reading a family is safe to try twice; a change is never sent twice */
  try{ return await api1(params); }
  catch(e){ if(params.action!=="family") throw e; await new Promise(r=>setTimeout(r, 1500)); return await api1(params); }
}
/* FASTER LOGIN (Chris, 30-Nov): the family's last answer is kept on their phone, shown straight away next time, and
   replaced as soon as the fresh one arrives. Swaps are always checked again by the bridge when saved, so old numbers can't
   overbook a class. Cleared on Log out. */
const SNAP = PFX+"snap";
const snap = { get(code){ try{ const o = JSON.parse(localStorage.getItem(SNAP)||"null"); return o && o.code===code && Date.now()-o.at < 14*864e5 ? o.d : null; }catch(e){ return null; } },
  set(d){ try{ localStorage.setItem(SNAP, JSON.stringify({code:d.code, at:Date.now(), d})); }catch(e){} },
  clear(){ try{ localStorage.removeItem(SNAP); }catch(e){} } };
function useData(d){
  d.family.kids.forEach(k=>{ if(!k.terms) k.terms = [d.term]; }); /* bridge v1 doesn't send the student's terms: this term only */
  APP.data = d; S.classes = d.classes; S.settings = {CurrentTerm:d.term}; S.term = d.term;
  PT = null; ptInit(); APP.state = "in";
  if(APP.viewAs){ APP.ask = false; return; } /* Carla viewing as a family: nothing about them is remembered on this phone */
  if(!APP.asked){ APP.ask = wantInstall(); APP.asked = true; } /* once per visit */
  store.set(d.code); if(!APP.stale) snap.set(d);
  /* NO PERSONAL LINKS (Chris, 30-Nov 12:36): families log in with their email once and the phone remembers them.
     The code is only a remembered login: it goes in the address only on iPhones/iPads, where "Add to Home Screen" needs it,
     and a code in the address is only accepted inside the home-screen app – a copied or forwarded link just shows the login. */
  const u = new URL(location.href), want = phoneKind()==="ios" ? d.code : null;
  if((u.searchParams.get("c")||null)!==want){ want ? u.searchParams.set("c", want) : u.searchParams.delete("c"); history.replaceState(null, "", u); }
  personalManifest(d.code);
}
/* Home-screen icon opens logged in (Chris, 28-Nov: a tester on the home screen had to type her email again).
   The manifest had no start_url, so a phone could save the address from BEFORE login (no ?c=). On iPhones the home-screen
   app can't see Safari's saved login, so it needs the code in its address. After login we point the page at a manifest made
   on the spot whose start_url carries their code (all addresses absolute; same id, so it's the same app). iPhone/iPad only –
   on Android the installed app shares Chrome's saved login, and Chrome's install button is left exactly as it was. */
const MANIFEST0 = (document.querySelector('link[rel="manifest"]')||{}).href || "";
function personalManifest(code){
  const link = document.querySelector('link[rel="manifest"]'); if(!link || phoneKind()!=="ios") return;
  if(!code){ if(MANIFEST0) link.href = MANIFEST0; return; }
  const base = new URL("./", location.href).href, start = new URL(base); start.searchParams.set("c", code);
  const m = { name:"My Red Robin", short_name:"My Red Robin", description:"Red Robin Art Academy for families: swap your classes.",
    id: base, scope: base, start_url: start.href, display:"standalone", orientation:"portrait", background_color:"#ffffff", theme_color:"#c0353b",
    icons:[{src:base+"icons/icon-192.png", sizes:"192x192", type:"image/png"}, {src:base+"icons/icon-512.png", sizes:"512x512", type:"image/png"},
           {src:base+"icons/maskable-512.png", sizes:"512x512", type:"image/png", purpose:"maskable"}] };
  link.href = "data:application/manifest+json;charset=utf-8," + encodeURIComponent(JSON.stringify(m));
}
async function loadByCode(code, email){ /* email: signing back in with a code remembered for that email (TRUST) */
  const old = APP.state!=="in" && snap.get(code);
  if(APP.state==="in" && APP.data) APP.stale = true; /* coming back to the app: refresh quietly behind the screen */
  else if(old){ try{ APP.stale = true; useData(old); render(); }catch(e){ console.error(e); APP.stale = false; APP.data = null; } }
  if(!APP.stale){ APP.state = "loading"; render(); }
  let d; const gen = APP.gen||0;
  try{ d = await api({action:"family", code}); }
  catch(e){ if(APP.stale){ APP.stale = false; render(); toast("Couldn't get the latest spaces – please check your internet."); return; }
    APP.state = "out"; APP.msg = "Couldn't connect. Please check your internet and try again."; APP.retry = code; render(); return; }
  if((APP.gen||0)!==gen) return; /* a swap was saved meanwhile – that answer is newer */
  const wasStale = APP.stale; APP.stale = false;
  if(d.ok){ try{ freshData(d, wasStale); return; }
    catch(e){ console.error(e); forget(); APP.state = "out"; APP.msg = "Sorry – something went wrong showing your classes. Please tell Carla."; render(); return; } }
  if(APP.viewAs){ adminBack(d.error==="admin" ? "" : "That family couldn't be opened just now. Please try again."); if(d.error==="admin") adminSignedOut(); return; }
  if(email){ trusted.drop(email); forget(); APP.state = "out"; APP.msg = ""; render(); loginByEmail(email); return; } /* the remembered code no longer works: ask for an emailed code as normal */
  forget(); APP.state = "out"; APP.msg = d.error==="badcode" ? "That link isn't working any more. Please type your email instead." : "Something went wrong. Please type your email to log in.";
  render();
}
/* fresh data in: keep the child they were looking at; if a pop-up is open, wait until it closes */
function freshData(d, keep){
  if(keep && $("#modal").children.length){ APP.pend = d; render(); return; }
  const at = keep && PT ? {fam:PT.fam, sid:PT.sid} : null;
  useData(d);
  if(at && PT){ if(PT.fams.some(f=>f.key===at.fam)) PT.fam = at.fam; if(at.sid) PT.sid = at.sid; }
  render();
}
async function loginByEmail(email){
  if(APP.loginBusy) return; APP.loginBusy = true; /* 0.20.3: a second tap (or Enter + tap) while logging in is ignored */
  try{ return await loginByEmail1(email); } finally{ APP.loginBusy = false; }
}
async function loginByEmail1(email){
  const b = $("#pt-go"); if(b){ b.disabled = true; b.textContent = "Logging in…"; }
  const known = trusted.get(ptEmailNorm(email)); if(known){ APP.msg = ""; loadByCode(known, ptEmailNorm(email)); return; } /* confirmed on this phone before: no code needed */
  let d;
  try{ d = await api(Object.assign({action:"family", email:ptEmailNorm(email)}, devKey.get(ptEmailNorm(email)) ? {dev:devKey.get(ptEmailNorm(email))} : {})); }catch(e){ d = null; }
  if(!d) APP.msg = "Couldn't connect. Please check your internet and try again.";
  else if(d.ok && d.adm){ APP.msg = ""; adminIn(d); return; } /* v25: Carla on her own device – no code */
  else if(d.ok){ try{ PT && (PT._err = ""); useData(d); render(); window.scrollTo(0,0); return; }
    catch(e){ console.error(e); forget(); APP.msg = "Sorry – something went wrong showing your classes. Please tell Carla."; } }
  else if(d.error==="code"){ APP.state = "otp"; APP.otpTo = d.to || ptEmailNorm(email); APP.otpMsg = ""; APP.otpAdmin = !!d.admin; APP.otpWait = Date.now() + 30000; render(); resendWait(); const o = $("#rr-otp"); if(o) o.focus(); return; } /* v18: a code was emailed */
  else {
    APP.msg = d.error==="busy" ? "Too many tries just now. Please wait a few minutes and try again."
      : d.error==="codelimit" ? "Too many codes asked for. Please wait an hour and try again, or contact Carla."
      : d.error==="server" ? "Sorry – something went wrong on our side. Please try again in a minute."
      : `We can't find <b>${esc(ptEmailNorm(email))}</b>. Please use the email address you gave on the Google registration form, or contact Carla.`; }
  APP.state = "out"; render(); const i = $("#pt-q"); if(i) i.focus();
  if(d && !d.ok && (d.error==="notfound" || !d.error)) formNeeded(email); /* 03-Dec 10:58: not found = usually no Google registration form yet */
}
function formNeeded(email){ /* pop-up when the email isn't on a registration form (Chris, 03-Dec-2026 10:58) */
  ptDialog(`<h2>Registration form needed</h2>
    <p>Please fill out the <b>Google registration form</b> (link provided in welcome email) to access this app.</p>
    <p>Then sign in here with the same email address you put on the form. Carla may need a day or so to add you.</p>
    <p class="small muted">Already filled it in? Check you're using the email address you gave on the form (<b>${esc(ptEmailNorm(email))}</b> isn't on it), or contact Carla.</p>
    <div class="ptfoot"><button type="button" class="btn primary" data-close>OK</button></div>`);
}
/* ----- ONE-TIME EMAIL CODE (bridge v18, 03-Dec-2026): after the email, type the 6-digit code that was emailed -----
   Only the first time on each phone: after that the saved link code signs them in, as before. */
function otpScreen(){
  return `<div class="ptlogin rrotp">${ptLogo()}<h3>Check your email</h3>
    <p class="small muted rrotpto">We've sent a 6-digit code to <b>${esc(APP.otpTo||"")}</b>. It can take a minute to arrive – if it's not there, check your spam folder.</p>
    <label class="ptlbl" for="rr-otp">Your code</label>
    <div class="ptsearch"><input id="rr-otp" class="ptsel rrotpin" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="123 456" value=""></div>
    ${APP.otpMsg?`<p class="ptnone">${APP.otpMsg}</p>`:""}
    ${APP.otpAdmin?`<label class="rrkeep"><input type="checkbox" id="rr-keep"${APP.keep?" checked":""}> This is my own device – keep me signed in and don't ask for a code again</label>`:""}
    <button type="button" id="rr-otpgo" class="btn primary ptbig" data-rr="otpgo" disabled>Sign in</button>
    <div class="rrotplinks"><button type="button" class="ptlink" data-rr="otpresend">Send a new code</button><button type="button" class="ptlink" data-rr="otpback">Use a different email</button></div>
    <p class="rrver">Version ${esc(CONFIG.version)}</p></div>`;
}
const otpDigits = v=>String(v||"").replace(/\D/g,"");
async function verifyOtp(){
  const i = $("#rr-otp"), otp = otpDigits(i && i.value); if(otp.length!==6 || APP.otpBusy) return;
  APP.otpBusy = true; const b = $("#rr-otpgo"); if(b){ b.disabled = true; b.textContent = "Signing in…"; }
  const k = $("#rr-keep"); APP.keep = !!(k && k.checked);
  let d; try{ d = await api1({action:"verify", email:APP.otpTo, otp, remember:APP.keep?"1":""}); }catch(e){ d = null; }
  APP.otpBusy = false;
  if(d && d.ok && d.adm){ if(d.dev) devKey.set(APP.otpTo, d.dev); APP.otpTo = ""; APP.otpAdmin = false; adminIn(d); return; } /* Carla: view as any parent */
  if(d && d.ok){ try{ PT && (PT._err = ""); if(d.code) trusted.set(APP.otpTo, d.code); APP.otpTo = ""; useData(d); render(); window.scrollTo(0,0); return; }
    catch(e){ console.error(e); forget(); APP.state = "out"; APP.msg = "Sorry – something went wrong showing your classes. Please tell Carla."; render(); return; } }
  APP.otpMsg = !d ? "Couldn't connect. Please check your internet and try again."
    : d.error==="wrongcode" ? "That code isn't right. Please check it and try again."
    : d.error==="expired" ? "That code has run out. Tap <b>Send a new code</b>."
    : d.error==="busy" ? "Too many tries just now. Please wait a few minutes and try again."
    : "Something went wrong. Please try again.";
  render(); const o = $("#rr-otp"); if(o) o.focus();
}
/* 0.20.3 (13-Dec-2026): one tap at a time – "Send a new code" is greyed out while sending and for 30 s after, and the
   bridge (v30) re-sends the SAME code while it's still valid, so any of the emails works. */
function resendWait(){ const b = document.querySelector('[data-rr="otpresend"]'); if(!b) return;
  const left = Math.ceil(((APP.otpWait||0) - Date.now())/1000); b.disabled = APP.otpSending || left > 0;
  b.textContent = APP.otpSending ? "Sending…" : left > 0 ? `Send again (${left}s)` : "Send a new code"; }
setInterval(resendWait, 1000);
async function resendOtp(){
  if(APP.otpSending || (APP.otpWait||0) > Date.now()) return;
  APP.otpSending = true; APP.otpMsg = "Sending…"; render(); resendWait();
  let d; try{ d = await api1({action:"family", email:APP.otpTo}); }catch(e){ d = null; }
  APP.otpSending = false; APP.otpWait = Date.now() + 30000;
  APP.otpMsg = !d ? "Couldn't connect. Please check your internet and try again."
    : d.error==="code" ? ((APP.otpAdmin = !!d.admin), d.again ? "We sent a code less than a minute ago – please check your email (and spam)." : (d.same ? "We've sent your code again – it's the same code as before, so any of the emails will work." : "A new code is on its way – please use the newest email."))
    : d.error==="codelimit" ? "Too many codes asked for. Please wait an hour and try again, or contact Carla."
    : "Something went wrong. Please try again.";
  render(); resendWait(); const o = $("#rr-otp"); if(o) o.focus();
}
document.addEventListener("input", ev=>{ if(!ev.target || ev.target.id!=="rr-otp") return; const b = $("#rr-otpgo"); if(b) b.disabled = otpDigits(ev.target.value).length!==6;
  if(otpDigits(ev.target.value).length===6 && ev.inputType!=="deleteContentBackward") verifyOtp(); }); /* pasted or autofilled: sign in straight away */
document.addEventListener("keydown", ev=>{ if(ev.key==="Enter" && ev.target && ev.target.id==="rr-otp"){ ev.preventDefault(); verifyOtp(); } });
function forget(){ store.set(""); snap.clear(); APP.stale = false; APP.pend = null; APP.data = null; PT = null; const u = new URL(location.href); u.searchParams.delete("c"); history.replaceState(null, "", u); personalManifest(""); }

/* ----- CARLA VIEWING AS A PARENT (bridge v22, Chris 08-Dec-2026) -----
   Carla signs in with her own email and the emailed code like anyone else. The bridge then gives this phone an admin key
   (12 hours, or 90 days with "Keep me signed in" – only then is it kept after the app is closed) and the list of parents.
   She types part of a parent's name, a child's name or an email, picks one, and sees the app exactly as that family does,
   with a strip at the top saying so. Her swaps are real; the bridge logs them as "Carla as …". Nothing about the family is
   remembered on her phone, and the parents list is only held while the app is open. */
const ADMK = PFX+"admin";
/* 09-Dec-2026 (bridge v25, Carla): a device where Carla ticked "Keep me signed in" keeps a device key, even after Sign out,
   so typing her email here again signs her straight in with no code. */
const DEVK = PFX+"admdev";
const devKey = { get(email){ try{ return (JSON.parse(localStorage.getItem(DEVK)||"{}")||{})[email]||""; }catch(e){ return ""; } },
  set(email, t){ try{ const o = JSON.parse(localStorage.getItem(DEVK)||"{}")||{}; o[email] = t; localStorage.setItem(DEVK, JSON.stringify(o)); }catch(e){} } };
const adminKey = { get(){ try{ return localStorage.getItem(ADMK) || sessionStorage.getItem(ADMK) || ""; }catch(e){ return ""; } },
  set(v, keep){ try{ localStorage.removeItem(ADMK); sessionStorage.removeItem(ADMK); if(v) (keep ? localStorage : sessionStorage).setItem(ADMK, v); }catch(e){} } };
function adminIn(d){ /* the emailed code was right and this is Carla */
  APP.adm = d.adm; adminKey.set(d.adm, d.remember); APP.parents = d.parents || []; APP.admMsg = ""; APP.admQ = "";
  forget(); APP.viewAs = ""; APP.state = "admin"; render(); window.scrollTo(0,0); const i = $("#rr-as"); if(i) i.focus();
}
async function adminResume(){
  APP.adm = adminKey.get(); APP.state = "loading"; render();
  let d; try{ d = await api({action:"parents", adm:APP.adm}); }catch(e){ d = null; }
  if(d && d.ok){ APP.parents = d.parents || []; APP.state = "admin"; APP.admMsg = ""; render(); return; }
  if(!d){ APP.state = "admin"; APP.parents = APP.parents || []; APP.admMsg = "Couldn't connect. Please check your internet and reload."; render(); return; }
  adminSignedOut();
}
function adminSignedOut(){ /* the admin key has run out or was refused: back to the normal login */
  adminKey.set(""); APP.adm = ""; APP.parents = null; APP.viewAs = ""; forget(); APP.state = "out";
  APP.msg = "Please sign in again with your email."; render();
}
async function adminLogout(){
  const t = APP.adm; closeAllDialogs(); adminKey.set(""); APP.adm = ""; APP.parents = null; APP.viewAs = ""; forget(); APP.state = "out"; APP.msg = ""; render();
  try{ await api1({action:"adminout", adm:t}); }catch(e){}
}
function adminBack(msg){ /* from a family back to the search box */
  APP.viewAs = ""; APP.data = null; PT = null; APP.stale = false; APP.pend = null; APP.state = "admin"; APP.admMsg = msg || "";
  render(); window.scrollTo(0,0); const i = $("#rr-as"); if(i){ i.focus(); i.select(); }
}
async function openAs(email){
  if(APP.admBusy) return; APP.admBusy = true;
  const pick = (APP.parents||[]).find(x=>x.email===email);
  APP.state = "loading"; render();
  let d; try{ d = await api({action:"family", as:email, adm:APP.adm}); }catch(e){ d = null; }
  APP.admBusy = false;
  if(d && d.ok){ try{ APP.viewAs = email; PT && (PT._err = ""); useData(d); render(); window.scrollTo(0,0); return; }
    catch(e){ console.error(e); APP.viewAs = ""; adminBack("Sorry – something went wrong showing that family."); return; } }
  if(d && d.error==="admin"){ adminSignedOut(); return; }
  adminBack(!d ? "Couldn't connect. Please check your internet and try again."
    : d.error==="notfound" ? `${esc(pick ? pick.label : email)} has no class place this term or next, so they can't sign in.`
    : "Something went wrong. Please try again.");
}
function adminMatches(q){
  const words = ptEmailNorm(q).split(/\s+/).filter(Boolean); if(!words.length) return [];
  return (APP.parents||[]).filter(x=>{ const hay = [x.label, x.parent, x.email].concat(x.kids||[]).join(" ").toLowerCase(); return words.every(w=>hay.includes(w)); });
}
function adminList(){
  const q = APP.admQ||"", hits = adminMatches(q), max = 12;
  if(!q.trim()) return `<p class="small muted rradmhint">${(APP.parents||[]).length} parents can sign in. Start typing to find one.</p>`;
  if(!hits.length) return `<p class="ptnone">Nobody matches “${esc(q)}”.</p>`;
  return `<div class="rradmlist" role="listbox">${hits.slice(0, max).map(x=>`<button type="button" class="rradmopt" role="option" data-rr="as|${esc(x.email)}">
      <span class="rradmname">${esc(x.parent || x.label)}${x.parent ? ` <span class="muted">· ${esc(x.label)}</span>` : ""}</span>
      <span class="rradmsub">${esc((x.kids||[]).join(", "))}</span><span class="rradmsub">${esc(x.email)}</span></button>`).join("")}</div>`
    + (hits.length > max ? `<p class="small muted rradmhint">${hits.length - max} more – keep typing to narrow it down.</p>` : "");
}
function adminScreen(){
  return `<div class="ptlogin rradm">${ptLogo()}<h3>View as a parent</h3>
    <p class="small muted" style="text-align:left;align-self:stretch;margin:0 0 10px">You'll see the app exactly as they do, and anything you do is saved for them (and logged as you).</p>
    <label class="ptlbl" for="rr-as">Parent, child or email</label>
    <div class="ptsearch"><input id="rr-as" class="ptsel" type="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Start typing…" value="${esc(APP.admQ||"")}"></div>
    ${APP.admMsg?`<p class="ptnone">${APP.admMsg}</p>`:""}
    <div id="rr-aslist" style="align-self:stretch">${adminList()}</div>
    <div class="rrotplinks"><span></span><button type="button" class="ptlink" data-rr="adminout">Sign out</button></div>
    <p class="rrver">Version ${esc(CONFIG.version)}</p></div>`;
}
document.addEventListener("input", ev=>{ if(!ev.target || ev.target.id!=="rr-as") return;
  APP.admQ = ev.target.value; if(APP.admMsg){ APP.admMsg = ""; const m = document.querySelector(".rradm .ptnone"); if(m) m.remove(); }
  const l = $("#rr-aslist"); if(l) l.innerHTML = adminList(); });
document.addEventListener("keydown", ev=>{ if(ev.key!=="Enter" || !ev.target || ev.target.id!=="rr-as") return; ev.preventDefault();
  const hits = adminMatches(APP.admQ||""); if(hits.length===1) openAs(hits[0].email); });

/* ----- the portal screens, fed from the bridge instead of the Rocker ----- */
function ptInit(){
  const d = APP.data || {family:{kids:[]}, swaps:[]};
  /* swaps last one term (Chris, 26-Nov 09:42): last term's banked (owed) swaps are cleared, so don't show them */
  d.swaps = (d.swaps||[]).filter(w=>!(w.status==="owed" && w.cur===false));
  PT = { fam:"me", sid:null, all:{}, seq:1, _more:false, _q:"", _err:"", swaps: d.swaps.map(w=>({...w})),
    fams: [{key:"me", label:d.family.label, adult:d.family.adult, test:d.family.test, kids:d.family.kids}] };
  APP.orig = d.swaps.map(w=>({...w}));
}
function ptSessions(cid){ return ((APP.data && APP.data.sessions[cid]) || []).slice(); }
function ptTermEnd(){ return (APP.data && APP.data.termEnd) || ""; }
function ptCount(cid, iso){ /* places on that date: the sheet's count (all families' swaps included), with this family's changes made here */
  const base = ((APP.data && APP.data.counts[cid]) || {})[iso] || 0;
  const part = list => list.reduce((n, w)=> n + (w.status==="booked" && w.to===cid && w.td===iso ? 1 : 0) - (w.from===cid && w.fd===iso ? 1 : 0), 0);
  return base - part(APP.orig || []) + part(PT.swaps);
}
function standalone(){ return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true; }
function phoneKind(){ const ua = navigator.userAgent || "";
  if(/iPhone|iPad|iPod/i.test(ua) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1)) return "ios";
  if(/Android/i.test(ua)) return "android"; return "computer"; }
function browserKind(){ /* which browser on the phone, so the home-screen steps match what they see (Chris, 25-Nov 09:46) */
  const ua = navigator.userAgent || "";
  if(/FBAN|FBAV|Instagram|Line\/|GSA\/|; wv\)|LinkedInApp|Snapchat/i.test(ua)) return "inapp";   /* a link opened inside another app */
  if(/CriOS/i.test(ua)) return "chrome";
  if(/FxiOS|Firefox/i.test(ua)) return "firefox";
  if(/EdgiOS|EdgA|Edg\//i.test(ua)) return "edge";
  if(/SamsungBrowser/i.test(ua)) return "samsung";
  return phoneKind()==="ios" ? "safari" : "chrome";
}
/* Straight after login, a screen of its own asking them to put the app on their home screen (Chris, 25-Nov 10:34).
   Simple rule (Chris, 25-Nov 19:52): opened from the home-screen icon → never; opened any other way on a phone → every visit,
   nothing remembered. "Not now" goes through to their children for this visit. Never on a computer (no home screen). */
function wantInstall(){ return !CONFIG.test && !standalone() && phoneKind()!=="computer"; } /* never on the test copy */
function installScreen(){
  return ptTop("Class swaps") + `<div class="ptbody rrask">
    <img src="icons/icon-192.png" alt="" width="96" height="96">
    <h2>Put My Red Robin on your home screen</h2>
    <p>Next time, just tap the robin – no need to find this link or log in again.</p>
    <button type="button" class="btn primary ptbig" data-rr="install">Show me how</button>
    <button type="button" class="ptlink rrnot" data-rr="noinstall">Not now</button></div>`;
}
function installHelp(){
  const k = phoneKind();
  const SHARE = `<svg class="rrico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>`;
  const LINES = `<svg class="rrico" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg>`;
  const DOTS = `<svg class="rrico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>`;
  const PLUS = `<svg class="rrico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>`;
  const step = (n, html) => `<li><span class="rrn">${n}</span><span>${html}</span></li>`;
  let body;
  const br = browserKind(), here = k==="ios" ? "Safari" : "Chrome";
  const ol = (...xs) => `<ol class="rrsteps">${xs.map((x,i)=>step(i+1, x)).join("")}</ol>`;
  if(br==="inapp" && k!=="computer") body = `<p>This page has opened inside another app. To add it to your home screen, first open it in <b>${here}</b>:</p>`
    + ol(`Tap the menu (${LINES}, ${DOTS} or ⋯) in a top or bottom corner.`, `Choose <b>Open in ${here}</b> (or Open in browser).`, `Then tap <b>Show me how</b> again.`);
  else if(k==="ios" && br==="chrome") body = ol(`Tap the <b>Share</b> button ${SHARE} at the top, next to the web address. (Or tap ⋯ at the bottom, then <b>Share</b>.)`,
      `Scroll down and tap <b>Add to Home Screen</b> ${PLUS}. (Can't see it? Tap <b>View More</b> first.)`, `Tap <b>Add</b>. Done!`);
  else if(k==="ios" && br!=="safari") body = ol(`Tap the <b>menu button</b> (${LINES} or ⋯) at the bottom of the screen, next to the web address.`, `Tap <b>Share</b> ${SHARE}.`,
      `Tap <b>Add to Home Screen</b> ${PLUS}, then <b>Add</b>.`) + `<p class="small muted">If you can't find it, open this page in <b>Safari</b> instead – it's easiest there.</p>`;
  else if(k==="ios") body = ol(`Tap the <b>menu button</b> ${LINES} at the bottom of the screen, next to the web address.`, `Tap <b>Share</b> ${SHARE}.`,
      `Scroll down and tap <b>Add to Home Screen</b> ${PLUS}. (Can't see it? Tap <b>View More</b> first.)`, `Tap <b>Add</b>. Done!`)
    + `<p class="small muted">If you can already see the Share button ${SHARE} at the bottom of the screen, just tap that and skip step 1.</p>`;
  else if(k==="android" && APP.installEvt) body = `<p>Tap the button and then <b>Install</b>.</p><button type="button" class="btn primary ptbig" data-rr="doinstall">Add to home screen</button>`;
  else if(k==="android" && br==="samsung") body = ol(`Tap the <b>menu button</b> ${LINES} at the bottom of the screen.`, `Tap <b>Add page to</b>, then <b>Home screen</b>.`, `Tap <b>Add</b>. Done!`);
  else if(k==="android" && br==="firefox") body = ol(`Tap the <b>menu button</b> ${DOTS} in the corner of the screen, next to the web address.`, `Tap <b>Add to Home screen</b> (or <b>Install</b>).`, `Tap <b>Add</b>. Done!`);
  else if(k==="android" && br==="edge") body = ol(`Tap the <b>menu button</b> ⋯ at the bottom of the screen.`, `Tap <b>Add to phone</b> (or <b>Add to Home screen</b>).`, `Tap <b>Add</b> or <b>Install</b>. Done!`);
  else if(k==="android") body = ol(`Tap the <b>menu button</b> ${DOTS} at the top of the screen, next to the web address.`, `Tap <b>Add to Home screen</b> (or <b>Install app</b>).`, `Tap <b>Add</b> or <b>Install</b>. Done!`);
  else body = APP.installEvt
    ? `<p>Click the button and then <b>Install</b>. You'll get a My Red Robin icon on your computer.</p><button type="button" class="btn primary ptbig" data-rr="doinstall">Install on this computer</button>`
    : `<p>In Chrome or Edge, click the install icon at the right of the address bar. In Safari: <b>File › Add to Dock</b>. Or simply bookmark this page.</p><p class="small muted">The easiest way is on your phone: open the link from the email there.</p>`;
  ptDialog(`<div class="rrhelp"><img src="icons/icon-192.png" alt="" width="64" height="64"><h2>Add to your home screen</h2>${body}
    <button type="button" class="btn ptbig" data-rr="helpdone">Close</button></div>`);
}

/* login screen: the Rocker's, plus the app's own messages, a loading state and the version */
const _ptLogin = ptLogin;
ptLogin = function(){
  if(PT) PT._err = APP.msg; else PT = {_q:"", _err:APP.msg};
  let html = _ptLogin();
  if(APP.retry) html = html.replace('<button type="button" id="pt-go"', `<button type="button" class="btn ptbig" data-rr="retry" style="margin-bottom:8px">Try again</button><button type="button" id="pt-go"`);
  return html.replace(/<\/div>\s*$/, `<p class="rrver">Version ${esc(CONFIG.version)}</p></div>`);
};
function viewPortal(){
  if(APP.state==="loading" || APP.state==="start") return `<div class="ptwrap"><div class="ptphone"><div class="ptlogin rrload">${ptLogo()}<h3>Red Robin Art Academy</h3><p class="small muted">Loading your classes…</p><div class="rrspin" aria-hidden="true"></div></div></div></div>`;
  let screen = !APP.data ? (APP.state==="otp" ? otpScreen() : APP.state==="admin" ? adminScreen() : ptLogin()) : APP.ask ? installScreen() : !PT.sid ? ptChildren() : ptStudent();
  if(APP.data){
    const top = (CONFIG.demo ? `<div class="rrdemo">Preview – swaps made here are not saved yet</div>` : "")
      + (APP.viewAs ? `<div class="rradmbar" role="status"><span>Carla – viewing as <b>${esc(APP.data.family.label)}</b></span><span class="rradmacts"><button type="button" class="ptlink" data-rr="admswitch">Switch</button><button type="button" class="ptlink" data-rr="adminout">Sign out</button></span></div>` : "");
    screen = screen.replace('<div class="ptbody">', '<div class="ptbody">' + top);
  }
  return (CONFIG.test ? `<div class="rrtestbar">TEST VERSION – swaps made here are real</div>` : "") + `<div class="ptwrap"><div class="ptphone">${screen}</div></div>`;
}
function ptLogo(){ return `<img src="icons/logo-thin.png" alt="" width="72" height="72" class="ptlogo">`; }

const _ptClick = ptClick;
ptClick = function(el){
  const k = el.dataset.pt.split("|")[0];
  if(k==="login"){ const i = $("#pt-q"); const v = i ? i.value : ""; if(PT) PT._q = v; APP.msg = ""; if(ptEmailOk(v)) loginByEmail(v); return; }
  if(k==="logout" && APP.viewAs){ closeAllDialogs(); adminBack(""); return; } /* Carla: back to her search */
  if(k==="logout"){ closeAllDialogs(); forget(); APP.state = "out"; APP.msg = ""; APP.retry = null; render(); return; }
  if(k==="reset"||k==="parent"||k==="exit") return;
  if(SAVES[k] && saving()) return saveChange(el, k, el.dataset.pt.split("|"));
  return _ptClick(el);
};
/* ----- saving swaps for real (25-Nov-2026, Chris: "make the link live") -----
   Every confirmed change goes to the bridge first; it checks everything again (space, dates, the family's own child)
   and writes the Swaps tab. Only when it says OK does the family see "Swap confirmed!". Test families stay a demo. */
const SAVES = {do:1, dolater:1, doundo:1, dotoowed:1};
function saving(){ return !CONFIG.demo && APP.data; }
let SAVING = false; /* 09-Dec-2026: a double tap sent the same change twice – ignore taps while one is being saved */
async function saveChange(el, k, p){
  if(SAVING) return; SAVING = true;
  try{ return await saveChange1(el, k, p); } finally { SAVING = false; }
}
async function saveChange1(el, k, p){
  let req, done;
  if(k==="do"){ const [ , mode, sid, own, ref, cid, iso] = p, kid = ptKid(sid);
    if(mode==="swap"){ req = {op:"swap", eid:ptEidOf(kid, own), from:own, fd:ref, to:cid, td:iso}; }
    else req = {op:"book", id:ref, to:cid, td:iso};
    const w = mode==="swap" ? null : PT.swaps.find(x=>x.id===ref), fromH = mode==="swap" ? ptWhenH(own, ref) : (w && w.fd ? ptWhenH(w.from, w.fd) : "The missed class"), toH = ptWhenH(cid, iso);
    done = ()=>ptCelebrate(fromH, toH); }
  if(k==="dolater"){ const kid = ptKid(p[1]); req = {op:"later", eid:ptEidOf(kid, p[2]), from:p[2], fd:p[3]}; done = ()=>toast(`Swap banked for ${ptFirst(kid.name)}.`); }
  if(k==="doundo"){ const w = Object.assign({}, PT.swaps.find(x=>x.id===p[1])); req = {op:"cancel", id:p[1]}; done = ()=>ptCancelPop(w); }
  if(k==="dotoowed"){ const w = Object.assign({}, PT.swaps.find(x=>x.id===p[1])); req = {op:"toowed", id:p[1]}; done = ()=>ptToOwedPop(w); }
  const btns = [...document.querySelectorAll("#modal button")], label = el.textContent;
  btns.forEach(b=>b.disabled = true); el.textContent = "Saving…";
  const undoBusy = ()=>{ btns.forEach(b=>b.disabled = false); el.textContent = label; };
  try{
    req.rid = Date.now().toString(36) + Math.random().toString(36).slice(2, 10); /* 09-Dec-2026: one reference per tap – the bridge (v24) ignores a repeat of it */
    const r = await api(Object.assign({action:"change", code:APP.data.code}, APP.viewAs ? {adm:APP.adm} : {}, req));
    if(r.ok){ closeAllDialogs(); refreshFrom(r.data); done(); return; }
    if(r.error==="admin"){ closeAllDialogs(); adminSignedOut(); toast("Your sign-in has run out – nothing was saved. Please sign in again."); return; }
    if(r.error==="badcode"){ closeAllDialogs(); forget(); APP.state = "out"; APP.msg = "Please log in again."; render(); return; }
    closeAllDialogs(); toast(r.error==="unknown" ? "Saving isn't switched on yet – nothing was saved. Please try again later." : (r.message || "Sorry – that couldn't be saved. Please try again."));
    refreshQuietly();
  }catch(e){ undoBusy(); toast("Couldn't connect – nothing was saved. Please check your internet and try again."); }
}
function refreshFrom(d){ if(!d || !d.ok) return; APP.gen = (APP.gen||0)+1; APP.stale = false; APP.pend = null; const sid = PT && PT.sid, all = PT && PT.all, sblk = PT && PT.sblk; useData(d); if(PT){ PT.sid = sid; PT.all = all || {}; PT.sblk = sblk; } $("#main").innerHTML = viewPortal(); }
async function refreshQuietly(){ try{ const d = await api({action:"family", code:APP.data.code}); refreshFrom(d); }catch(e){} }
function rrClick(el){
  const k = el.dataset.rr;
  if(k==="install") installHelp();
  if(k==="noinstall"){ closeAllDialogs(); APP.ask = false; render(); window.scrollTo(0,0); }   /* this visit only – asks again next time */
  if(k==="helpdone"){ closeAllDialogs(); if(APP.ask){ APP.ask = false; render(); window.scrollTo(0,0); } }
  if(k==="doinstall" && APP.installEvt){ APP.installEvt.prompt(); APP.installEvt.userChoice.finally(()=>{ APP.installEvt = null; APP.ask = false; closeAllDialogs(); render(); }); }
  if(k==="otpgo") verifyOtp();
  if(k==="otpresend") resendOtp();
  if(k==="otpback"){ APP.state = "out"; APP.otpTo = ""; APP.otpMsg = ""; APP.msg = ""; render(); const i = $("#pt-q"); if(i) i.focus(); }
  if(k==="admswitch"){ closeAllDialogs(); adminBack(""); }
  if(k==="adminout") adminLogout();
  if(k.startsWith("as|")) openAs(k.slice(3));
  if(k==="retry"){ const c = APP.retry; APP.retry = null; APP.msg = ""; loadByCode(c); }
}

document.addEventListener("click", ev=>{
  const r = ev.target.closest("[data-rr]"); if(r){ ev.preventDefault(); rrClick(r); return; }
  const p = ev.target.closest("[data-pt]"); if(p){ ev.preventDefault(); ptClick(p); return; }
  if(ev.target.closest("[data-close]")){ ev.preventDefault(); closeDialog(); }
});
document.addEventListener("keydown", ev=>{ if(ev.key==="Escape") closeDialog(); });
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); APP.installEvt = e; });
window.addEventListener("appinstalled", ()=>{ APP.installEvt = null; APP.ask = false; closeAllDialogs(); render(); });
/* coming back to the app after a while: fetch fresh numbers (only when nothing is open) */
let hiddenAt = 0;
document.addEventListener("visibilitychange", ()=>{ if(document.hidden){ hiddenAt = Date.now(); return; }
  if(APP.data && hiddenAt && Date.now()-hiddenAt > 20*60e3 && !$("#modal").children.length) loadByCode(APP.data.code); });
if(!CONFIG.test && "serviceWorker" in navigator && location.protocol==="https:") navigator.serviceWorker.register("sw.js").catch(()=>{});

(function start(){
  const u = new URL(location.href), homeApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone===true;
  if(adminKey.get()){ adminResume(); return; } /* Carla, still signed in on this device */
  const code = (store.get() || (homeApp ? u.searchParams.get("c") : "") || "").trim(); /* a link with ?c= only works in the home-screen app */
  if(!homeApp && u.searchParams.has("c") && !store.get()){ u.searchParams.delete("c"); history.replaceState(null, "", u); }
  if(code) loadByCode(code); else { APP.state = "out"; render(); }
})();

/* Class picker: tag each date heading and its classes with the weekday, and show just the time on each class (26-Nov) */
(function(){
  if(typeof ptDialog!=="function") return;
  const orig = ptDialog;
  ptDialog = function(html){ orig(html); try{ document.querySelectorAll(".ptopts").forEach(box=>{ let dow = "";
    for(const el of box.children){ if(el.classList.contains("ptday")) dow = el.textContent.trim().slice(0,3); if(dow) el.dataset.dow = dow;
      /* the date is in the heading, so each class shows just its time (Chris, 26-Nov) */
      const t = el.querySelector(".ptot"), n = t && t.firstChild; if(n && n.nodeType===3) n.textContent = n.textContent.replace(/^.*·\s*/, ""); } }); }catch(e){} };
})();
