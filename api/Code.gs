//
// Red Robin Swaps - the bridge between the parents' app and Carla's Google Sheets
// ------------------------------------------------------------------------------
// The "Red Robin Swaps" app (on Netlify) asks this script for ONE family's details. It answers with
// only what the app needs: the children's names, their classes and dates this term, how many places
// are free in each class on each date, and the family's own swaps. Never addresses, phone numbers,
// medical notes. Payments: only the family's OWN places this term, as "paid £x of £y" (v10) – never anyone else's.
//
// It runs as Carla, so parents don't need a Google account and never get access to the sheets.
// Families are found by their PERSONAL LINK (a random code in the PortalLinks tab) or by typing the
// email on their registration form. Too many wrong emails from anywhere = a short pause.
//
// v14 (30-Nov-2026): FASTER LOGIN (Chris, 12:25). warm() is run every 5 minutes by a time trigger, so the remembered
//   sheets are re-read in the background after Carla changes something, not while a family waits. The Drive "has
//   anything changed?" check (three files) is remembered for 60 seconds instead of being made on every request.
// v13 (30-Nov-2026): SWAPS LAST THIS HALF TERM AND THE NEXT (Chris, 30-Nov 10:18): a missed class can be swapped into any
//   class up to the end of the half term AFTER the one it's in (Block One -> end of Block Two; Block Two -> end of next
//   term's Block One), and a banked swap is kept until then. Replaces the v11 last-week-of-term carry-over. The app gets
//   `blocks`: every half term in order {term, start, end} (Block One ends the day before half term starts).
// v12 (29-Nov-2026): CLASS MAXIMUMS FOLLOW THE CLASS SIZE (Chris, 20:03): a children's class takes the number of students in
//   it (places that aren't Left) + 3, never more than 17 (13 -> 16, 14 -> 17, 15 -> 17); adult classes 16. The Capacity
//   column still overrides. Each class sent to the app carries its `Max`.
// v11 (29-Nov-2026): (Chris) children's classes now take up to 17 (adults still 15). A class missed in the LAST WEEK OF
//   TERM (the 7 days up to the term's End) can be swapped into the same term OR the next term, and if it's banked it is
//   kept into the next term and lasts until the end of that term. The app gets `carry`: per term, the first day of its
//   last week, the next term and its end. Next term's classes are sent too (once they're in the Classes tab).
// v10 (27-Nov-2026): "HAVE I PAID?" (Chris, from the adult testers). For each of the family's places this term it sends
//   the term fee (Classes › Fee), what's been paid (Payments tab, added up by EnrolmentID) and one of:
//   paid (paid in full, or Carla ticked Fully paid), half (paid at least half the fee and we're still in Block One or half
//   term – families can pay per half term, so they owe nothing yet) or owing (with the amount). Absent students are treated
//   like everyone else (Chris, 21:00). ADULTS get one free skip a term (Chris, 21:00): paying one class less (Fee ÷ Weeks,
//   e.g. £396 − £33 = £363) counts as paid in full, and half less one class counts for Block One. `skip` = that class price.
//   Same "fully paid" rules as the Rocker: FullyPaid Yes = settled; No = go by the amounts; blank = automatic.
// v9 (26-Nov-2026): students marked Absent can log in and swap like everyone else (Carla). They already held their
//   place in the class numbers, so nothing else changes.
// v8 (26-Nov-2026): sends the term dates (this term and later ones, from the TermDates tab) for the app's
//   "Term dates" button: start, end, half term and any days off.
// v28 (10-Dec-2026, Chris): a place's student can be given as S#### (new StudentID column) as well as the old P#### PersonID.
// v7 (26-Nov-2026): FASTER. The sheets that rarely change (Settings, Classes, TermDates, Sessions, Enrolments and the
//   two registration forms) are remembered, and only read again when Google Drive says one of the three spreadsheets
//   has changed since (the Drive advanced service, "see file details" only). The Swaps tab is always read fresh.
//   If the Drive check isn't available it falls back to remembering for 5 minutes. Needs, in appsscript.json:
//   "oauthScopes": [".../auth/spreadsheets", ".../auth/drive.metadata.readonly"] and the Drive (v3) advanced service.
// v6 (26-Nov-2026): SWAPS LAST ONE TERM (Chris): the new class must be in the same term as the missed class, and
//   banked (owed) swaps from an earlier term are no longer sent to the app - they're cleared when a new term starts.
// v3 (25-Nov-2026): SWAPS ARE SAVED for real families (action=change): a new swap, "book later" (owed), booking or
//   changing the class for an owed/booked swap, cancelling a swap, or turning a booked one back into owed. Every change
//   is checked again here (the family's own child and class, the date hasn't started, space in the class, a term the
//   child is in, within a year) while holding a lock, so two families can't take the last place. Rows go in the Swaps
//   tab with the note "My Red Robin app" and show in the Rocker's Swaps tab. Test families (…@redrobin.test) are never saved.
// v2 (25-Nov-2026): make-ups can be in any term within a year of the missed class (owed swaps last a year),
//   but only in terms the student is in a class (not Left/Absent) - "still an active Red Robin student".
// v1 (24-Nov-2026): READ ONLY. Swaps made in the app are a demo for now - nothing is written to the
// Swaps tab. The only thing it ever writes is a new row in PortalLinks when someone logs in by email
// for the first time (their personal code), so the app can remember them.
//
// Set up (Carla, once):
//   1. Go to script.google.com > New project. Name it "Red Robin Swaps bridge".
//   2. Paste this over everything in Code.gs. Save.
//   3. Run > choose "setup" > Run. Allow it (it's Carla's own script: Advanced > Go to … > Allow).
//      This also makes the PortalLinks tab: one personal link code per family email.
//   4. Deploy > New deployment > type: Web app.
//        Description: Red Robin Swaps bridge
//        Execute as: Me (the Red Robin Google account)
//        Who has access: Anyone
//      Deploy, then copy the "Web app URL" (ends in /exec) and send it to Chris.
//   After a code change: Deploy > Manage deployments > pencil > Version: New version > Deploy (same URL).
//
// v27 (10-Dec-2026): SIGN-IN PAUSE MUCH LESS LIKELY (Carla). Everyone's sign-in pauses only after 100 wrong emails or codes
//   in 10 minutes from anywhere (was 30), so a busy launch can't lock all families out. Per-email limits unchanged.
// v25 (09-Dec-2026): CARLA'S OWN DEVICES DON'T NEED A CODE (Carla, 11:17). When Carla signs in with a code and ticks "Keep me
// signed in", that device is given a device key (kept 1 year, renewed every time it's used). Typing her email on that device
// again – even after Sign out – starts her admin session straight away, no code. New or unticked devices still get a code.
// To make every device ask for a code again, run forgetDevices() from the editor.
// v24 (09-Dec-2026): THE SAME TAP ARRIVING TWICE (Carla). The app (0.19.1) sends a reference (rid) with each change; if the same
// reference arrives again within 10 minutes it gets the first answer instead of a confusing error, and AppLog says "Same tap
// arrived twice – the repeat was ignored". Older apps send no rid and work exactly as before.
// v23b (09-Dec-2026): v23 (children recognised by their Rocker student record) merged with v22b (90-day "Keep me signed in").
// v22b (09-Dec-2026): "Keep me signed in" for Carla now lasts 90 days instead of 30 (Carla's request). Nothing else changed.
// v22 (08-Dec-2026): CARLA CAN VIEW AS ANY PARENT, AND NO MORE TEST FAMILIES (Chris, 10:42-10:46).
//   An admin email (Settings tab, row "AdminEmails", several separated by ";"; carla@redrobinart.co.uk if the row is missing)
//   signs in with the emailed code like anyone else, then gets an ADMIN SESSION: a random key kept in this script's
//   properties (12 hours, or 30 days if "Keep me signed in" was ticked). With it the app can list the parents
//   (action=parents), open any family (action=family&as=email) and make real swaps as them. Everything Carla does that
//   way is logged in AppLog as Source "App (Carla)" and Family "Carla as …", and her Swaps rows say "(Carla as family)".
//   The made-up test families (test1@ … test4@redrobin.test) and the Chris/Carla test inboxes are gone.
// v21 (04-Dec-2026): ACTIVITY LOG (Chris, 16:54). Every sign-in step and every swap action (including ones that fail) adds a
//   row to the AppLog tab, shown in the Rocker's Swaps › Log: code requested, unknown email, wrong / expired code, signed
//   in, swapped, banked, booked a banked swap, changed a booking, cancelled. Just opening the app is NOT logged. Test
//   families are logged too, marked TEST (their swaps are still never saved). Logging never stops the app working.

const DB_ID         = '1U6ra-LmwQIFJKGtI0f1nuP6sAnjama4Zq36TQalptYk'; // Red Robin Database
const FORM_ID       = '1rasCtoX6Ox8ZBqulykS8HJN6GjzygfbSYYgqSmfvKzA'; // Children's registration form responses
const ADULT_FORM_ID = '13Wk9b8XW0j5F9cLkwK7_6pi06fcCl2TOfMuYc9AVBec'; // Adults' registration form responses
const LINKS_TAB     = 'PortalLinks';                                   // Email | Code | Created | Note
const VERSION = 'bridge v28 (10-Dec-2026)';
// v18 (03-Dec-2026): ONE-TIME EMAIL CODE. Signing in with an email (not a saved link code) now emails a 6-digit code
// that must be typed in. Phones already signed in keep working (they use their saved link code). Codes last 15 minutes,
// 5 wrong tries kills a code, at most 5 codes per email an hour, a new code at most once a minute.
const OTP_ON        = true;
const OTP_MINS      = 15;
// ---------------- admin: Carla viewing as a parent (v22) ----------------

const ADMIN_DEFAULT = 'carla@redrobinart.co.uk';
const ADMIN_HOURS = 12, ADMIN_REMEMBER_DAYS = 90; // v22b: was 30
const DEVICE_DAYS = 365; // v25: Carla's own devices skip the emailed code
function devStart_(email) { const t = newCode_() + newCode_(); PropertiesService.getScriptProperties().setProperty('dev_' + t, JSON.stringify({ email: email, exp: Date.now() + DEVICE_DAYS * 864e5 })); return t; }
function devOk_(token, email) { // a device key for this admin email that hasn't run out (renewed when used)
  token = String(token || '').trim(); if (!/^[a-z0-9]{32}$/.test(token)) return false;
  const props = PropertiesService.getScriptProperties(); let s = null; try { s = JSON.parse(props.getProperty('dev_' + token) || 'null'); } catch (e) {}
  if (!s || s.email !== email || !(s.exp > Date.now()) || !isAdmin_(email)) return false;
  try { s.exp = Date.now() + DEVICE_DAYS * 864e5; props.setProperty('dev_' + token, JSON.stringify(s)); } catch (e) {}
  return true;
}
function forgetDevices() { const props = PropertiesService.getScriptProperties(), all = props.getProperties(); let n = 0; Object.keys(all).forEach(function (k) { if (k.indexOf('dev_') === 0) { props.deleteProperty(k); n++; } }); Logger.log(n + ' devices forgotten – every device will ask for a code again.'); }
function admins_() {   // Settings › AdminEmails (";" between several); the default if the row is missing or blank
  let v = '';
  try { (static_().Settings || []).forEach(function (r) { if (String(r.Setting || '').trim() === 'AdminEmails') v = String(r.Value || ''); }); } catch (e) {}
  const list = String(v || ADMIN_DEFAULT).split(/[;,\s]+/).map(normEmail_).filter(function (e) { return e.indexOf('@') > 0; });
  return list.length ? list : [ADMIN_DEFAULT];
}
function isAdmin_(email) { return admins_().indexOf(normEmail_(email)) >= 0; }
function adminStart_(email, remember) {   // a new admin session after the emailed code was right
  const token = newCode_() + newCode_(), days = remember ? ADMIN_REMEMBER_DAYS : ADMIN_HOURS / 24;
  PropertiesService.getScriptProperties().setProperty('adm_' + token, JSON.stringify({ email: email, exp: Date.now() + days * 864e5 }));
  adminTidy_();
  return token;
}
function admin_(token) {   // the admin's email if the session key is good (still an admin, not run out), else ''
  token = String(token || '').trim(); if (!/^[a-z0-9]{32}$/.test(token)) return '';
  let s = null; try { s = JSON.parse(PropertiesService.getScriptProperties().getProperty('adm_' + token) || 'null'); } catch (e) {}
  if (!s || !s.email || !(s.exp > Date.now()) || !isAdmin_(s.email)) return '';
  return s.email;
}
function adminTidy_() {   // forget sessions that have run out
  try { const props = PropertiesService.getScriptProperties(), all = props.getProperties(), now = Date.now();
    Object.keys(all).forEach(function (k) { if (k.indexOf('adm_') !== 0 && k.indexOf('dev_') !== 0) return; let s = null; try { s = JSON.parse(all[k]); } catch (e) {} if (!s || !(s.exp > now)) props.deleteProperty(k); });
  } catch (e) {}
}
function adminOut_(p) {
  const token = String(p.adm || '').trim(), who = admin_(token);
  if (/^[a-z0-9]{32}$/.test(token)) try { PropertiesService.getScriptProperties().deleteProperty('adm_' + token); } catch (e) {}
  if (who) log_(who, '', '', 'Signed out', 'Carla signed out of view-as', 'OK', 'App (Carla)');
  return { ok: true };
}
function adminCut_() { return { ok: false, error: 'admin', message: 'Please sign in again.' }; }
// Everyone who can sign in now (a place this term or next), one row per email, for Carla's search box
function parents_(p) {
  const who = admin_(p.adm); if (!who) return adminCut_();
  const d = data_(), by = {};
  d.students.forEach(function (s) {
    if (!(d.enrolByRef[s.ref] || d.nextByRef[s.ref])) return;
    s.emails.forEach(function (e) { if (e.indexOf('@') < 0) return; (by[e] = by[e] || {}); by[e][s.name] = s.adult; });
  });
  const names = {};   // the parent's own name, from the household card in the Rocker (Contacts: Name/Email and Name2/Email2)
  try { const sh = db_().getSheetByName('Contacts');
    if (sh) objects_(sh.getDataRange().getDisplayValues()).forEach(function (c) {
      if (String(c.Archived || '').trim()) return;
      [[c.Email, c.Name], [c.Email2, c.Name2]].forEach(function (x) { const e = normEmail_(x[0]); if (e && String(x[1] || '').trim() && !names[e]) names[e] = String(x[1]).trim(); });
    });
  } catch (e) {}
  const list = Object.keys(by).map(function (e) {
    const kids = Object.keys(by[e]).sort(), adult = kids.every(function (k) { return by[e][k]; });
    return { email: e, parent: names[e] || '', kids: kids, label: kids.length === 1 && adult ? kids[0] : surname_(kids[0]) + ' family' };
  }).sort(function (a, b) { return a.label.localeCompare(b.label) || a.email.localeCompare(b.email); });
  return { ok: true, version: VERSION, admin: who, parents: list };
}

// ---------------- activity log (v21) ----------------

const LOG_TAB  = 'AppLog';
const LOG_HEAD = ['When', 'Source', 'Test', 'Email', 'Family', 'Child', 'Event', 'Details', 'Result'];
// One row in AppLog. Never throws: a problem with the log must not stop a family signing in or swapping.
// v22: source is "App" (a family) or "App (Carla)" (Carla viewing as a family); the Test column is no longer filled in.
function log_(email, family, child, event, details, result, source) {
  try {
    const ss = db_(); let sh = ss.getSheetByName(LOG_TAB);
    if (!sh) { sh = ss.insertSheet(LOG_TAB); sh.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]); sh.setFrozenRows(1); sh.getRange('A2:A').setNumberFormat('@'); }   // When kept as text
    email = normEmail_(email);
    sh.appendRow([Utilities.formatDate(new Date(), 'Europe/London', 'dd-MMM-yyyy HH:mm:ss'), source || 'App', '',
      email, family || '', child || '', event, details || '', result || 'OK']);
  } catch (e) { try { Logger.log('log_ failed: ' + e); } catch (e2) {} }
}
// "Wed 09-Dec 4.30pm" for a class on a date (yyyy-mm-dd)
function clsLbl_(d, cid, iso) {
  const c = (d.byId || {})[cid] || {}, m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [c.Day, c.Time].filter(String).join(' ') || String(cid || '');
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][t.getUTCDay()] + ' ' + m[3] + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2] - 1] + (c.Time ? ' ' + c.Time : '');
}

// ---------------- web entry points ----------------

function doGet(e) {
  const p = (e && e.parameter) || {};
  let out;
  try {
    if (p.action === 'ping') out = { ok: true, version: VERSION };
    else if (p.action === 'family') out = family_(p);
    else if (p.action === 'verify') out = verify_(p);
    else if (p.action === 'change') out = change_(p);
    else if (p.action === 'parents') out = parents_(p);        // v22: Carla's search list
    else if (p.action === 'adminout') out = adminOut_(p);      // v22: Carla signs out
    else out = { ok: false, error: 'unknown' };
  } catch (err) {
    out = { ok: false, error: 'server', message: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Run once from the editor so Google asks for permission, and to check everything can be read.
function setup() {
  links_();
  const d = data_();
  Logger.log('OK: ' + d.term + ', ' + d.classes.length + ' classes, ' + d.students.length + ' students. ' + VERSION);
  makeLinks();   // a personal link code for every email of a student in this term's classes (PortalLinks tab)
}

// ---------------- the family answer ----------------

function family_(p, verified) {
  const code = String(p.code || '').trim(), email = normEmail_(p.email), as = normEmail_(p.as);
  // v22: Carla opening a family from her search box (needs a good admin session)
  let admin = '';
  if (as) { admin = admin_(p.adm); if (!admin) return adminCut_(); }
  if (!code && !email && !as) return { ok: false, error: 'missing' };
  // v22: an admin email always gets an emailed code (even if it's also a family's email); the right code starts an admin session (verify_)
  if (email && !code && !verified && isAdmin_(email)) {
    if (devOk_(p.dev, email)) { // v25: one of Carla's own devices – no code needed
      const adm = adminStart_(email, true);
      log_(email, 'Carla (admin)', '', 'Signed in', 'Her own device – no code needed (can view as any parent, ' + ADMIN_REMEMBER_DAYS + ' days on this device)', 'OK', 'App (Carla)');
      const out = parents_({ adm: adm }); out.adm = adm; out.remember = true; return out;
    }
    if (!slowDown_()) return { ok: false, error: 'busy' }; return sendOtp_(email, null, true);
  }
  if (email && !slowDown_()) return { ok: false, error: 'busy' };
  let who = as || email;
  if (code) {
    const row = links_().filter(function (r) { return r.code === code; })[0];
    if (!row) return { ok: false, error: 'badcode' };
    who = row.email;
  }
  let d = data_();
  let fam = realFamily_(d, who);
  if (!fam && (email || as)) { d = data_(true); fam = realFamily_(d, who); }   // v7: a new registration since the 5-minute store was made
  if (!fam) {
    if (as) return { ok: false, error: 'notfound' };
    if (email) { failed_(); log_(email, '', '', 'Unknown email', 'Not on a registration form or household card', 'Not found'); }
    return { ok: false, error: code ? 'badcode' : 'notfound' };
  }
  // v18: an email sign-in needs the code emailed to that address first
  if (OTP_ON && email && !code && !verified) return sendOtp_(email, fam);
  if (email && !code) log_(email, fam.label, kidNames_(fam), 'Signed in', 'Code accepted', 'OK');   // v21
  if (as) log_(who, 'Carla as ' + fam.label, kidNames_(fam), 'Viewed as family', 'Opened by ' + admin, 'OK', 'App (Carla)');   // v22
  const myCode = code || codeFor_(who, as ? 'Made when Carla viewed as this family' : '');
  const used = {}; fam.kids.forEach(function (k) { k.enr.concat(k.next || []).forEach(function (x) { used[x.cid] = 1; }); });
  const groups = {}; Object.keys(used).forEach(function (cid) { groups[groupOf_(d.byId[cid])] = 1; });
  const refs = {}; fam.kids.forEach(function (k) { refs[k.ref] = 1; });
  const swaps = d.swaps.filter(function (w) { return refs[w.sid]; });
  swaps.forEach(function (w) { used[w.from] = 1; if (w.to) used[w.to] = 1; });
  // classes they could swap into: this term or next term (v13: a Block Two swap can go into next term's Block One); same group, with a date still to come
  const nextT = (d.carry[d.term] || {}).next || '';
  const classes = d.all.filter(function (c) {
    if (used[c.ClassID]) return true;
    if (!groups[groupOf_(c)] || (String(c.Term) !== String(d.term) && String(c.Term) !== String(nextT))) return false;
    return (d.sessions[c.ClassID] || []).some(function (x) { return x >= d.today; });
  });
  const sessions = {}, counts = {};
  classes.forEach(function (c) {
    sessions[c.ClassID] = d.sessions[c.ClassID] || [];
    const n = d.base[c.ClassID] || 0, row = {};
    sessions[c.ClassID].forEach(function (iso) { row[iso] = n + (d.swapDelta[c.ClassID + '|' + iso] || 0); });
    counts[c.ClassID] = row;
  });
  return {
    ok: true, version: VERSION, code: myCode, term: d.term, termEnd: d.termEnd, termDates: d.termDates, carry: d.carry, blocks: d.blocks,
    family: { label: fam.label, adult: fam.adult, kids: fam.kids }, viewAs: !!as,
    classes: classes.map(function (c) { return { ClassID: c.ClassID, Term: c.Term, Type: c.Type, Day: c.Day, Time: c.Time, Group: c.Group, Fee: c.Fee, Weeks: c.Weeks, Capacity: c.Capacity, Max: maxFor_(d, c), Sort: c.Sort }; }),
    sessions: sessions, counts: counts, swaps: swaps, pay: pay_(d, fam)
  };
}

// ---------------- "Have I paid?" (v10) ----------------

// One line per place this term: { ref, cid, fee, paid, status: paid|half|owing, toPay (full fee − paid), half, skip }
function pay_(d, fam) {
  const td = d.td || {}, halfEnd = iso_(td.HalfTermEnd), inBlockOne = !!halfEnd && d.today <= halfEnd;   // Block One and half term itself
  return fam.kids.reduce(function (out, k, i) {
    (k.enr || []).forEach(function (x) {
      const c = d.byId[x.cid]; if (!c) return;
      const fee = num_(c.Fee), half = Math.round(fee / 2 * 100) / 100, wk = num_(c.Weeks);
      const skip = isAdultClass_(c) && wk > 1 ? Math.round(fee / wk * 100) / 100 : 0;   // adults' one free skip a term
      const e = d.enrolById[x.eid] || {}, paid = Math.round((d.paid[x.eid] || 0) * 100) / 100;
      const tick = String(e.FullyPaid || '').trim().toLowerCase(), old = num_(e.FeeDue);
      let st;
      if (fee <= 0 || paid >= fee - skip - 0.005 || tick === 'yes' || (!tick && old > 0 && old < fee && paid >= old - 0.005)) st = 'paid';
      else if (inBlockOne && paid >= half - skip - 0.005) st = 'half';                                       // paid for Block One: nothing owed yet
      else st = 'owing';
      out.push({ ref: k.ref, cid: x.cid, fee: fee, paid: paid, status: st, toPay: st === 'owing' || st === 'half' ? Math.max(0, Math.round((fee - paid) * 100) / 100) : 0, half: half, skip: skip, blockOne: inBlockOne });
    });
    return out;
  }, []);
}

function kidNames_(fam) { return ((fam || {}).kids || []).map(function (k) { return k.name; }).join(', '); }

function realFamily_(d, email) {
  // v17 (Chris, 03-Dec-2026): students with a place next term only (new starters) can sign in too – they see when their classes start
  const kids = d.students.filter(function (s) { return s.emails.indexOf(email) >= 0 && (d.enrolByRef[s.ref] || d.nextByRef[s.ref]); })
    .map(function (s) { return { ref: s.ref, name: s.name, adult: s.adult, enr: d.enrolByRef[s.ref] || [], next: d.nextByRef[s.ref] || [], terms: Object.keys(d.termsByRef[s.ref] || {}), own: Object.keys(d.ownByRef[s.ref] || {}) }; })
    .sort(function (a, b) { return a.name.localeCompare(b.name); });
  if (!kids.length) return null;
  const adult = kids.every(function (k) { return k.adult; });
  return { label: kids.length === 1 && adult ? kids[0].name : surname_(kids[0].name) + ' family', adult: adult, kids: kids };
}

// ---------------- saving a swap (v3) ----------------

const SWAP_HEAD = ['SwapID', 'Term', 'EnrolmentID', 'Ref', 'Name', 'FromClass', 'FromDate', 'ToClass', 'ToDate', 'Status', 'Note', 'Created'];
const MAX_ = { Children: 17, Adults: 16 };   // v12: children = students + 3 up to 17; adults 16 (Chris, 29-Nov 20:03)
function maxFor_(d, c) {   // the most people in this class on one date (swaps included)
  const cap = num_(c.Capacity); if (cap > 0) return cap;
  if (isAdultClass_(c)) return MAX_.Adults;
  return Math.min((d.base[c.ClassID] || 0) + 3, MAX_.Children);
}

// v21: every change is logged (AppLog), whether it worked or not
const OP_NAMES_ = { swap: 'Swapped', later: 'Banked a swap', book: 'Booked a banked swap', toowed: 'Cancelled booking – back to banked', cancel: 'Cancelled a swap' };
function change_(p) {
  const L = { email: '', fam: '', child: '', event: OP_NAMES_[String(p.op || '')] || ('Change: ' + String(p.op || '?')), details: '', src: '' };
  let out;
  try { out = changeCore_(p, L); }
  catch (err) { log_(L.email, L.fam, L.child, L.event, L.details, 'Error: ' + String(err && err.message || err), L.src); throw err; }
  if (L.repeat) { log_(L.email, L.fam, L.child, L.event, L.details, 'Same tap arrived twice – the repeat was ignored', L.src); return out; } // v24
  log_(L.email, L.fam, L.child, L.event, L.details, out.ok ? 'OK' : (out.error === 'admin' ? 'Carla\'s sign-in had run out' : out.error === 'badcode' ? 'Sign-in not recognised' : (out.message || out.error)), L.src);
  return out;
}
// What the family asked for, from the request itself (used for failures before a row is found)
function describe_(d, p, fam) {
  const kid = ((fam || {}).kids || []).filter(function (k) { return k.enr.concat(k.next || []).some(function (x) { return x.eid === p.eid; }); })[0];
  const enr = kid && kid.enr.concat(kid.next || []).filter(function (x) { return x.eid === p.eid; })[0];
  const from = (enr && enr.cid) || p.from || '';
  const out = from && p.fd ? clsLbl_(d, from, String(p.fd)) : '';
  const inn = p.to && p.td ? clsLbl_(d, p.to, String(p.td)) : '';
  return { child: kid ? kid.name : '', details: p.op === 'swap' ? 'Out ' + out + ' → in ' + inn : p.op === 'later' ? 'Missing ' + out + ' – banked' : inn ? 'To ' + inn : '' };
}

function changeCore_(p, L) {
  const code = String(p.code || '').trim();
  const row = code && links_().filter(function (r) { return r.code === code; })[0];
  if (!row) { L.details = 'Unknown sign-in link'; return { ok: false, error: 'badcode' }; }
  L.email = row.email;
  // v22: a change sent with Carla's admin key is made by Carla as the family; a key that has run out saves nothing
  const admin = p.adm ? admin_(p.adm) : '';
  if (p.adm) { L.src = 'App (Carla)'; if (!admin) return adminCut_(); }
  const by = admin ? ' by Carla' : '';
  // v24 (09-Dec-2026): THE SAME TAP ARRIVING TWICE. A phone sometimes sends the same request twice in the same second; the
  // second used to fail with a confusing message ("That class has already started…") even though the first had worked.
  // The app now sends a reference (rid) with every confirmed tap; a repeat of the same reference gets the first one's answer.
  const rid = String(p.rid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 40), cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  let res;
  try {
    let prev = null; if (rid) try { prev = cache.get('rid_' + rid); } catch (e) {}
    if (prev) { L.repeat = true; const o = JSON.parse(prev); res = o.res; L.fam = o.fam || ''; L.child = o.child || ''; L.details = o.details || ''; }
    else {
      res = changeLocked_(p, L, row, admin, by);
      if (rid) try { cache.put('rid_' + rid, JSON.stringify({ res: res, fam: L.fam, child: L.child, details: L.details }), 600); } catch (e) {}
    }
  } finally { lock.releaseLock(); }
  if (!res.ok) return res;
  return { ok: true, data: family_({ code: code }) };
}
// The change itself, made while holding the lock (v24: split out of changeCore_, otherwise unchanged)
function changeLocked_(p, L, row, admin, by) {
  const d = data_(), fam = realFamily_(d, row.email);
  if (!fam) { L.details = 'Email no longer matches a current student'; return { ok: false, error: 'badcode' }; }
  L.fam = (admin ? 'Carla as ' : '') + fam.label; const ds = describe_(d, p, fam); L.child = ds.child; L.details = ds.details;
  const kids = {}; fam.kids.forEach(function (k) { kids[k.ref] = k; });
  const sh = db_().getSheetByName('Swaps');
  if (!sh) throw new Error('No Swaps tab in the database.');
  const op = String(p.op || '');
  const fail = function (error, message) { return { ok: false, error: error, message: message }; };
  const started = function (cid, iso) { return startsAt_(d.byId[cid], iso) <= nowLondon_(); };
  const isSession = function (cid, iso) { return (d.sessions[cid] || []).indexOf(iso) >= 0; };
  const places = function (cid, iso) { return (d.base[cid] || 0) + (d.swapDelta[cid + '|' + iso] || 0); };
  const maxOf = function (c) { return maxFor_(d, c); };
  const checkTarget = function (kid, fromCid, fd, to, td) {   // can this child come to class `to` on `td` instead?
    const c = d.byId[to], own = d.byId[fromCid];
    if (!c || !own || groupOf_(c) !== groupOf_(own)) return 'That class isn\'t available.';
    if (noSwapTo_(c)) return 'That class isn\'t available for swaps.';   // the children's Sunday 3pm GCSE class (Chris, 25-Nov 19:57)
    if (kid.enr.some(function (x) { return x.cid === to; }) || (kid.own || []).indexOf(to) >= 0) return 'That\'s already one of their own classes.';
    if (!isSession(to, td) || started(to, td)) return 'That class has already started or isn\'t running.';
    if ((kid.terms || []).indexOf(c.Term) < 0 && Object.keys(d.termsByRef[kid.ref] || {}).indexOf(c.Term) < 0) return 'They aren\'t booked into that term.';
    const win = window_(d.blocks, fd);   // v13: this half term or the next
    if (!win || td > win.by || (String(c.Term) !== String(own.Term) && String(c.Term) !== String(win.nextTerm))) return 'Swaps can be used up to ' + ukDate_(win ? win.by : '') + ' (this half term or the next).';
    if (places(to, td) >= maxOf(c)) return 'full';
    return '';
  };
  const find = function (id) {   // a swap in the Swaps tab that belongs to this family
    const sid = String(id || '').replace(/^R/, ''), vals = sh.getDataRange().getDisplayValues(), h = vals[0];
    for (let i = 1; i < vals.length; i++) if (String(vals[i][0]) === sid) {
      const o = {}; h.forEach(function (k, j) { o[k] = vals[i][j]; }); o._row = i + 1;
      o._kid = d.keyOfPlace(d.enrolById[o.EnrolmentID] || { Ref: o.Ref });   // v23
      return kids[o._kid] && /^(booked|owed)/i.test(o.Status) ? o : null;
    }
    return null;
  };
  const stamp = Utilities.formatDate(new Date(), 'Europe/London', 'dd-MMM-yyyy HH:mm');
  if (op === 'swap' || op === 'later') {
    const placesOf = function (k) { return k.enr.concat(k.next || []); };   // v15: this term's or next term's place
    const kid = fam.kids.filter(function (k) { return placesOf(k).some(function (x) { return x.eid === p.eid; }); })[0];
    if (!kid) return fail('bad', 'That child isn\'t in this family.');
    const enr = placesOf(kid).filter(function (x) { return x.eid === p.eid; })[0], from = enr.cid, fd = String(p.fd || '');
    if (p.from && p.from !== from) return fail('bad', 'That isn\'t their class.');
    if (!isSession(from, fd) || started(from, fd)) return fail('closed', 'That class has already started, so it can\'t be swapped.');
    if (d.allSwaps.some(function (w) { return w.eid === p.eid && w.fd === fd; })) return fail('dup', 'That class has already been swapped.');
    if (op === 'swap') { const why = checkTarget(kid, from, fd, p.to, p.td); if (why) return why === 'full' ? fail('full', 'Sorry – that class has just filled up.') : fail('bad', why); }
    sh.appendRow([newSwapId_(), d.byId[from].Term, p.eid, String((d.enrolById[p.eid] || {}).Ref || '').trim() || kid.ref, kid.name, from, ukDate_(fd), op === 'swap' ? p.to : '', op === 'swap' ? ukDate_(p.td) : '',
      op === 'swap' ? 'Booked' : 'Owed', admin ? 'My Red Robin app (Carla as family)' : 'My Red Robin app', stamp]);
  } else if (op === 'book' || op === 'toowed' || op === 'cancel') {
    const w = find(p.id); if (!w) return fail('gone', 'That swap has changed – please refresh.');
    const kid = kids[w._kid], fd = iso_(w.FromDate), td = iso_(w.ToDate);
    const missed = fd ? clsLbl_(d, w.FromClass, fd) : 'missed class not known', was = td ? clsLbl_(d, w.ToClass, td) : '';   // v21: for the log
    L.child = kid ? kid.name : w.Name;
    if (op === 'book') {
      const now = p.to && p.td ? clsLbl_(d, p.to, String(p.td)) : '';
      if (/^booked/i.test(w.Status)) { L.event = 'Changed a booking'; L.details = 'Missing ' + missed + ': ' + was + ' → ' + now; }
      else L.details = 'Missing ' + missed + ' → in ' + now;
      if (/^booked/i.test(w.Status) && td && started(w.ToClass, td)) return fail('closed', 'That class has already started, so it can\'t be changed.');
      const why = checkTarget(kid, w.FromClass, fd || iso_(w.Created), p.to, p.td); if (why) return why === 'full' ? fail('full', 'Sorry – that class has just filled up.') : fail('bad', why);
      sh.getRange(w._row, 8, 1, 4).setValues([[p.to, ukDate_(p.td), 'Booked', noteAdd_(w.Note, 'changed in the app' + by + ' ' + stamp)]]);
    } else if (op === 'toowed') {
      L.details = 'Missing ' + missed + ': no longer coming ' + was + ' – banked again';
      if (!/^booked/i.test(w.Status) || started(w.ToClass, td)) return fail('closed', 'That class has already started, so it can\'t be cancelled.');
      sh.getRange(w._row, 8, 1, 4).setValues([['', '', 'Owed', noteAdd_(w.Note, 'class cancelled in the app' + by + ' ' + stamp)]]);
    } else {
      L.details = 'Missing ' + missed + (was ? ' (was coming ' + was + ')' : ' (banked)') + ' – now coming to their own class';
      if (started(w.FromClass, fd) || (/^booked/i.test(w.Status) && td && started(w.ToClass, td))) return fail('closed', 'Too late to cancel this swap.');
      sh.getRange(w._row, 10, 1, 2).setValues([['Cancelled', noteAdd_(w.Note, 'cancelled in the app' + by + ' ' + stamp)]]);
    }
  } else return fail('bad', 'Unknown change.');
  SpreadsheetApp.flush();
  restamp_();
  return { ok: true };
}

function startsAt_(c, iso) {   // "2026-11-30 16:30" for a class on that date
  const m = String((c || {}).Time || '').toLowerCase().match(/(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)?/);
  let h = m ? Number(m[1]) : 0; const mi = m && m[2] ? m[2] : '00';
  if (m && m[3] === 'pm' && h < 12) h += 12; if (m && m[3] === 'am' && h === 12) h = 0;
  return iso + ' ' + ('0' + h).slice(-2) + ':' + mi;
}
function nowLondon_() { return Utilities.formatDate(new Date(), 'Europe/London', 'yyyy-MM-dd HH:mm'); }
function ukDate_(iso) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? m[3] + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(m[2]) - 1] + '-' + m[1] : String(iso || ''); }
function newSwapId_() { Utilities.sleep(5); return 'W' + Date.now().toString(36).toUpperCase(); }
function noteAdd_(note, more) { note = String(note || '').trim(); return note ? note + '; ' + more : 'My Red Robin app: ' + more; }

// ---------------- reading the sheets ----------------

function data_(fresh) {
  const st = static_(fresh);
  const tab = function (name) {   // v7: everything but the Swaps tab comes from the 5-minute store
    if (name !== 'Swaps' && st[name]) return st[name];
    const sh = db_().getSheetByName(name); return sh ? objects_(sh.getDataRange().getDisplayValues()) : [];
  };
  const settings = {}; tab('Settings').forEach(function (r) { settings[r.Setting] = r.Value; });
  const term = String(settings.CurrentTerm || '').trim(), today = today_();
  const all = tab('Classes').filter(function (c) { return c.ClassID && !/^workshop/i.test(c.Type); });   // every term: make-ups can be in a later term
  const byId = {}; all.forEach(function (c) { byId[c.ClassID] = c; });
  const classes = all.filter(function (c) { return c.Term === term; });
  const td = tab('TermDates').filter(function (r) { return r.Term === term; })[0];
  const termEnd = td ? iso_(td.End) : '';
  const termDates = tab('TermDates').map(function (r) {   // v8: this term and later ones, for the app's "Term dates" button
    return { term: r.Term, start: iso_(r.Start), end: iso_(r.End), halfStart: iso_(r.HalfTermStart), halfEnd: iso_(r.HalfTermEnd),
      daysOff: String(r.DaysOff || '').split(/[,;]+/).map(iso_).filter(String) };
  }).filter(function (t) { return t.term && t.start && t.end && t.end >= today; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  // v11: a swap from the last week of a term (its End and the 6 days before) can carry over into the next term
  const carry = {}, allTd = tab('TermDates').map(function (r) { return { term: r.Term, start: iso_(r.Start), end: iso_(r.End) }; })
    .filter(function (t) { return t.term && t.start && t.end; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  allTd.forEach(function (t, i) { const n = allTd[i + 1]; if (n) carry[t.term] = { from: addDays_(t.end, -6), next: n.term, nextEnd: n.end }; });
  const blocks = blocks_(tab('TermDates'));   // v13: half terms
  const sessions = {};
  tab('Sessions').forEach(function (s) {
    if (!byId[s.ClassID] || /^cancel/i.test(s.Status)) return; const day = iso_(s.Date); if (!day) return;
    (sessions[s.ClassID] = sessions[s.ClassID] || []).push(day);
  });
  Object.keys(sessions).forEach(function (k) { sessions[k] = sessions[k].filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(); });
  const base = {}, enrolByRef = {}, enrolById = {}, termsByRef = {}, ownByRef = {}, nextByRef = {};
  const keys = st.keys || { ref: {}, pid: {} };   // v23: a place belongs to a Rocker student (PersonID first, then its Ref)
  const keyOfPlace = function (e) { e = e || {}; const r = String(e.Ref || '').trim(); return keys.pid[String(e.StudentID || e.PersonID || '').trim()] || keys.ref[r] || r; };   // v28: the place's StudentID (or the old PersonID column)
  const nextT = (carry[term] || {}).next || '';   // v15: next term's places too, so a family can swap ahead (Chris, 01-Dec)
  tab('Enrolments').forEach(function (e) {
    if (!byId[e.ClassID]) return;
    enrolById[e.EnrolmentID] = e;
    if (/^left/i.test(e.Status)) return;
    base[e.ClassID] = (base[e.ClassID] || 0) + 1;                                         // places taken, any term – Absent students still hold their place, like the Rocker (Chris, 25-Nov 20:03)
    const ref = keyOfPlace(e); if (!ref) return;
    (termsByRef[ref] = termsByRef[ref] || {})[e.Term] = 1;
    (ownByRef[ref] = ownByRef[ref] || {})[e.ClassID] = 1;                                     // v11: their own classes in any term (not a swap target)                                   // terms they're active in: swaps can only go there
    if (e.Term !== term) { if (nextT && e.Term === nextT) (nextByRef[ref] = nextByRef[ref] || []).push({ eid: e.EnrolmentID, cid: e.ClassID }); return; }
    (enrolByRef[ref] = enrolByRef[ref] || []).push({ eid: e.EnrolmentID, cid: e.ClassID }); // who's in this term's classes
  });
  // swaps already in the Swaps tab (made by Carla from WhatsApp): they change the numbers, and the family's own are shown.
  // A family sees this term's swaps plus older ones still open: owed for a year, booked until the make-up has happened.
  const swaps = [], swapDelta = {}, allSwaps = [];
  tab('Swaps').forEach(function (r) {
    const e = enrolById[r.EnrolmentID];
    if (!r.SwapID || /^cancel/i.test(r.Status) || !e || !byId[r.FromClass]) return;
    const booked = /^booked/i.test(r.Status), owed = /^owed/i.test(r.Status);
    if (!booked && !owed) return; if (booked && !byId[r.ToClass]) return;
    const w = { id: 'R' + r.SwapID, eid: r.EnrolmentID, sid: keyOfPlace(e), from: r.FromClass, fd: iso_(r.FromDate) || '',
      to: booked ? r.ToClass : '', td: booked ? (iso_(r.ToDate) || '') : '', status: booked ? 'booked' : 'owed', real: true, cur: e.Term === term };
    w.wd = w.fd || iso_(r.Created);                                                                // v16: a banked swap with no missed date counts from the day it was banked
    const win = window_(blocks, w.wd); w.by = win ? win.by : '';                                  // v13: usable up to the end of the next half term
    if (!w.cur && owed && w.by && w.by >= today) w.cur = true;                                     // ...so a banked one is kept until then
    allSwaps.push(w);
    if (booked) swapDelta[w.to + '|' + w.td] = (swapDelta[w.to + '|' + w.td] || 0) + 1;
    swapDelta[w.from + '|' + w.fd] = (swapDelta[w.from + '|' + w.fd] || 0) - 1;
    if (w.cur || (booked && w.td >= today)) swaps.push(w);   // v6: last term's banked swaps are cleared
  });
  const paid = st.paid || {};   // v10: money paid per EnrolmentID
  return { carry: carry, blocks: blocks, td: td, paid: paid, enrolById: enrolById, term: term, termEnd: termEnd, termDates: termDates, today: today, classes: classes, all: all, byId: byId, sessions: sessions, base: base, enrolByRef: enrolByRef, termsByRef: termsByRef, ownByRef: ownByRef, swaps: swaps, allSwaps: allSwaps, swapDelta: swapDelta, students: st.students, nextByRef: nextByRef, nextTerm: nextT, keyOfPlace: keyOfPlace };
}

// Every student on the two registration forms, with the emails on their row. Columns are found by their heading.
function students_() {
  const out = [];
  const read = function (id, tabName) { const sh = SpreadsheetApp.openById(id).getSheetByName(tabName); return sh ? sh.getDataRange().getDisplayValues() : []; };
  const col = function (head, re, not) { for (let i = 0; i < head.length; i++) { const h = norm_(head[i]); if (re.test(h) && !(not && not.test(h))) return i; } return -1; };
  const kids = read(FORM_ID, 'Form Responses 1');
  if (kids.length) {
    const h = kids[0], cN = col(h, /child.?s name/), c1 = col(h, /^parent 1 e ?mail/), c2 = col(h, /^parent 2 e ?mail/);
    kids.forEach(function (r, i) {
      if (i < 2 || cN < 0 || !String(r[cN] || '').trim()) return;           // row 1 headings, row 2 Carla's test entry
      out.push({ ref: String(i - 2), name: String(r[cN]).trim(), adult: false, emails: [r[c1], r[c2]].map(normEmail_).filter(String) });
    });
  }
  const ads = read(ADULT_FORM_ID, 'Form responses 1');
  if (ads.length) {
    const h = ads[0], cN = col(h, /^name/), cE = col(h, /^e ?mail$/), cOld = col(h, /e ?mail address/);
    ads.forEach(function (r, i) {
      if (i < 1 || cN < 0 || !String(r[cN] || '').trim()) return;
      out.push({ ref: 'A' + i, name: String(r[cN]).trim(), adult: true, emails: [r[cE], r[cOld]].map(normEmail_).filter(String) });
    });
  }
  // v19 (Chris, 03-Dec-2026): the emails on the student's household card in the Rocker (Contacts: Email and Email2 – the
  // main and second person) can sign in too, as well as the ones on the registration form. Linked through Students.Refs.
  try {
    const tabRows = function (name) { const sh = db_().getSheetByName(name); return sh ? objects_(sh.getDataRange().getDisplayValues()) : []; };
    const gone = function (v) { return !!String(v || '').trim(); };   // archived or deleted
    const byC = {};
    tabRows('Contacts').forEach(function (c) { if (c.ContactID && !gone(c.Archived)) byC[c.ContactID] = [c.Email, c.Email2].map(normEmail_).filter(function (e) { return e.indexOf('@') > 0; }); });
    const byRef = {}; out.forEach(function (o) { (byRef[o.ref] = byRef[o.ref] || []).push(o); });
    tabRows('Students').forEach(function (st) {
      if (gone(st.Archived) || !byC[st.ContactID]) return;
      String(st.Refs || '').split(/[,;\s]+/).filter(String).forEach(function (ref) {
        (byRef[ref] || []).forEach(function (o) { byC[st.ContactID].forEach(function (e) { if (o.emails.indexOf(e) < 0) o.emails.push(e); }); });
      });
    });
  } catch (e) { Logger.log('Contacts emails not read: ' + e); }
  // v23 (Carla, 08-Dec-2026): children are recognised by their Rocker student record, not by a registration-form row.
  // Every form a student has filled in counts as theirs (emails merged), the household card's emails count, and a student
  // with no form at all can sign in through the card. Places and swaps are matched to the student through
  // Enrolments.PersonID (P + the StudentID's number, or the student's OldPersonID) or, failing that, the place's Ref.
  KEYS_ = { ref: {}, pid: {} };
  try {
    const tabRows2 = function (name) { const sh = db_().getSheetByName(name); return sh ? objects_(sh.getDataRange().getDisplayValues()) : []; };
    const gone2 = function (v) { return !!String(v || '').trim(); };
    const cardEm = {};
    tabRows2('Contacts').forEach(function (c) { if (c.ContactID && !gone2(c.Archived)) cardEm[c.ContactID] = [c.Email, c.Email2].map(normEmail_).filter(function (e) { return e.indexOf('@') > 0; }); });
    const formBy = {}; out.forEach(function (o) { formBy[o.ref] = o; });
    const usedForm = {}, merged = [];
    tabRows2('Students').forEach(function (r) {
      const key = String(r.StudentID || '').trim(); if (!key || gone2(r.Archived)) return;
      const refs = String(r.Refs || '').split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(String)
        .filter(function (x) { if (KEYS_.ref[x]) { Logger.log('Ref ' + x + ' is on two students: ' + KEYS_.ref[x] + ', ' + key); return false; } return true; });
      const forms = refs.map(function (x) { return formBy[x]; }).filter(Boolean);
      const emails = [];
      forms.forEach(function (o) { usedForm[o.ref] = 1; o.emails.forEach(function (e) { if (emails.indexOf(e) < 0) emails.push(e); }); });
      (cardEm[r.ContactID] || []).forEach(function (e) { if (emails.indexOf(e) < 0) emails.push(e); });
      refs.forEach(function (x) { KEYS_.ref[x] = key; });
      KEYS_.pid['P' + key.replace(/^\D+/, '')] = key; KEYS_.pid[key] = key; if (String(r.OldPersonID || '').trim()) KEYS_.pid[String(r.OldPersonID).trim()] = key;   // v28: S#### too, ready for PersonID → StudentID
      const fName = forms.map(function (o) { return o.name; }).sort(function (x, y) { return y.length - x.length; })[0];   // the fullest name on their forms
      merged.push({ ref: key, name: String(r.Name || '').trim() || fName || key,   // v26 (Carla, 09-Dec-2026): the name on their Rocker student record; their fullest form name only if the record has none
        adult: /adult/i.test(r.Type) || !!(forms[0] && forms[0].adult), emails: emails, refs: refs });
    });
    // forms not linked to any Rocker student still work as before (keyed by their form row)
    return merged.concat(out.filter(function (o) { return !usedForm[o.ref]; }));
  } catch (e) { Logger.log('Rocker students not read – using the forms only: ' + e); KEYS_ = { ref: {}, pid: {} }; }
  return out;
}
let KEYS_ = { ref: {}, pid: {} };

// ---------------- personal links ----------------

// v7: the sheets that rarely change, kept for 5 minutes (CacheService, split into pieces under the 100 KB limit)
const STATIC_SECS = 300, STATIC_LONG = 21600, STATIC_TABS = ['Settings', 'Classes', 'TermDates', 'Sessions', 'Enrolments'];
let DB_ = null, STATIC_ = null;
function db_() { return DB_ || (DB_ = SpreadsheetApp.openById(DB_ID)); }
function stamp_() {   // when the three spreadsheets were last changed (Drive), or '' if that can't be checked
  try {
    return [DB_ID, FORM_ID, ADULT_FORM_ID].map(function (id) { return Drive.Files.get(id, { fields: 'modifiedTime' }).modifiedTime; }).join('|');
  } catch (e) { return ''; }
}
function static_(fresh) {
  if (STATIC_ && !fresh) return STATIC_;
  const cache = CacheService.getScriptCache(), stamp = fresh ? stamp_() : stampCached_();
  if (!fresh) {
    const got = cacheGet_(cache, 'static');
    if (got && got.paid && got.keys && (stamp ? got.stamp === stamp : got.stamp === '')) return (STATIC_ = got);   // unchanged since it was read
  }
  const st = { stamp: stamp };
  STATIC_TABS.forEach(function (name) { const sh = db_().getSheetByName(name); st[name] = sh ? objects_(sh.getDataRange().getDisplayValues()) : []; });
  st.students = students_();
  st.keys = KEYS_;   // v23
  st.paid = {};   // v10: only the totals per place are kept, not the payment rows
  const psh = db_().getSheetByName('Payments');
  if (psh) objects_(psh.getDataRange().getDisplayValues()).forEach(function (r) { if (r.EnrolmentID) st.paid[r.EnrolmentID] = (st.paid[r.EnrolmentID] || 0) + num_(r.Amount); });
  cachePut_(cache, 'static', st, stamp ? STATIC_LONG : STATIC_SECS);
  try { cache.put('stamp1', stamp, 60); } catch (e) {}
  return (STATIC_ = st);
}
// v14: the Drive check, remembered for 60 seconds (the warm() trigger and the requests share it)
function stampCached_() {
  const cache = CacheService.getScriptCache();
  try { const s = cache.get('stamp1'); if (s !== null) return s; } catch (e) {}
  const v = stamp_(); try { cache.put('stamp1', v, 60); } catch (e) {} return v;
}
// v14: run every 5 minutes by a time-driven trigger (Triggers › warm › Time-driven › Minutes timer › Every 5 minutes)
function warm() { try { CacheService.getScriptCache().remove('stamp1'); } catch (e) {} static_(); }
function restamp_() {   // after the app writes the Swaps tab: the database file changed, but not the remembered sheets
  try { if (!STATIC_ || !STATIC_.stamp) return; const s = stamp_(); if (s && s.split('|')[1] === STATIC_.stamp.split('|')[1] && s.split('|')[2] === STATIC_.stamp.split('|')[2]) { STATIC_.stamp = s; cachePut_(CacheService.getScriptCache(), 'static', STATIC_, STATIC_LONG); try { CacheService.getScriptCache().put('stamp1', s, 60); } catch (e) {} } } catch (e) {}
}
function cacheGet_(cache, key) {
  try {
    const n = Number(cache.get(key + ':n') || 0); if (!n) return null;
    const keys = []; for (let i = 0; i < n; i++) keys.push(key + ':' + i);
    const parts = cache.getAll(keys); let txt = '';
    for (let i = 0; i < n; i++) { if (parts[keys[i]] == null) return null; txt += parts[keys[i]]; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}
function cachePut_(cache, key, obj, secs) {
  try {
    const txt = JSON.stringify(obj), size = 90000, put = {};
    let n = 0; for (let i = 0; i < txt.length; i += size) put[key + ':' + (n++)] = txt.slice(i, i + size);
    put[key + ':n'] = String(n); cache.putAll(put, secs);
  } catch (e) { /* too big or cache busy: just read the sheets next time */ }
}
function refreshCache() { static_(true); Logger.log('Refreshed. ' + VERSION); }   // run by hand after big changes, if ever needed

function links_() {
  const db = db_();
  let sh = db.getSheetByName(LINKS_TAB);
  if (!sh) { sh = db.insertSheet(LINKS_TAB); sh.appendRow(['Email', 'Code', 'Created', 'Note']); sh.setFrozenRows(1); }
  return objects_(sh.getDataRange().getDisplayValues()).map(function (r) { return { email: normEmail_(r.Email), code: String(r.Code || '').trim() }; })
    .filter(function (r) { return r.email && r.code; });
}

function codeFor_(email, note) {
  const have = links_().filter(function (r) { return r.email === email; })[0];
  if (have) return have.code;
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const again = links_().filter(function (r) { return r.email === email; })[0]; if (again) return again.code;
    const code = newCode_();
    SpreadsheetApp.openById(DB_ID).getSheetByName(LINKS_TAB).appendRow([email, code, Utilities.formatDate(new Date(), 'Europe/London', 'dd-MMM-yyyy HH:mm'), note || 'Logged in by email']);
    return code;
  } finally { lock.releaseLock(); }
}

// 16 random letters and digits (no look-alikes) - far too many to guess
// v13: every half term in date order. Block One = term start to the day before half term; Block Two = the day after half term to the end.
function blocks_(rows) {
  const out = [];
  rows.map(function (r) { return { term: r.Term, start: iso_(r.Start), end: iso_(r.End), hs: iso_(r.HalfTermStart), he: iso_(r.HalfTermEnd) }; })
    .filter(function (t) { return t.term && t.start && t.end; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; })
    .forEach(function (t) {
      if (t.hs && t.he && t.hs > t.start && t.he < t.end) { out.push({ term: t.term, start: t.start, end: addDays_(t.hs, -1) }); out.push({ term: t.term, start: addDays_(t.he, 1), end: t.end }); }
      else out.push({ term: t.term, start: t.start, end: t.end });
    });
  return out;
}
// The swap window for a class missed on `fd`: up to the end of the half term after the one it's in.
function window_(blocks, fd) {
  if (!fd || !blocks || !blocks.length) return null;
  let i = -1; blocks.forEach(function (b, j) { if (b.start <= fd) i = j; }); if (i < 0) i = 0;
  const n = blocks[i + 1] || blocks[i];
  return { by: n.end, nextTerm: n.term };
}
function addDays_(iso, n) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return ''; const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n)); return t.toISOString().slice(0, 10); }
function today_() { return Utilities.formatDate(new Date(), 'Europe/London', 'yyyy-MM-dd').slice(0, 10); }
function yearOn_(iso) { const m = String(iso || '').match(/^(\d{4})(-\d{2}-\d{2})/); return m ? (Number(m[1]) + 1) + m[2] : ''; }   // the same date a year later

function newCode_() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = '';
  const bytes = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  for (let i = 0; i < 16; i++) s += abc[parseInt(bytes.substr(i * 2, 2), 16) % abc.length];
  return s;
}

// Make one personal link per email for everyone in this term's classes (run from the editor, or by Chris).
function makeLinks() {
  const d = data_(), have = {}; links_().forEach(function (r) { have[r.email] = 1; });
  const sh = SpreadsheetApp.openById(DB_ID).getSheetByName(LINKS_TAB), now = Utilities.formatDate(new Date(), 'Europe/London', 'dd-MMM-yyyy HH:mm');
  const add = [];
  d.students.forEach(function (s) { if (!d.enrolByRef[s.ref]) return; s.emails.forEach(function (e) { if (!have[e]) { have[e] = 1; add.push([e, newCode_(), now, 'Made for the link email']); } }); });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 4).setValues(add);
  Logger.log(add.length + ' new links');
}

// ---------------- too many wrong emails ----------------

// ---------------- one-time email code (v18) ----------------

function sendOtp_(email, fam, admin) {   // v22: admin = Carla's own sign-in (the app then offers "Keep me signed in")
  const c = CacheService.getScriptCache(), key = 'otp_' + email, now = Date.now();
  const have = JSON.parse(c.get(key) || 'null'), lbl = admin ? 'Carla (admin)' : (fam || {}).label || '', kn = kidNames_(fam), src = admin ? 'App (Carla)' : '';
  if (have && now - have.at < 60000) { log_(email, lbl, kn, 'Code requested', 'Asked again within a minute – the code already sent still works', 'Not resent', src); return { ok: false, error: 'code', to: email, again: true, admin: !!admin }; }   // one sent in the last minute: use that one
  const n = Number(c.get('otpn_' + email) || 0);
  if (n >= 5) { log_(email, lbl, kn, 'Code requested', 'More than 5 codes in an hour', 'Blocked', src); return { ok: false, error: 'codelimit' }; }
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const pretty = otp.slice(0, 3) + ' ' + otp.slice(3);
  mailCode_(email, pretty);   // v20: sent through Carla's own Gmail (see mailCode_ below), not MailApp
  c.put(key, JSON.stringify({ c: otp, t: 0, at: now }), OTP_MINS * 60);
  c.put('otpn_' + email, String(n + 1), 3600);
  log_(email, lbl, kn, 'Code requested', 'Code emailed', 'OK', src);
  return { ok: false, error: 'code', to: email, admin: !!admin };
}

function verify_(p) {
  const email = normEmail_(p.email), otp = String(p.otp || '').replace(/\D/g, '');
  if (!email || !otp) return { ok: false, error: 'missing' };
  if (!slowDown_()) return { ok: false, error: 'busy' };
  const c = CacheService.getScriptCache(), key = 'otp_' + email, have = JSON.parse(c.get(key) || 'null');
  if (!have) { log_(email, '', '', 'Code entered', 'No code waiting (over ' + OTP_MINS + ' minutes old, or never sent)', 'Expired'); return { ok: false, error: 'expired' }; }
  if (have.c !== otp) {
    failed_(); have.t++;
    log_(email, '', '', 'Code entered', 'Wrong code (try ' + have.t + ' of 5)' + (have.t >= 5 ? ' – code cancelled' : ''), 'Wrong code');
    if (have.t >= 5) { c.remove(key); return { ok: false, error: 'expired' }; }
    c.put(key, JSON.stringify(have), Math.max(60, OTP_MINS * 60 - Math.round((Date.now() - have.at) / 1000)));
    return { ok: false, error: 'wrongcode' };
  }
  c.remove(key);
  if (isAdmin_(email)) {   // v22: Carla – an admin session, and the list of parents for her search box
    const remember = String(p.remember || '') === '1', adm = adminStart_(email, remember);
    log_(email, 'Carla (admin)', '', 'Signed in', 'Code accepted – can view as any parent (' + (remember ? ADMIN_REMEMBER_DAYS + ' days on this device' : ADMIN_HOURS + ' hours') + ')', 'OK', 'App (Carla)');
    const out = parents_({ adm: adm }); out.adm = adm; out.remember = remember; if (remember) out.dev = devStart_(email); return out; // v25: device key
  }
  return family_({ email: email }, true);
}

// Run once from the editor after pasting v18, so Google asks for permission to send email (then Deploy a new version).
function allowEmail() { Logger.log('Emails left today: ' + MailApp.getRemainingDailyQuota()); }

function slowDown_() { const n = Number(CacheService.getScriptCache().get('fails') || 0); return n < 100; }   // v27: more than 100 misses in 10 minutes = pause (was 30)
function failed_() { const c = CacheService.getScriptCache(), n = Number(c.get('fails') || 0) + 1; c.put('fails', String(n), 600); }

// ---------------- small helpers ----------------

function objects_(rows) {
  if (!rows || !rows.length) return [];
  const h = rows[0].map(function (x) { return String(x).trim(); });
  return rows.slice(1).map(function (r) { const o = {}; h.forEach(function (k, i) { if (k) o[k] = r[i] == null ? '' : String(r[i]); }); return o; });
}
function normEmail_(e) { return String(e || '').trim().toLowerCase(); }
function norm_(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
function num_(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[£,\s]/g, '')); return isFinite(n) ? n : 0; }
function noSwapTo_(c) {   // the children's Sunday 3pm class is the GCSE class: never a swap target
  return !isAdultClass_(c) && /^sun/i.test(String(c.Day || '')) && /^(3([.:]00)?\s*pm|15[.:]00)$/i.test(String(c.Time || '').trim());
}
function isAdultClass_(c) { return /^adult/i.test(String((c || {}).Group || '')); }
function groupOf_(c) { return isAdultClass_(c) ? 'Adults' : 'Children'; }
function mins_(c) { if (isAdultClass_(c)) return 135; const f = num_(c.Fee), w = num_(c.Weeks), rate = w > 0 && f > 60 ? f / w : f; return rate >= 30 ? 120 : 90; }
function surname_(name) { const p = String(name || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/); return p[p.length - 1] || String(name || ''); }
const MON_ = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function iso_(v) {   // 07-Sep-2026, 2026-09-07 or 07/09/2026 -> 2026-09-07
  const s = String(v || '').trim(); let m;
  const z = function (n) { return ('0' + n).slice(-2); };
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + z(m[2]) + '-' + z(m[1]);
  if ((m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{4})/)) && MON_.indexOf(m[2].toLowerCase()) >= 0) return m[3] + '-' + z(MON_.indexOf(m[2].toLowerCase()) + 1) + '-' + z(m[1]);
  return '';
}
// v20 (03-Dec-2026): the code email goes out through the Gmail of the account that owns this script
// (Gmail advanced service, "send email" permission only - it cannot read any mail), the same route as an
// ordinary email Carla sends. MailApp emails from the new redrobinart.co.uk Workspace were rejected by Gmail
// as spam ("Message rejected", Email Log Search 03-Dec 16:41) while normal emails from the same account arrived.
// Needs: Services > Gmail API (identifier Gmail) and "https://www.googleapis.com/auth/gmail.send" in oauthScopes.
function mailCode_(email, pretty) {
  const me = Session.getEffectiveUser().getEmail();
  const subject = 'Your My Red Robin code: ' + pretty;
  const text = 'Your code for My Red Robin is ' + pretty + '\n\nType it into the app to sign in. It works for ' + OTP_MINS +
    ' minutes.\n\nIf you didn\'t ask for this, you can ignore this email.\n\nRed Robin Art Academy';
  const html = '<div style="font-family:Arial,sans-serif;font-size:16px;color:#1e1e1e;line-height:1.5">' +
    '<p>Your code for <b>My Red Robin</b> is</p>' +
    '<p style="font-size:32px;font-weight:bold;letter-spacing:4px;margin:8px 0 16px">' + pretty + '</p>' +
    '<p>Type it into the app to sign in. It works for ' + OTP_MINS + ' minutes.</p>' +
    '<p style="color:#777;font-size:13px">If you didn\'t ask for this, you can ignore this email.</p>' +
    '<p>Red Robin Art Academy</p></div>';
  const b64 = function (s) { return Utilities.base64Encode(s, Utilities.Charset.UTF_8); };
  const boundary = 'rr' + Utilities.getUuid().replace(/-/g, '');
  const raw = [
    'From: "Red Robin Art Academy" <' + me + '>',
    'To: ' + email,
    'Subject: =?UTF-8?B?' + b64(subject) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"',
    '',
    '--' + boundary,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(text),
    '--' + boundary,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    b64(html),
    '--' + boundary + '--',
    ''
  ].join('\r\n');
  Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(raw, Utilities.Charset.UTF_8) }, 'me');
}

// v20: run once from the editor after pasting, to approve "Send email on your behalf" and send a test code to Chris.
function testCodeEmail() { mailCode_('chrisbterry@gmail.com', '000 000'); Logger.log('Test code email sent. ' + VERSION); }
