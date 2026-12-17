/* journal-voice.js · Catching Days Journal · speak instead of type
   Uses the browser's own speech-to-text (Chrome, Edge and Safari have it;
   Firefox doesn't, and then the button simply isn't there). Words land where
   the cursor is, with sentences capitalised and a few spoken commands:
   "new line", "new paragraph", "period", "comma", "question mark". */
(function () {
  'use strict';
  const A = window.JApp; if (!A) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const { $, esc, icon } = A;

  let rec = null, want = false, restarts = 0;
  const COMMANDS = [
    [/\s*\bnew paragraph\b\s*/gi, '\n\n'], [/\s*\bnew line\b\s*/gi, '\n'],
    [/\s*\b(period|full stop)\b/gi, '.'], [/\s*\bcomma\b/gi, ','], [/\s*\bquestion mark\b/gi, '?'], [/\s*\bexclamation (mark|point)\b/gi, '!']
  ];

  function shape(text, before) {
    let t = text;
    COMMANDS.forEach(([re, rep]) => { t = t.replace(re, rep); });
    t = t.replace(/^\s+/, '');
    const prev = before.replace(/[ \t]+$/, '');
    const startOfSentence = !prev || /[.!?]\s*$|\n\s*$/.test(prev) || /^\n/.test(t);
    if (startOfSentence) t = t.replace(/^(\s*)(\p{L})/u, (m, s, c) => s + c.toUpperCase());
    t = t.replace(/([.!?]\s+|\n)(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
    const needsSpace = before && !/\s$/.test(before) && !/^[\s.,!?]/.test(t);
    return (needsSpace ? ' ' : '') + t;
  }
  function insert(text) {
    const ta = $('w-body'); if (!ta) { stop(); return; }
    const s = ta.selectionStart, e = ta.selectionEnd;
    ta.setRangeText(shape(text, ta.value.slice(0, s)), s, e, 'end');
    ta.dispatchEvent(new Event('input'));
  }
  function live(txt) {
    const el = $('w-live'); if (!el) return;
    el.innerHTML = want ? `<div class="live"><i></i>${txt ? esc(txt) : 'Listening…'}</div>` : '';
  }
  function paintBtn() {
    const b = $('w-mic'); if (!b) return;
    b.classList.toggle('on', want);
    b.innerHTML = `${icon('mic')}${want ? 'Stop' : 'Speak'}`;
  }

  function start() {
    if (A.S.reading) { A.S.reading = false; A.render(); }
    const ta = $('w-body'); if (!ta) return;
    if (document.activeElement !== ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    rec = new SR();
    rec.continuous = true; rec.interimResults = true;
    rec.lang = (A.db().settings && A.db().settings.lang) || navigator.language || 'en-US';
    rec.onresult = ev => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) insert(r[0].transcript); else interim += r[0].transcript;
      }
      restarts = 0;
      live(interim);
    };
    rec.onerror = ev => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { A.toast('The microphone is blocked for this page. Allow it in the browser to dictate.'); stop(); }
      else if (ev.error === 'network') { A.toast('Dictation needs a connection in this browser.'); stop(); }
      else if (ev.error === 'audio-capture') { A.toast('No microphone found.'); stop(); }
    };
    /* browsers end a session after a pause; carry on until you press Stop */
    rec.onend = () => { if (want && $('w-body') && restarts++ < 20) { try { rec.start(); } catch (e) { stop(); } } else stop(); };
    want = true;
    try { rec.start(); } catch (e) { want = false; A.toast('Dictation could not start.'); }
    paintBtn(); live('');
  }
  function stop() {
    want = false;
    if (rec) { try { rec.onend = null; rec.stop(); } catch (e) {} rec = null; }
    paintBtn(); live('');
  }

  A.hooks.tools.push(() => `<button class="chip" id="w-mic" title="Dictate. Your browser turns speech into text (Chrome does this on Google's servers).">${icon('mic')}Speak</button>`);
  A.hooks.bindWrite.push(() => {
    const b = $('w-mic'); if (!b) return;
    b.onclick = () => (want ? stop() : start());
    if (want) { paintBtn(); live(''); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && want) stop(); });
  A.voice = { shape };
})();
