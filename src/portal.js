
/* ---------- Portal tab – PROTOTYPE (Chris, 24-Nov-2026) ----------
   What a family would see in a self-service swaps portal: log in -> select child -> that child's classes.
   Log in by typing the email address on the registration form (Chris, 24-Nov 22:05); you then see every student
   registered with that email (Parent 1 / Parent 2 email for children, Email for adults) – usually one child,
   several for families. Test families have made-up emails (test1@redrobin.test …).
   classes, class dates (Sessions tab), places and existing swaps (Swaps tab), but every swap made here is
   kept in memory only: nothing is written to the sheet. "Reset demo" starts again from the sheet.
   Rules (Chris, 24-Nov): max 16 in a children's class, 14 in an
   adult class (unless the class's Capacity is set); a child can swap into any other children's class (the
   "no longer than their own" rule was dropped 24-Nov 11:34; adults: adult classes); swap right up to the start (25-Nov); make-up in any
   term within a year of the missed class; 2 swaps per term per student; "owed" = unbook a class now, book the make-up later (for a year); cancel up
   to the deadline. Absent-this-term students don't count towards the max. */
const PT_DAY = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const PT_MAX = {Children:17, Adults:16}, /* fallback only: the bridge sends each class's Max (Chris, 29-Nov 20:03) */ PT_LIMIT = Infinity, PT_NOTICE_H = 0; /* Chris 25-Nov: swap right up to the start; adults 15; NO limit on swaps per term (09:59) – only the class maximums matter */
let PT = null;
window.__portal = ()=>PT; /* for testing */
function ptTerm(){ return (S.settings && S.settings.CurrentTerm) || S.term; }
function ptGrp(c){ return isAdultClass(c) ? "Adults" : "Children"; }
function ptMins(c){ /* class length: adults 2h15, the £32-a-week children's class (Sun 3pm) 2h, the rest 1h30. Fee is per term, so divide by Weeks */
  if(isAdultClass(c)) return 135; const f = num(c.Fee), w = num(c.Weeks), rate = w>0 && f>60 ? f/w : f; return rate >= 30 ? 120 : 90; }
function ptMax(c){ return capOf(c.ClassID) || PT_MAX[ptGrp(c)]; }
function ptHm(c){ const m = String(c.Time||"").match(/(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)/i); if(!m) return [0,0]; let h = +m[1]%12; if(/pm/i.test(m[3])) h += 12; return [h, +(m[2]||0)]; }
function ptTime(c){ return String(c.Time||"").trim(); }
function ptDt(cid, iso){ const c = classById(cid), d = isoDate(iso), hm = ptHm(c); d.setHours(hm[0], hm[1], 0, 0); return d.getTime(); }
function ptD(iso, yr){ const d = isoDate(iso); return d ? `${PT_DAY[d.getDay()]} ${String(d.getDate()).padStart(2,"0")}-${MON[d.getMonth()]}${yr?"-"+d.getFullYear():""}` : iso; }
function ptWhen(cid, iso){ return `${ptD(iso)} · ${ptTime(classById(cid))}`; }
function ptLen(c){ const m = ptMins(c), h = Math.floor(m/60), q = {0:"",15:"¼",30:"½",45:"¾"}[m%60]; return q===undefined ? `${m} mins` : `${h}${q} hr${m>60?"s":""}`; } /* "1½ hrs", "2 hrs", "2¼ hrs" */
function ptLenH(cid){ const c = classById(cid); return c ? ` <span class="ptlen">(${esc(ptLen(c))})</span>` : ""; }
function ptWhenH(cid, iso){ return esc(ptWhen(cid, iso)) + ptLenH(cid); } /* day, date and time, with the class length in brackets in smaller type */
function ptLblH(cid){ return esc(classLabel(classById(cid))) + ptLenH(cid); }
function ptOpen(cid, iso){ return ptDt(cid, iso) - Date.now() > PT_NOTICE_H*3600e3; } /* class not started yet? */
function ptHash(s){ let h = 7; for(const ch of s) h = (h*31 + ch.charCodeAt(0))>>>0; return h; }
function ptFirst(name){ return String(name||"").replace(/\([^)]*\)/g, " ").trim().split(/\s+/)[0] || String(name||""); }
function ptSurname(name){ const p = String(name||"").replace(/\([^)]*\)/g, " ").trim().split(/\s+/); return p[p.length-1] || String(name||""); }

/* every term class, its dates and the people in it (left and absent-this-term places don't count) */
function ptClasses(){ return S.classes.filter(c=>c.Term===ptTerm() && !isWorkshop(c)); }
function ptNoSwapTo(c){ /* the children's Sunday 3pm class is the GCSE class: never offered as a swap (Chris, 25-Nov 19:57) */
  return !/^adult/i.test(String(c.Group||"")) && /^sun/i.test(String(c.Day||"")) && /^(3([.:]00)?\s*pm|15[.:]00)$/i.test(String(c.Time||"").trim()); }
function ptAnyClasses(){ return S.classes.filter(c=>!isWorkshop(c) && !ptNoSwapTo(c)); } /* make-ups can be in any term (Chris, 25-Nov 09:15) */
function ptYear(iso){ const d = isoDate(iso); if(!d) return ""; d.setFullYear(d.getFullYear()+1); return toIso(d); } /* a make-up lasts a year from the missed class */
function ptToday(){ return toIso(new Date()); }
function ptActiveTerms(kid){ /* terms this student is in a class (not Left/Absent): a swap can only go into one of those (Chris, 25-Nov 09:33) */
  if(kid.terms) return new Set(kid.terms);
  if(/^T/.test(kid.ref)) return new Set([ptTerm()]);
  return new Set(S.enrol.filter(e=>String(e.Ref)===String(kid.ref) && !/^(left|absent)/i.test(e.Status||"") && classById(e.ClassID) && !isWorkshop(classById(e.ClassID))).map(e=>e.Term));
}
function ptSessions(cid){ return sessAll().filter(s=>s.ClassID===cid && s.day && !/^cancel/i.test(s.Status)).map(s=>s.day).sort(); }
function ptBase(cid){ return classRoster(cid).filter(v=>!v.left && !v.absent).length; }
function ptCount(cid, iso){ let n = ptBase(cid);
  PT.swaps.forEach(w=>{ if(w.status==="booked" && w.to===cid && w.td===iso) n++; if(w.from===cid && w.fd===iso && !/^T/.test(w.sid)) n--; }); return n; } /* test students aren't in the class numbers, so their swaps out don't free a place */
function ptFamilies(){ /* families in the current term: brothers and sisters share a phone number / parent; adults are on their own */
  const fams = new Map();
  ptClasses().forEach(c=>classRoster(c.ClassID).filter(v=>!v.left && !v.absent && v.st).forEach(v=>{
    const key = familyKey(v.st, v.e); let f = fams.get(key);
    if(!f){ f = {key, adult:isAdult(v.st), parent:v.st.p1||"", kids:new Map()}; fams.set(key, f); }
    let k = f.kids.get(v.st.ref); if(!k){ k = {ref:String(v.st.ref), name:v.name, adult:isAdult(v.st), enr:[]}; f.kids.set(v.st.ref, k); }
    k.enr.push({eid:v.e.EnrolmentID, cid:c.ClassID});
  }));
  const all = [...fams.values()].map(f=>Object.assign(f, {kids:[...f.kids.values()].sort((a,b)=>a.name.localeCompare(b.name))}));
  all.forEach(f=>{ f.label = f.adult ? f.kids[0].name : `${ptSurname(f.kids[0].name)} family`; });
  return all;
}
function ptTestFams(){ /* 3 made-up families placed in real classes, for trying things out (they don't change class sizes) */
  const cs = ptClasses().slice().sort((a,b)=>num(a.Sort)-num(b.Sort)), kidsC = cs.filter(c=>!isAdultClass(c)), adC = cs.filter(isAdultClass);
  const short = kidsC.filter(c=>ptMins(c)===90), long = kidsC.find(c=>ptMins(c)>90) || kidsC[kidsC.length-1];
  const at = (arr, i) => arr.length ? arr[i % arr.length] : null;
  const fam = (n, code, label, adult, kids) => ({key:"test|"+n, code, label, adult, test:true, email:`test${n===4?3:n===3?4:n}@redrobin.test`,
    kids: kids.filter(k=>k[1]).map((k,i)=>({ref:`T${n}${i}`, name:k[0], adult, enr:[{eid:`TE${n}${i}`, cid:k[1].ClassID}]}))});
  return [ fam(1, "TST222", "Test family 1", false, [["Alfie Test", at(short,0)], ["Bella Test", long]]),
           fam(2, "TST333", "Test family 2", false, [["Cara Test", at(short,2)]]),
           fam(4, "TST444", "Test family 3", false, [["Eddie Test", at(short,1)], ["Flora Test", at(short,3)], ["George Test", at(short,4)]]),
           fam(3, "TST555", "Dan Test", true, [["Dan Test", at(adC,0)]]) ].filter(f=>f.kids.length);
}
function ptInit(){
  const term = ptTerm(), eids = new Map(), today = ptToday();
  S.enrol.forEach(e=>eids.set(e.EnrolmentID, e));
  /* this term's swaps, plus older ones still open: an owed swap lasts a year, a booked make-up until it happens (Chris, 25-Nov 09:15) */
  const keep = r=>{ const e = eids.get(r.EnrolmentID), booked = /^booked/i.test(r.Status), owed = /^owed/i.test(r.Status);
    if(!e || !classById(r.FromClass) || !(booked||owed) || (booked && !classById(r.ToClass))) return false;
    return e.Term===term || (booked && r.td && r.td>=today); }; /* banked swaps last one term (26-Nov) */
  PT = { fam:null, sid:null, all:{}, seq:1, _more:false, _q:"", _pick:null, _err:"",
    swaps: swapsAll().filter(keep)
      .map(r=>({id:"R"+r.SwapID, eid:r.EnrolmentID, sid:String(eids.get(r.EnrolmentID).Ref), from:r.FromClass, fd:r.fd||"", to:/^booked/i.test(r.Status)?r.ToClass:"", td:/^booked/i.test(r.Status)?r.td:"", status:/^booked/i.test(r.Status)?"booked":"owed", real:true, cur:eids.get(r.EnrolmentID).Term===term})) };
  PT.fams = ptFamilies().concat(ptTestFams()); /* every family this term, plus the test families */
}
function ptFam(){ return PT.fams.find(f=>f.key===PT.fam); }
function ptKid(sid){ const f = ptFam(); return f && f.kids.find(k=>k.ref===sid); }
function ptUsed(sid){ return PT.swaps.filter(w=>w.sid===sid && w.cur!==false).length; } /* 2 per term: older terms' swaps don't count */
function ptUsedHtml(sid){ return isFinite(PT_LIMIT) ? (u=>`<span class="ptused${u>=PT_LIMIT?" full":""}">${u>PT_LIMIT?`${u} swaps (limit ${PT_LIMIT})`:`${u} of ${PT_LIMIT} swaps used`}</span>`)(ptUsed(sid)) : ""; } /* nothing shown when there's no limit */
function ptOptions(kid, cid, skip){ /* classes this student could go to instead of a date in class cid */
  const own = classById(cid), mine = new Set(PT.swaps.filter(w=>w.sid===kid.ref && w.status==="booked").map(w=>w.to+"|"+w.td)), myCls = new Set(kid.enr.map(x=>x.cid).concat(kid.own||[])); /* own classes in any term (bridge v11) */
  const win = ptWin(cid, ptMissedOf(cid, skip)); /* this half term or the next (Chris, 30-Nov) */
  const until = win ? win.by : (ptTermEnd() || ptYear(ptMissedOf(cid, skip)) || ptYear(ptToday()));
  const terms = ptActiveTerms(kid);
  return ptAnyClasses().filter(c=>ptGrp(c)===ptGrp(own) && !myCls.has(c.ClassID) && terms.has(c.Term) && (String(c.Term)===String(own.Term) || (win && String(c.Term)===String(win.nextTerm)))) /* any children's class in a term they're enrolled in; adults: adult classes */
    .flatMap(c=>ptSessions(c.ClassID).map(iso=>({cid:c.ClassID, iso, dt:ptDt(c.ClassID, iso)})))
    .filter(x=>x.iso<=until && ptOpen(x.cid, x.iso) && !mine.has(x.cid+"|"+x.iso) && skip!==x.cid+"|"+x.iso)
    .map(x=>({...x, spaces: ptMax(classById(x.cid)) - ptCount(x.cid, x.iso)})).sort((a,b)=>a.dt-b.dt);
}
function ptMissedOf(cid, skip){ return PT._missed || ""; } /* the missed date the picker is for (set when the picker opens) */
function ptTermEnd(){ const td = termDates(ptTerm()); return td && isoDate(td.End) ? toIso(isoDate(td.End)) : ""; }
function ptByWhen(){ const e = ptTermEnd(); return e ? ptD(e, true) : "the end of term"; }
/* SWAPS LAST THIS HALF TERM AND THE NEXT (Chris, 30-Nov 10:18): a class missed in Block One can be used up to the end of Block Two;
   one missed in Block Two up to the end of next term's Block One. The bridge (v13) sends blocks: every half term in order {term, start, end}. */
function ptWin(cid, fd){ const d = typeof APP!=="undefined" && APP.data, bl = d && d.blocks; if(!bl || !bl.length || !fd) return null;
  let i = -1; bl.forEach((b,j)=>{ if(b.start<=fd) i = j; }); if(i<0) i = 0;
  const n = bl[i+1] || bl[i]; return {by:n.end, nextTerm:n.term}; }
function ptByOf(cid, fd){ const w = ptWin(cid, fd); return w ? w.by : ptTermEnd(); }
function ptByWhenOf(cid, fd){ const e = ptByOf(cid, fd); return e ? ptD(e, true) : "the end of term"; }
function ptCarryNote(cid, fd, opts, mode){ /* the swap window, and a hint if next term's classes aren't in yet */
  const w = ptWin(cid, fd), c = classById(cid); if(!w) return "";
  const nextT = c && String(w.nextTerm)!==String(c.Term), hasNext = !nextT || opts.some(o=>{ const x = classById(o.cid); return x && String(x.Term)===String(w.nextTerm); });
  return `<p class="small muted ptcarry">This swap can be used up to <b>${esc(ptD(w.by, true))}</b>${hasNext?"":` – next term's classes will show here once they're ready${mode==="swap"?". Tap <b>Bank swap for future use</b> to keep it until then":""}`}.</p>`; }

/* ----- screens ----- */
function ptLogo(){ const img = document.querySelector("header .logo"); return img ? `<img src="${img.src}" alt="" width="56" height="56" class="ptlogo">` : ""; }
function ptTop(sub){ const f = PT.fam && ptFam();
  return `<div class="pttop">${PT.fam?`<div class="ptbrand" aria-label="Red Robin"></div><div class="ptwho"><span>${esc(f?f.label:"")}</span><span class="ptacts">${typeof APP!=="undefined" && APP.data && APP.data.pay ? (()=>{ const due = ptDue(); return due ? `<button type="button" class="ptout ptpaid hasdue" data-pt="paid">Have I paid?<span class="ptdue">(${ptGbp(due.amount)} due)</span></button>` : `<button type="button" class="ptout ptpaid" data-pt="paid">Have I paid?</button>`; })() : ""}<button type="button" class="ptout pttd" data-pt="termdates">Term dates</button><button type="button" class="ptout" data-pt="logout">Log out</button></span></div>`:""}</div>${PT.fam?`<button type="button" class="pthow" data-pt="rules"><span class="pthi">i</span>How swaps work<span class="pthc">›</span></button>`:""}`; } /* logo only in the bar; How it works on its own strip (Chris, 26-Nov 10:07) */
function ptEmailNorm(e){ return String(e||"").trim().toLowerCase(); }
function ptEmailOk(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(ptEmailNorm(e)); }
function ptStEmails(ref){ /* the emails on a student's registration form row */
  const st = S.byRef.get(String(ref)); if(!st) return [];
  return [st.emailAddr, st.emailAddr2, st.emailOld].map(ptEmailNorm).filter(Boolean);
}
function ptByEmail(email){ /* everyone this term registered with this email -> one "family" to log in as */
  const e = ptEmailNorm(email); if(!ptEmailOk(e)) return null;
  const kids = PT.fams.flatMap(f=>f.kids.filter(k=> f.test ? f.email===e : ptStEmails(k.ref).includes(e)));
  if(!kids.length) return null;
  const uniq = [...new Map(kids.map(k=>[k.ref, k])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  const adult = uniq.every(k=>k.adult), test = /@redrobin\.test$/.test(e);
  const st0 = S.byRef.get(String(uniq[0].ref));
  const label = uniq.length===1 && adult ? uniq[0].name : test ? (PT.fams.find(f=>f.test && f.email===e)||{}).label : `${ptSurname(uniq[0].name)} family`;
  return {key:"email|"+e, email:e, adult, test, label: label || (st0 && st0.p1) || e, kids:uniq};
}
function ptLogin(){
  return `<div class="ptlogin">${ptLogo()}<h3>Red Robin Art Academy</h3><p class="small muted">Class Swaps And Term Dates</p>
    <label class="ptlbl" for="pt-q">Your email address</label>
    <p class="small muted ptlhint" style="text-align:left;margin:-4px 0 8px;align-self:stretch">The one you gave on the Google registration form</p>
    <div class="ptsearch"><input id="pt-q" class="ptsel" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="name@example.com" value="${esc(PT._q||"")}"></div>
    ${PT._err?`<p class="ptnone">${PT._err}</p>`:""}
    <button type="button" id="pt-go" class="btn primary ptbig" data-pt="login"${ptEmailOk(PT._q)?"":" disabled"}>Log in</button></div>`; /* How it works only after login (Chris, 30-Nov) */
}
function ptSearch(){ /* typing in the email box: just enable the button, so the box keeps focus */
  const inp = $("#pt-q"); if(!inp) return; PT._q = inp.value;
  const b = $("#pt-go"); if(b) b.disabled = !ptEmailOk(PT._q);
  if(PT._err){ PT._err = ""; const m = document.querySelector(".ptlogin .ptnone"); if(m) m.remove(); }
}
document.addEventListener("input", ev=>{ if(ev.target && ev.target.id==="pt-q") ptSearch(); });
document.addEventListener("keydown", ev=>{ if(ev.key!=="Enter" || !ev.target || ev.target.id!=="pt-q") return; ev.preventDefault();
  if(PT && ptEmailOk(PT._q)) ptClick({dataset:{pt:"login"}}); });
function ptChildren(){
  const f = ptFam();
  return ptTop("Class swaps") + `<div class="ptbody"><h3 class="pth">${f.adult?"Select student":"Select child"}</h3>
    <div class="ptkids">${f.kids.map(k=>{ const owed = PT.swaps.filter(w=>w.sid===k.ref && w.status==="owed").length;
      return `<button type="button" class="ptkid" data-pt="kid|${esc(k.ref)}"><img class="ptkrobin" src="icons/logo-round.png" alt="" aria-hidden="true">
        <span class="ptkn"><b>${esc(k.adult?k.name:ptFirst(k.name))}</b><span class="small muted">${(k.enr.length ? k.enr : (k.next||[])).map(x=>ptLblH(x.cid)).join(" · ")}</span>${ptStartsH(k)?`<span class="ptbadge ptkbadge ptkstart">${esc(ptStartsH(k))}</span>`:""}
        ${owed?`<span class="ptbadge ptkbadge">${owed} banked swap${owed>1?"s":""} to book</span>`:""}</span>${ptUsedHtml(k.ref)}<span class="ptchev">›</span></button>`; }).join("")}</div></div>`;
}
function ptBankH(k){ /* "n banked swaps – book a class" on each child's own page (Chris, 26-Nov 09:50; moved from the first screen 10:20); stays with 0 */
  const ws = PT.swaps.filter(w=>w.sid===k.ref && w.status==="owed"), n = ws.length;
  const byIso = ws.map(w=>ptByOf(w.from, w.fd||w.wd)).filter(Boolean).sort()[0] || ptTermEnd(), by = byIso ? ptD(byIso) : "the end of term"; /* the soonest one */
  /* a small yellow pill next to the name (Chris, 01-Dec 10:18: the big box was too dominant) */
  /* in the child's card (Chris, 03-Dec-2026 09:22): "1 banked swap · tap to book" as a turquoise pill, or a quiet line when there are none */
  return n ? `<button type="button" class="ptkbank" data-pt="bankgo|${esc(k.ref)}"><b>${n} banked swap${n>1?"s":""}</b><span class="ptkdot">·</span><span>tap to book</span></button><div class="ptkvalid">Valid until ${esc(by)}</div>`
    : `<div class="ptknone">No banked swaps</div>`;
}
function ptStartsH(k){ /* a new starter (a place next term only, bridge v17): "Starts Sat 09-Jan" */
  if(k.enr.length || !(k.next||[]).length) return ""; const d = (k.next||[]).map(x=>ptSessions(x.cid)[0]).filter(Boolean).sort()[0];
  return d ? `Starts ${ptD(d)}` : "Starts next term"; }
function ptPlaces(k){ return k.enr.concat(k.next||[]); } /* this term's places and next term's (bridge v15) */
function ptEidOf(k, cid){ return (ptPlaces(k).find(x=>x.cid===cid)||{}).eid; }
function ptCurBlock(bl){ const t = ptToday(); let i = bl.findIndex(b=>b.start<=t && t<=b.end); if(i<0){ const j = bl.findIndex(b=>b.start>t); i = j<0 ? bl.length : j-1; } return i; }
/* CHILD'S PAGE (Chris, 01-Dec 09:48; reworked 03-Dec): current half term's classes listed, next half term's behind a button, so they can also swap ahead */
function ptStudent(){
  const f = ptFam(), k = ptKid(PT.sid); if(!k){ PT.sid = null; return ptChildren(); }
  const rows = [], now = Date.now();
  ptPlaces(k).forEach(({cid})=>{ const c = classById(cid); if(!c) return;
    ptSessions(cid).filter(iso=>ptDt(cid, iso) + ptMins(c)*60e3 > now).forEach(iso=>{
      const w = PT.swaps.find(w=>w.sid===k.ref && w.from===cid && w.fd===iso), when = ptWhenH(cid, iso);
      rows.push({dt:ptDt(cid, iso), iso, own:true, html: w ? (w.status==="booked"
        ? `<button type="button" class="ptrow out" data-pt="manage|${w.id}"><span class="ptd"><s>${when}</s></span><span class="ptst">Swapped to <span class="ptnw2">${esc(ptD(w.td))}</span></span></button>`
        : `<button type="button" class="ptrow out" data-pt="manage|${w.id}"><span class="ptd"><s>${when}</s></span><span class="ptst warn">Not coming · swap to book</span></button>`)
        : ptOpen(cid, iso) ? `<button type="button" class="ptrow" data-pt="swap|${esc(k.ref)}|${esc(cid)}|${iso}"><span class="ptd">${when}</span><span class="ptgo">Swap ›</span></button>`
        : `<div class="ptrow dim"><span class="ptd">${when}</span><span class="ptst">Too late to swap</span></div>`});
    });
  });
  PT.swaps.filter(w=>w.sid===k.ref && w.status==="booked" && w.to && classById(w.to) && ptDt(w.to, w.td) + ptMins(classById(w.to))*60e3 > now).forEach(w=>{
    rows.push({dt:ptDt(w.to, w.td), iso:w.td, html:`<button type="button" class="ptrow in" data-pt="manage|${w.id}"><span class="ptd">${ptWhenH(w.to, w.td)}</span><span class="ptst good">${w.fd?`Swapped from <span class="ptnw2">${esc(ptD(w.fd))}</span>`:"Swapped"}</span></button>`});
  });
  rows.sort((a,b)=>a.dt-b.dt);
  /* this half term and the next one only */
  const bl = ptBlocks(), cur = ptCurBlock(bl), groups = [];
  [cur, cur+1].forEach((i, n)=>{ const b = bl[i]; if(!b) return; const rs = rows.filter(r=>r.iso>=b.start && r.iso<=b.end); if(rs.length) groups.push({k:String(i), b, tag:n===0 && b.start<=ptToday() ? "This half term" : n===1 || cur<0 ? "Next half term" : "", rows:rs}); });
  if(!bl.length) groups.push({k:"x", b:null, rows});
  const dm = iso=>ptD(iso).replace(/^\S+ /,"");
  /* CURRENT HALF TERM + BUTTON (Chris, 03-Dec-2026 05:03): this half term's classes listed straight away under "Current half term";
     next half term's classes stay hidden until they tap "Choose classes from next half term" (PT.snext, reset when the child changes). */
  const back = `<button type="button" class="ptlink ptback" data-pt="kids">‹ ${f.kids.length>1?"All children":"Back"}</button>`;
  const curG = bl.length ? groups.find(x=>x.k===String(cur)) : groups[0], nextG = bl.length ? groups.find(x=>x.k===String(cur+1)) : null;
  /* NEXT HALF TERM BEHIND A BUTTON AGAIN (Chris, 03-Dec-2026 09:01): at the start of a term both half terms would list 5-6 classes each.
     The button toggles them open and closed. Opens by itself when there's nothing left this half term. */
  const open = !!nextG && (!!PT.snext || !curG);
  const body = `<div class="ptask">Choose a class to swap or bank from below</div>
    ${curG ? `<div class="ptlist ptfirst">${curG.rows.map(r=>r.html).join("")}</div>` : (ptStartsH(k) ? `<p class="ptnone ptkstartp">Welcome! ${k.adult?"Your":esc(ptFirst(k.name))+"'s"} classes start on <b>${esc(ptStartsH(k).replace(/^Starts /,""))}</b>.</p>` : '<p class="small muted ptnone">No more classes this half term.</p>')}
    ${nextG ? `<button type="button" class="ptnextbtn${open ? " open" : ""}" data-pt="snext" aria-expanded="${open}"><span>Choose a class from next half term</span></button>
      ${open ? `${nextG.b ? `<div class="ptcurn ptnextn">${esc(nextG.b.name)}</div>` : ""}<div class="ptlist">${nextG.rows.map(r=>r.html).join("")}</div>` : ""}` : ""}`;
  return ptTop("Class swaps") + `<div class="ptbody">
    ${back}
    <div class="ptkcard"><img class="ptkrobin" src="icons/logo-round.png" alt="" aria-hidden="true"><div class="ptkmain"><h3 class="pth">${esc(k.adult?k.name:ptFirst(k.name))}</h3>${ptBankH(k)}${ptUsedHtml(k.ref)}</div></div>
    ${groups.length ? body : '<p class="small muted">No more classes this term.</p>'}</div>`;
}
function viewPortal(){
  if(!PT) ptInit();
  const head = `<div class="pagehead"><div class="rowgap" style="align-items:center"><h2>Portal</h2><span class="pill warn">Prototype</span><span class="small muted">Test logins: test1@redrobin.test (Alfie, Bella) · test2@ (Cara) · test3@ (Eddie, Flora, George) · test4@ (Dan, adult)</span>
      <a class="btn small primary" href="#parent" data-pt="parent" style="margin-left:auto">Open parent view ↗</a><button type="button" class="btn small" data-pt="reset">Reset demo</button></div></div>`;
  if(!PT.fams.length) return head + `<p class="muted">No children in classes in ${esc(ptTerm())} yet.</p>`;
  const screen = !PT.fam ? ptLogin() : !PT.sid ? ptChildren() : ptStudent();
  const bar = S.parent ? `<div class="ptexit"><span>Parent view · preview</span><button type="button" data-pt="reset">Reset</button><a href="#portal" data-pt="exit">Exit</a></div>` : "";
  return (S.parent ? "" : head) + `<div class="ptwrap"><div class="ptphone">${screen}</div></div>` + bar;
}
function ptTermDates(){ /* term dates from the TermDates tab (sent by the bridge, v8), laid out like Carla's term dates sheet */
  const list = (typeof APP!=="undefined" && APP.data && APP.data.termDates) || [];
  const add = (iso, n)=>{ const d = isoDate(iso); d.setDate(d.getDate()+n); return toIso(d); };
  const weeks = (a, b)=>{ const n = Math.round(((isoDate(b) - isoDate(a)) / 864e5 + 1) / 7); return ` <span class="tdw">(${n} week${n===1?"":"s"})</span>`; };
  const long = iso=>{ const d = isoDate(iso); const n = d.getDate(), th = (n%10===1&&n!==11)?"st":(n%10===2&&n!==12)?"nd":(n%10===3&&n!==13)?"rd":"th"; return `${["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()]} ${n}${th} ${["January","February","March","April","May","June","July","August","September","October","November","December"][d.getMonth()]}`; };
  const name = t=>{ const m = String(t.term).match(/(Autumn|Spring|Summer)/i); return m ? `${m[1]} Term ${isoDate(t.start).getFullYear()}` : t.term; };
  const row = (lbl, val)=>`<div class="tdrow"><span>${lbl}</span><b>${val}</b></div>`;
  const body = list.length ? list.map(t=>{ const rows = [];
      if(t.halfStart && t.halfEnd){
        const end1 = add(t.halfStart, -1), start2 = add(t.halfEnd, 1);
        rows.push(row("Half Term 1", `${long(t.start)} – ${long(end1)}${weeks(t.start, end1)}`));
        (t.daysOff||[]).filter(d=>d<t.halfStart).forEach(d=>rows.push(row("Bank Holiday Closure", long(d))));
        rows.push(row("Half Term Break", `${long(t.halfStart)} – ${long(t.halfEnd)}`));
        rows.push(row("Half Term 2", `${long(start2)} – ${long(t.end)}${weeks(start2, t.end)}`));
        (t.daysOff||[]).filter(d=>d>t.halfEnd).forEach(d=>rows.push(row("Bank Holiday Closure", long(d))));
      } else { rows.push(row("Term", `${long(t.start)} – ${long(t.end)}`)); (t.daysOff||[]).forEach(d=>rows.push(row("Bank Holiday Closure", long(d)))); }
      return `<div class="tdterm"><h3>${esc(name(t))}</h3>${rows.join("")}</div>`; }).join("")
    : `<p class="muted">The term dates aren't available just now – please ask Carla.</p>`;
  ptDialog(`<h2>Term dates</h2>${body}<div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`);
}
function ptGbp(n){ return "£"+(Math.round(n*100)%100 ? (+n).toFixed(2) : String(Math.round(n))); }
/* PAYMENT REMINDER (Carla, 10-Dec-2026): payment is due at the start of each half term, with one week's grace. From day 8 of a
   half term, the amount still due shows in brackets under "Have I paid?" (nothing once paid). Half Term 1 = half the term fee;
   Half Term 2 = the whole term fee. In the first week of Half Term 2 only what's still owed for Half Term 1 counts.
   Uses the bridge's existing pay list (v10); adults' free skip counts the same way as the bridge. */
function ptDue(){
  const d = (typeof APP!=="undefined" && APP.data) || {}, list = d.pay || [], t = (d.termDates||[]).find(x=>x.term===d.term);
  if(!list.length || !t || !t.start) return null;
  const add = (iso, n)=>{ const x = isoDate(iso); x.setDate(x.getDate()+n); return toIso(x); }, today = ptToday();
  if(today < t.start) return null;
  const start2 = t.halfEnd ? add(t.halfEnd, 1) : "", inTwo = !!start2 && today >= start2, from = inTwo ? start2 : t.start, graceOver = today >= add(from, 7);
  const amount = list.reduce((n, x)=>{
    if(x.status==="paid") return n;
    const fee = +x.fee||0, half = +x.half||fee/2, skip = +x.skip||0, paid = +x.paid||0;
    const need = !start2 ? (graceOver ? fee : 0) : inTwo ? (graceOver ? fee : half) : (graceOver ? half : 0);
    return n + (need <= 0 || paid >= need - skip - 0.005 ? 0 : need - paid); }, 0);
  if(amount < 0.005) return null;
  return { amount: Math.round(amount*100)/100, half: !start2 ? 0 : (inTwo && graceOver) ? 2 : 1, from: (inTwo && !graceOver) ? t.start : from };
}
function ptPaid(){ /* "Have I paid?" (Chris, 27-Nov – from the adult testers): this term's fee for each of the family's places, from the bridge (v10) */
  const d = (typeof APP!=="undefined" && APP.data) || {}, list = d.pay || [], f = ptFam();
  const gbp = n=>"£"+(Math.round(n*100)%100 ? (+n).toFixed(2) : String(Math.round(n)));
  const t = (d.termDates||[]).find(x=>x.term===d.term), long = iso=>{ const x = isoDate(iso); if(!x) return ""; const n = x.getDate(), th = (n%10===1&&n!==11)?"st":(n%10===2&&n!==12)?"nd":(n%10===3&&n!==13)?"rd":"th";
    return `${["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][x.getDay()]} ${n}${th} ${["January","February","March","April","May","June","July","August","September","October","November","December"][x.getMonth()]}`; };
  const b2 = t && t.halfEnd ? (()=>{ const x = isoDate(t.halfEnd); x.setDate(x.getDate()+1); return toIso(x); })() : "";
  const termName = (()=>{ const m = String(d.term||"").match(/(Autumn|Spring|Summer)/i); return m && t ? `${m[1]} Term ${isoDate(t.start).getFullYear()}` : String(d.term||"This term"); })();
  const kid = ref=>f && f.kids.find(k=>k.ref===ref);
  const season = (String(d.term||"").match(/(Autumn|Spring|Summer)/i)||[])[1] || "this"; /* "Fully paid for Autumn Term" (Chris, 21:03) */
  const cards = list.map(x=>{ const k = kid(x.ref), nm = k ? (k.adult ? k.name : ptFirst(k.name)) : "";
    const sk = x.skip>0 && x.toPay-x.skip>0.005 ? `<div class="pyd pysk">Or ${gbp(x.toPay-x.skip)} if you're taking your free skip this term.</div>` : ""; /* adults: one free skip a term (Chris, 27-Nov 21:00) */
    const usedSkip = x.skip>0 && x.paid<x.fee-0.005 && x.paid>=x.fee-x.skip-0.005; /* adults who paid one class less have used their skip (Chris, 21:03) */
    const line = x.status==="paid" ? `<div class="pyst good">✓ Fully paid for ${esc(season)} Term${usedSkip?` <span class="pysk2">(${esc(season)} term skip used)</span>`:""}</div><div class="pyd">${gbp(x.paid)} paid</div>`
      : x.status==="half" ? `<div class="pyst good">✓ Half Term 1 paid</div><div class="pyd">${gbp(x.paid)} paid. Half Term 2${b2?` (from ${esc(long(b2))})`:""}: <b>${gbp(x.toPay)}</b> to pay.</div>${sk}`
      : `<div class="pyst bad">${gbp(x.toPay)} still to pay</div><div class="pyd">${x.paid>0?`Paid ${gbp(x.paid)} of ${gbp(x.fee)}`:`Term fee ${gbp(x.fee)} – nothing paid yet`}</div>${sk}`;
    return `<div class="pycard"><div class="pyh"><b>${esc(nm)}</b><span>${ptLblH(x.cid)}</span></div>${line}</div>`; }).join("");
  const owe = list.filter(x=>x.status==="owing").reduce((n,x)=>n+x.toPay, 0), later = list.filter(x=>x.status==="half").reduce((n,x)=>n+x.toPay, 0);
  const total = list.length>1 ? `<div class="pytot ${owe?"bad":"good"}"><div>${owe ? `Family total still to pay: <b>${gbp(owe)}</b>` : "✓ All paid up for now"}</div>${later?`<span>Plus ${gbp(later)} for Half Term 2</span>`:""}</div>` : "";
  const due = ptDue(), hn = due ? (due.half ? `Half Term ${due.half}` : "this term") : "";
  const dueBox = due ? `<div class="pydue"><div><b>${gbp(due.amount)}</b> is due for ${hn}</div><span>Payment is due at the start of each half term${due.half?` (${hn} started on ${esc(long(due.from))})`:""}.</span></div>` : "";
  ptDialog(`<h2>Have I paid?</h2><p class="pyterm">${esc(termName)}</p>${dueBox}${cards || '<p class="muted">Nothing to show for this term.</p>'}${total}
    <p class="small muted pynote">Paid in the last few days? It can take a little while to show here. Any questions, please contact Carla.</p>
    <div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`);
}
function ptRules(){
  ptDialog(`<h2>How swaps work</h2><ul class="ptrl">
    <li>Can't make a class? <b>Book or bank your swap any time before the start of the lesson.</b></li>
    <li>Swaps can be made to any other class with space <b>this half term or next half term</b>.</li>
    <!-- "Children can go to any other children's class…" dropped: the app only shows the right group anyway (Chris, 03-Dec 09:45) -->
    <!-- class maximums (children: students + 3 up to 17; adults 16) are not shown to families, only the spaces left (Chris, 25-Nov 09:25; children 17 on 29-Nov) -->
    <li>Not sure when you can come? Tap <b>Bank swap for future use</b>. Your swap lasts until the end of the next half term. Your <b>Valid until</b> date (the last day you can come to a class with it) is shown on the app.</li></ul>
    <div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`);
}
/* PICKER (Chris, 01-Dec-2026; half-term step removed 03-Dec): week beginning (next half term behind a button) › the classes that week.
   PT._pk = {blk, wk}: where the family is in the steps (kept when they go Back from Check and confirm). */
function ptMonday(iso){ const d = isoDate(iso); d.setDate(d.getDate() - (d.getDay()+6)%7); return toIso(d); }
function ptBlocks(){ const d = typeof APP!=="undefined" && APP.data, bl = (d && d.blocks) || [], seen = {};
  return bl.map(b=>{ const m = String(b.term).match(/(Autumn|Spring|Summer)/i), t = m ? m[1][0].toUpperCase()+m[1].slice(1).toLowerCase() : String(b.term), n = seen[b.term] = (seen[b.term]||0)+1;
    return {...b, name:`${t} Half Term ${n}`}; }); }
function ptPickReset(){ PT._pk = {blk:null, wk:null, next:false}; PT._more = false; }
function ptPicker(kid, mode, cid, ref){ /* mode "swap" (ref = own date), "book" / "change" (ref = swap id) */
  const w = mode==="swap" ? null : PT.swaps.find(x=>x.id===ref);
  const own = mode==="swap" ? cid : w.from;
  PT._missed = mode==="swap" ? ref : (w.fd || w.wd || ""); /* wd: banked with no missed date – counts from the day it was banked (bridge v16) */
  const opts = ptOptions(kid, own, mode==="change" ? w.to+"|"+w.td : "");
  const pk = PT._pk || (PT._pk = {blk:null, wk:null}), base = `${mode}|${esc(kid.ref)}|${esc(cid||"")}|${esc(ref)}`;
  /* group the classes by half term, then by week (Monday) */
  const bl = ptBlocks(), today = ptToday(), blkOf = iso=>{ const i = bl.findIndex(b=>b.start<=iso && iso<=b.end); return i<0 ? "x" : String(i); };
  const groups = []; opts.forEach(o=>{ const k = blkOf(o.iso); let g = groups.find(x=>x.k===k); if(!g) groups.push(g = {k, b:bl[+k], opts:[]}); g.opts.push(o); });
  /* NO HALF-TERM STEP (Chris, 03-Dec-2026 05:16): the first screen lists this half term's "Week beginning" buttons straight away;
     next half term's weeks are behind "Swap to a class from next half term" (pk.next), like the child's page. Tap a week › its classes. */
  if(pk.blk!==null && !groups.some(g=>g.k===pk.blk)) pk.blk = pk.wk = null;
  const free = os=>os.filter(o=>o.spaces>0).length, pill = n=>n ? `<span class="ptsp">${n} class${n>1?"es":""}</span>` : `<span class="ptsp">Full</span>`;
  const dm = iso=>ptD(iso).replace(/^\S+ /,"");
  const sun = m=>{ const d = isoDate(m); d.setDate(d.getDate()+6); return toIso(d); };
  const weeksOf = gr=>{ const ws = []; gr.opts.forEach(o=>{ const m = ptMonday(o.iso); let x = ws.find(y=>y.m===m); if(!x) ws.push(x = {m, opts:[]}); x.opts.push(o); }); return ws; };
  const part = (gr, y)=>{ if(!gr.b || (y.m>=gr.b.start && sun(y.m)<=gr.b.end)) return ""; /* the half term starts or ends mid-week: say which days (Chris, 01-Dec 09:44) */
    const os = y.opts.slice().sort((a,b)=>a.dt-b.dt), ds = [...new Set(os.map(o=>PT_DAY[isoDate(o.iso).getDay()]))];
    /* first week of a half term: "Classes start Sat 09-Jan" – "Sat & Sun only" under "Week beginning 04-Jan" confused parents (Carla, 12-Dec-2026) */
    if(y.m<gr.b.start) return `<span class="ptsub">Classes start ${esc(ptD(os[0].iso))}</span>`;
    return `<span class="ptsub">${esc(ds.length>1 ? ds.slice(0,-1).join(", ")+" & "+ds[ds.length-1] : ds[0])} only</span>`; };
  const weekBtns = gr=>weeksOf(gr).map(y=>{ const n = free(y.opts); return `<button type="button" class="ptopt ptstep${n?"":" none"}" data-pt="pnav|${gr.k}|${y.m}|${base}"><span class="ptot">Week beginning ${esc(dm(y.m))}${part(gr, y)}</span>${pill(n)}<span class="ptchev">›</span></button>`; }).join("");
  const g = pk.blk!==null && pk.wk ? groups.find(x=>x.k===pk.blk) : null, x = g && weeksOf(g).find(y=>y.m===pk.wk);
  let step, list, back = false; /* back: this screen has a ‹ Back button */
  if(!x){ /* first screen: this half term's weeks, then next half term's behind a button */
    step = 1; pk.blk = pk.wk = null;
    /* the swap window is the missed class's half term and the one after (so swapping ahead, e.g. a January class, gives Spring 1 + Spring 2):
       the first half term with classes is listed, the second is behind the button. Its name is shown when it isn't today's half term. */
    const kn = y=>y.k==="x" ? 1e9 : +y.k, srt = groups.slice().sort((p, q)=>kn(p) - kn(q)), curG = srt[0], nextG = srt[1], rest = srt.slice(2);
    const curI = ptCurBlock(bl), showNext = !!nextG && !!pk.next; /* behind a toggle button again (Chris, 03-Dec 09:01) */
    list = (curG ? (curG.b && +curG.k!==curI ? `<div class="ptcurn ptcurn0">${esc(curG.b.name)}</div>` : "") + weekBtns(curG) : "")
      + (nextG ? `<button type="button" class="ptnextbtn ptdnext${showNext ? " open" : ""}" data-pt="pknext|${base}" aria-expanded="${showNext}"><span>Choose a class from next half term</span></button>` : "")
      + (showNext ? `${nextG.b?`<div class="ptcurn ptnextn">${esc(nextG.b.name)}</div>`:""}${weekBtns(nextG)}` : "")
      + (showNext || !nextG ? rest.map(y=>weekBtns(y)).join("") : ""); /* dates outside the known half terms (shouldn't happen) go last */
  } else { /* the classes that week, by day */
    step = 3; let prev = "";
    list = x.opts.map(o=>{ const day = ptD(o.iso), c = classById(o.cid), hd = day!==prev ? `<div class="ptday">${esc(day)}</div>` : ""; prev = day;
      const lbl = `<span class="ptot">${esc(ptTime(c))}${ptLenH(o.cid)}</span>`;
      return hd + (o.spaces>0
        ? `<button type="button" class="ptopt" data-pt="pick|${mode}|${esc(kid.ref)}|${esc(own)}|${esc(ref)}|${esc(o.cid)}|${o.iso}">${lbl}<span class="ptsp">${o.spaces} space${o.spaces>1?"s":""}</span></button>`
        : `<div class="ptopt full">${lbl}<span class="ptsp">Full</span></div>`); }).join("");
    back = true;
    var crumb = `<div class="ptcrumb"><button type="button" class="ptlink ptback" data-pt="pnav|||${base}">‹ Back</button></div>`;
  }
  const nm = ptFirst(kid.name);
  const title = mode==="swap" ? `Swap ${nm}'s class on ${ptD(ref)}` : mode==="book" ? `Book ${nm}'s swap` : `Change ${nm}'s swap`;
  const sub = mode==="swap" ? (isFinite(PT_LIMIT) ? `${ptUsed(kid.ref)} of ${PT_LIMIT} swaps used this term` : "") : `Instead of ${w.fd?ptWhen(w.from, w.fd):"a missed class"}`;
  const ask = step===1 ? "Which week?" : "Which class?";
  /* first screen (no Back): main instruction big at the top, swap window small under it, Bank swap at the bottom (Chris, 01-Dec 10:40) */
  const first = !back;
  /* no big "Swap X's class on …" title on the swap's first screen – they've just tapped that class (Chris, 03-Dec-2026 08:42) */
  const noTitle = first && mode==="swap";
  ptDialog(`${first ? `<button type="button" class="ptlink ptback ptdback" data-close>‹ Back</button>` : ""}${noTitle ? "" : `<h2>${esc(title)}</h2>`}${sub?`<p class="small muted" style="margin:2px 0 10px">${esc(sub)}</p>`:""}
    ${mode==="swap" && first ? `<button type="button" class="btn ptlater ptbankb ptbanktop" data-pt="later|${esc(kid.ref)}|${esc(cid)}|${ref}"><img class="ptbk-robin" src="icons/logo-round.png" alt="" aria-hidden="true"><span class="ptbk-t">Bank swap for future use</span></button>` : ""}
    ${first ? `<div class="ptmain${noTitle ? " ptnotitle" : ""}">${mode==="swap" ? "Or choose a class to come to" : "Choose a class to come to"}</div>${ptCarryNote(own, PT._missed, opts, mode)}` : ""}
    ${step>1 && typeof crumb!=="undefined" ? crumb : ""}
    ${opts.length && !first ? `<div class="ptask">${ask}</div>` : ""}
    <div class="ptopts ptst${step}">${list||'<p class="muted">No classes with space left.</p>'}</div>
    <!-- Bank swap for future use moved to the top (Chris, 03-Dec-2026 09:01) -->
    ${first ? "" : `<div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`}`); /* first screen: ‹ Back at the top instead of Close, like the child's page (Chris, 02-Dec 09:38) */
}
function ptDing(){ /* a soft two-note chime, made in the browser (no sound file); silently skipped if sound isn't allowed */
  try{ const A = window.AudioContext || window.webkitAudioContext; if(!A) return; const ac = ptDing.ac || (ptDing.ac = new A()); if(ac.state==="suspended") ac.resume();
    [[880,0],[1318.5,0.13]].forEach(([f,t])=>{ const o = ac.createOscillator(), g = ac.createGain(), t0 = ac.currentTime + t;
      o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0+0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0+0.9);
      o.connect(g); g.connect(ac.destination); o.start(t0); o.stop(t0+0.95); });
  }catch(e){}
}
function ptCelebrate(fromH, toH, o){ /* from + to (Chris, 22:14); o = {title, fromLbl, toLbl, strike} for the cancel pop-ups (Chris, 25-Nov 12:29) */
  o = o || {};
  const dots = Array.from({length:14}, (_,i)=>`<i style="--a:${i*360/14}deg;--d:${i%3}"></i>`).join("");
  ptDialog(`<div class="ptyay"><div class="ptburst">${dots}<div class="pttickc"><svg viewBox="0 0 52 52" aria-hidden="true"><path d="M14 27 l8 8 l16 -18"/></svg></div></div>
    <h2>${o.title||"Swap confirmed!"}</h2>
    <div class="ptyayft"><div class="ptyrow"><span class="ptylbl">${o.fromLbl||"From"}</span><span class="ptyfrom">${o.strike?`<s>${fromH}</s>`:fromH}</span></div>
      <div class="ptyarr" aria-hidden="true">↓</div>
      <div class="ptyrow"><span class="ptylbl">${o.toLbl||"To"}</span><span class="ptyto">${toH}</span></div></div>
    <button type="button" class="btn primary ptbig" data-close>Done</button></div>`);
  ptDing();
}
function ptCancelPop(w){ /* cancel a swap: what was cancelled, and the class they're back to */
  const kid = ptKid(w.sid), nm = kid ? ptFirst(kid.name) : "";
  ptCelebrate(w.status==="booked" && w.td ? ptWhenH(w.to, w.td) : "Banked swap", ptWhenH(w.from, w.fd), {title:nm?`${esc(nm)}'s swap cancelled`:"Swap cancelled", fromLbl:"Cancelled", toLbl:"Back to", strike:true});
}
function ptToOwedPop(w){ /* cancel the swapped-to class: it goes back to an owed swap */
  ptCelebrate(ptWhenH(w.to, w.td), "Banked swap – book another class later", {title:"Class cancelled", fromLbl:"Cancelled", toLbl:"Now", strike:true});
}
function ptDialog(html){ closeAllDialogs(); openDialog(`<div class="ptdlg">${html}</div>`); }
function ptConfirm(text, btn, action, back){ ptDialog(`<h2>Check and confirm</h2><p>${text}</p><div class="ptfoot"><button type="button" class="btn" ${back?`data-pt="${esc(back)}"`:"data-close"}>Back</button><button type="button" class="btn primary" data-pt="${esc(action)}">${esc(btn)}</button></div>`); }
function ptManage(w){
  const k = ptKid(w.sid), nm = k ? ptFirst(k.name) : "", fromOpen = w.fd && ptOpen(w.from, w.fd), toOpen = w.status==="booked" && w.td && ptOpen(w.to, w.td), btns = [];
  if(w.status==="owed"){
    btns.push(`<button type="button" class="btn primary" data-pt="book|${w.id}">Book swap</button>`);
    if(fromOpen) btns.push(`<button type="button" class="btn" data-pt="undo|${w.id}">Cancel – ${esc(nm)} will come on ${esc(ptD(w.fd))}</button>`);
  } else {
    if(toOpen) btns.push(`<button type="button" class="btn" data-pt="change|${w.id}">Change class</button>`);
    if(fromOpen && toOpen) btns.push(`<button type="button" class="btn" data-pt="undo|${w.id}">Cancel swap – back to ${esc(ptD(w.fd))}</button>`);
    if(toOpen) btns.push(`<button type="button" class="btn" data-pt="toowed|${w.id}">Cancel this class (bank for later)</button>`); /* Carla, 09-Dec-2026: offered even when the original class is still ahead */
  }
  const toC = w.to && classById(w.to);
  ptDialog(`<h2>${esc(nm)}'s swap</h2>
    <div class="ptsum"><div><span class="small muted">Not coming</span><br><b>${w.fd?ptWhenH(w.from, w.fd):"A missed class"}</b></div>
      <div><span class="small muted">Coming instead</span><br><b>${w.status==="booked"&&toC?ptWhenH(w.to, w.td):'<span style="color:var(--warn)">Not booked yet</span>'}</b></div></div>
    ${w.status==="owed"?`<p class="small muted">Book the swap any time up to ${esc(ptByWhenOf(w.from, w.fd||w.wd))}.</p>`:""}
    ${btns.length?`<div class="ptbtns">${btns.join("")}</div>`:'<p class="small muted">It is too late to change this swap.</p>'}
    <div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`);
}
function ptOuterHash(h){ /* on Carla's Apps Script link, also put #parent / #portal in the real address bar so it can be bookmarked */
  try{ if(viaAppsScript() && window.google && google.script && google.script.history) google.script.history.push(null, null, h); }catch(e){}
}
function ptClick(el){
  const p = el.dataset.pt.split("|"), k = p[0];
  if(k==="reset"){ PT = null; closeAllDialogs(); render(); toast("Demo reset – back to what's in the sheet."); return; }
  if(k==="rules"){ ptRules(); return; }
  if(k==="termdates"){ ptTermDates(); return; }
  if(k==="paid"){ ptPaid(); return; } /* Chris, 27-Nov */ /* Chris, 26-Nov 11:27 */
  if(k==="parent"||k==="exit"){ ptOuterHash(k==="parent" ? "parent" : "portal"); return; } /* the link's own href changes the hash */
  if(k==="login"){ const inp = $("#pt-q"); if(inp) PT._q = inp.value; const f = ptByEmail(PT._q);
    if(!f){ PT._err = `We can't find <b>${esc(ptEmailNorm(PT._q))}</b>. Please use the email address you gave on the Google registration form, or contact Carla.`; render(); const i = $("#pt-q"); if(i) i.focus(); return; }
    PT.fams = PT.fams.filter(x=>x.key!==f.key).concat([f]); PT.fam = f.key; PT._err = "";
    PT.sid = null; render(); window.scrollTo(0,0); return; } /* then "Select child" – one card for most, several for families */
  if(k==="logout"){ PT.fam = null; PT.sid = null; PT._q = ""; PT._err = ""; closeAllDialogs(); render(); return; }
  if(k==="kids"){ PT.sblk = null; PT.sid = null; render(); return; }
  if(k==="sblk"){ PT.sblk = p[1]||null; render(); window.scrollTo(0,0); return; } /* child's page: pick a half term / back */
  if(k==="snext"){ PT.snext = !PT.snext; render(); return; } /* show next half term's classes – the button goes (no Hide, Chris 03-Dec 05:13) */
  if(k==="kid"){ PT.sblk = null; PT.snext = false; PT.sid = p[1]; render(); window.scrollTo(0,0); return; }
  if(k==="all"){ PT.all[p[1]] = !PT.all[p[1]]; render(); return; }
  if(k==="swap"){ const kid = ptKid(p[1]); ptPickReset();
    /* Carla, 09-Dec-2026: a child with a banked swap – check they don't mean to use it (Swap › means "missing this class") */
    const owedN = PT.swaps.filter(w=>w.sid===kid.ref && w.status==="owed").length, nm = esc(ptFirst(kid.name));
    if(owedN && p[4]!=="1"){ ptDialog(`<h2>${nm} already has ${owedN>1?`${owedN} banked swaps`:"a banked swap"}</h2>
      <p>Do you want to use ${owedN>1?"one":"it"}? Tapping <b>Swap</b> here means ${nm} will miss <b>${ptWhenH(p[2], p[3])}</b>.</p>
      <div class="ptbtns"><button type="button" class="btn primary" data-pt="bankgo|${esc(kid.ref)}">Use banked swap</button>
      <button type="button" class="btn" data-pt="swap|${esc(kid.ref)}|${esc(p[2])}|${esc(p[3])}|1">No – ${nm} will miss ${esc(ptD(p[3]))}</button></div>
      <div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`); return; }
    if(ptUsed(kid.ref)>=PT_LIMIT){ ptDialog(`<h2>No swaps left</h2><p>${esc(ptFirst(kid.name))} has used both swaps this term. Please contact Carla if you need to miss this class.</p><div class="ptfoot"><button type="button" class="btn" data-close>Close</button></div>`); return; }
    ptPicker(kid, "swap", p[2], p[3]); return; }
  if(k==="pnav"){ const [ , blk, wk, mode, sid, cid, ref] = p; PT._pk = {...(PT._pk||{}), blk: blk===""?null:blk, wk: wk||null}; ptPicker(ptKid(sid), mode, cid, ref); return; } /* keeps pk.next */
  if(k==="pknext"){ const [ , mode, sid, cid, ref] = p; PT._pk = {...(PT._pk||{}), next:!(PT._pk||{}).next}; ptPicker(ptKid(sid), mode, cid, ref); return; } /* show next half term's weeks */ /* move between the picker's steps */
  if(k==="pback"){ const [ , mode, sid, cid, ref] = p; ptPicker(ptKid(sid), mode, cid, ref); return; } /* Back from Check and confirm: same step as before */
  if(k==="more"){ PT._more = true; ptPicker(ptKid(p[2]), p[1], p[3], p[4]); return; }
  if(k==="manage"){ ptManage(PT.swaps.find(w=>w.id===p[1])); return; }
  if(k==="bankgo"){ const ws = PT.swaps.filter(w=>w.sid===p[1] && w.status==="owed").sort((a,b)=>String(a.fd).localeCompare(String(b.fd)));
    if(!ws.length) return; PT.sid = p[1]; render(); ptPickReset(); ptPicker(ptKid(p[1]), "book", ws[0].from, ws[0].id); return; } /* oldest banked swap first */
  if(k==="book"||k==="change"){ const w = PT.swaps.find(x=>x.id===p[1]); ptPickReset(); ptPicker(ptKid(w.sid), k, w.from, w.id); return; }
  if(k==="later"){ const kid = ptKid(p[1]); ptConfirm(`<b>${esc(ptFirst(kid.name))}</b> won't come on <b>${ptWhenH(p[2], p[3])}</b>. The swap will be banked – book a class for it any time up to ${esc(ptByWhenOf(p[2], p[3]))}.${isFinite(PT_LIMIT)?`<br><span class="small muted">This uses ${ptUsed(kid.ref)+1} of ${PT_LIMIT} swaps this term.</span>`:""}`, "Confirm", `dolater|${kid.ref}|${p[2]}|${p[3]}`, `pback|swap|${kid.ref}|${p[2]}|${p[3]}`); return; }
  if(k==="pick"){ const [ , mode, sid, own, ref, cid, iso] = p, kid = ptKid(sid), w = mode==="swap" ? null : PT.swaps.find(x=>x.id===ref);
    const from = mode==="swap" ? ptWhen(own, ref) : (w.fd ? ptWhen(w.from, w.fd) : "the missed class");
    ptConfirm(`<b>${esc(ptFirst(kid.name))}</b> will come to <b>${ptWhenH(cid, iso)}</b> instead of <b>${esc(from)}</b>.${mode==="swap" && isFinite(PT_LIMIT)?`<br><span class="small muted">This uses ${ptUsed(kid.ref)+1} of ${PT_LIMIT} swaps this term.</span>`:""}`,
      "Confirm swap", `do|${mode}|${sid}|${own}|${ref}|${cid}|${iso}`, `pback|${mode}|${sid}|${mode==="swap"?own:""}|${ref}`); return; }
  if(k==="do"){ const [ , mode, sid, own, ref, cid, iso] = p, kid = ptKid(sid);
    if(ptCount(cid, iso) >= ptMax(classById(cid)) || !ptOpen(cid, iso)){ toast("Sorry – that class is no longer available."); ptPicker(kid, mode, own, ref); return; }
    if(mode==="swap") PT.swaps.push({id:"D"+PT.seq++, sid, eid:ptEidOf(kid, own), from:own, fd:ref, to:cid, td:iso, status:"booked"});
    else Object.assign(PT.swaps.find(x=>x.id===ref), {to:cid, td:iso, status:"booked"});
    const w = mode==="swap" ? null : PT.swaps.find(x=>x.id===ref), fromH = mode==="swap" ? ptWhenH(own, ref) : (w && w.fd ? ptWhenH(w.from, w.fd) : "The missed class");
    closeAllDialogs(); render(); ptCelebrate(fromH, ptWhenH(cid, iso)); return; } /* Chris, 24-Nov 22:12: a fun "Swap confirmed" pop-up + ding, then back to the child's classes */
  if(k==="dolater"){ const kid = ptKid(p[1]); PT.swaps.push({id:"D"+PT.seq++, sid:kid.ref, eid:ptEidOf(kid, p[2]), from:p[2], fd:p[3], to:"", td:"", status:"owed"});
    closeAllDialogs(); render(); toast(`Swap banked for ${ptFirst(kid.name)}.`); return; }
  if(k==="undo"){ const w = PT.swaps.find(x=>x.id===p[1]), kid = ptKid(w.sid); ptConfirm(`Cancel this swap? <b>${esc(ptFirst(kid.name))}</b> will come to <b>${ptWhenH(w.from, w.fd)}</b> as usual.`, "Cancel swap", `doundo|${w.id}`, `manage|${w.id}`); return; }
  if(k==="doundo"){ const w = PT.swaps.find(x=>x.id===p[1]); PT.swaps = PT.swaps.filter(x=>x.id!==p[1]); closeAllDialogs(); render(); if(w) ptCancelPop(w); return; }
  if(k==="toowed"){ const w = PT.swaps.find(x=>x.id===p[1]); ptConfirm(`Cancel the class on <b>${ptWhenH(w.to, w.td)}</b>? It goes back to a banked swap you can book any time up to ${esc(ptByWhenOf(w.from, w.fd||w.wd))}.`, "Cancel class", `dotoowed|${w.id}`, `manage|${w.id}`); return; }
  if(k==="dotoowed"){ const w = PT.swaps.find(x=>x.id===p[1]), was = Object.assign({}, w); Object.assign(w, {to:"", td:"", status:"owed"}); closeAllDialogs(); render(); ptToOwedPop(was); return; }
}
