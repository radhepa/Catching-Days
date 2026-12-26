// toad-native: the Catching Days desktop toad, drawn without a browser.
// Electron's main process (main.js, through native-pet.js) still decides everything: where the
// toad sits, when it peeks, reacts or talks. This only draws it and feels the mouse: one layered
// window, the art baked by native-bake.js (each moving part's transform and opacity over time,
// read off Chromium itself) rendered with resvg. A whole browser page did this before (~45 MB);
// this is a few MB.
// It talks in JSON lines: commands on stdin, what the user did on stdout. When stdin closes (the
// app quit or died) it quits too, so it never outlives the toad.
//   toad-native                                                the pet, driven over stdin
//   toad-native --png bake.json out.png [face] [secs] [pill]   one frame to a file (tests)
//   toad-native --bench bake.json                              time per frame, off-screen
//   toad-native --svg2png in.svg out.png                       draw any SVG at 80,80 (the art check)
#![windows_subsystem = "windows"]
mod model;
use resvg::{tiny_skia as sk, usvg};
use serde_json::{json, Value};
use std::{
    cell::RefCell, collections::HashMap, ffi::c_void, fmt::Write as _, io::{BufRead, Write}, mem::zeroed,
    ptr::{null, null_mut}, time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::{
    Foundation::*, Graphics::Gdi::*, Media::Audio::*, System::LibraryLoader::GetModuleHandleW, UI::HiDpi::*,
    UI::Input::KeyboardAndMouse::*, UI::WindowsAndMessaging::*,
};

/* the same numbers as pet.js / pet.css */
const GROUND: f32 = 0.8676; // the ground line, as a share of the art's height
const PK_ROT: f32 = 58.;
const PK_INSIDE: f32 = 0.2;
const PK_BELOW: f32 = 0.05;
const IDLE_MS: u32 = 66;
const BUSY_MS: u32 = 33;
const AWAY_MS: u32 = 2000;
const PILL_H: f32 = 26.;
const WM_LINE: u32 = WM_APP + 1;
const WM_EOF: u32 = WM_APP + 2;
const WM_MOUSELEAVE: u32 = 0x2A3;
const T_FRAME: usize = 1;
const T_CHIME: usize = 2;

type Ez = [f32; 4];
const LINEAR: Ez = [0., 0., 1., 1.];
const EASE: Ez = [0.25, 0.1, 0.25, 1.];
const EASE_OUT: Ez = [0., 0., 0.58, 1.];
const EASE_IN_OUT: Ez = [0.42, 0., 0.58, 1.];
const GLIDE: Ez = [0.3, 1.25, 0.5, 1.]; // #toad.glide
const LIFT: Ez = [0.3, 1.4, 0.5, 1.]; // .td-look on hover
const CHEER: Ez = [0.3, 1.6, 0.5, 1.];

/* CSS cubic-bezier(): find u where x(u)=t, return y(u) */
fn bezier(e: Ez, t: f32) -> f32 {
    if t <= 0. { return 0. }
    if t >= 1. { return 1. }
    let c = |a: f32, b: f32, u: f32| 3. * (1. - u) * (1. - u) * u * a + 3. * (1. - u) * u * u * b + u * u * u;
    let (mut lo, mut hi) = (0f32, 1f32);
    for _ in 0..24 {
        let u = (lo + hi) / 2.;
        if c(e[0], e[2], u) < t { lo = u } else { hi = u }
    }
    c(e[1], e[3], (lo + hi) / 2.)
}
fn secs(d: Duration) -> f32 { d.as_secs_f32() }
fn lerp(a: f32, b: f32, k: f32) -> f32 { a + (b - a) * k }
fn epoch_ms() -> f64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs_f64() * 1000.).unwrap_or(0.) }
/* TOAD_NATIVE_QUIET=1 (tests): drawn and timed as usual, but fully see-through, so nothing shows or catches a click */
fn quiet_alpha() -> u8 { static A: std::sync::OnceLock<u8> = std::sync::OnceLock::new(); *A.get_or_init(|| if std::env::var_os("TOAD_NATIVE_QUIET").is_some() { 0 } else { 255 }) }

/* a CSS transition: from where it is now to somewhere else */
#[derive(Clone, Copy)]
struct Tween<const N: usize> { from: [f32; N], to: [f32; N], t0: Instant, dur: f32, ez: Ez }
impl<const N: usize> Tween<N> {
    fn new(v: [f32; N]) -> Self { Tween { from: v, to: v, t0: Instant::now(), dur: 0., ez: LINEAR } }
    fn at(&self, now: Instant) -> [f32; N] {
        let k = if self.dur <= 0. { 1. } else { bezier(self.ez, secs(now - self.t0) / self.dur) };
        let mut o = self.to;
        for i in 0..N { o[i] = lerp(self.from[i], self.to[i], k) }
        o
    }
    fn go(&mut self, to: [f32; N], dur: f32, ez: Ez, now: Instant) {
        if to == self.to { return }
        *self = Tween { from: self.at(now), to, t0: now, dur, ez };
    }
}

/* ── the bake (native-bake.js) ── */
struct Track { lp: bool, d: f32, p: f32, m: Vec<f32>, o: Vec<f32> }
impl Track {
    fn from(v: &Value) -> Track {
        let nums = |k: &str| v[k].as_array().map(|a| a.iter().map(|x| x.as_f64().unwrap_or(0.) as f32).collect()).unwrap_or_default();
        Track { lp: v["loop"].as_bool().unwrap_or(false), d: v["d"].as_f64().unwrap_or(0.) as f32, p: v["p"].as_f64().unwrap_or(0.) as f32, m: nums("m"), o: nums("o") }
    }
    /* which two samples a moment falls between: a loop repeats [d, d+p), a one-shot holds its last */
    fn pos(&self, t: f32, rate: f32, n: usize) -> (usize, usize, f32) {
        if n <= 1 { return (0, 0, 0.) }
        let mut u = t.max(0.) * rate;
        if self.lp && self.p > 0. {
            let (d, p) = (self.d * rate, self.p * rate);
            if u >= d { u = d + (u - d) % p }
            let i = (u.floor() as usize).min(n - 1);
            let mut j = i + 1;
            if j >= n { j = ((j as f32 - p).round().max(0.) as usize).min(n - 1) } // the same moment, a cycle back
            (i, j, u - u.floor())
        } else if u >= (n - 1) as f32 {
            (n - 1, n - 1, 0.)
        } else {
            let i = u.floor() as usize;
            (i, i + 1, u - i as f32)
        }
    }
    fn sample(&self, t: f32, rate: f32) -> ([f32; 6], f32) {
        let mut m = [1., 0., 0., 1., 0., 0.];
        if self.m.len() >= 6 {
            let (i, j, f) = self.pos(t, rate, self.m.len() / 6);
            for k in 0..6 { m[k] = lerp(self.m[i * 6 + k], self.m[j * 6 + k], f) }
        }
        let o = if self.o.is_empty() { 1. } else {
            let (i, j, f) = self.pos(t, rate, self.o.len());
            lerp(self.o[i], self.o[j], f)
        };
        (m, o)
    }
}
struct Face {
    segs: Vec<String>,         // the drawing, cut at each placeholder
    slots: Vec<(usize, bool)>, // part id, transform (true) or opacity
    looks: Vec<usize>,
    look_hover: bool,
    ext: HashMap<usize, f32>,  // how far each part reaches from its origin, in art units
    idle: HashMap<usize, Track>,
    hop: HashMap<usize, Track>,
    talk: HashMap<usize, Track>,
}
fn tracks(v: &Value) -> HashMap<usize, Track> {
    v.as_object().map(|o| o.iter().filter_map(|(k, t)| Some((k.parse().ok()?, Track::from(t)))).collect()).unwrap_or_default()
}
fn split(svg: &str) -> (Vec<String>, Vec<(usize, bool)>) {
    let (mut segs, mut slots, mut cur, mut rest) = (vec![], vec![], String::new(), svg);
    while let Some(i) = rest.find('{') {
        let tail = &rest[i + 1..];
        let kind = tail.chars().next();
        let id = tail.find('}').and_then(|e| Some((tail.get(1..e)?.parse::<usize>().ok()?, e)));
        match (kind, id) {
            (Some(c @ ('T' | 'O')), Some((id, e))) => {
                cur.push_str(&rest[..i]);
                segs.push(std::mem::take(&mut cur));
                slots.push((id, c == 'T'));
                rest = &tail[e + 1..];
            }
            _ => { cur.push_str(&rest[..=i]); rest = tail; } // a brace that isn't a placeholder
        }
    }
    cur.push_str(rest);
    segs.push(cur);
    (segs, slots)
}
impl Face {
    fn from(v: &Value) -> Face {
        let (segs, slots) = split(v["svg"].as_str().unwrap_or(""));
        Face {
            segs, slots,
            looks: v["looks"].as_array().map(|a| a.iter().filter_map(|x| x.as_u64().map(|x| x as usize)).collect()).unwrap_or_default(),
            look_hover: v["lookHover"].as_bool().unwrap_or(false),
            ext: v["ext"].as_object().map(|o| o.iter().filter_map(|(k, x)| Some((k.parse().ok()?, x.as_f64()? as f32))).collect()).unwrap_or_default(),
            idle: tracks(&v["idle"]), hop: tracks(&v["hop"]), talk: tracks(&v["talking"]),
        }
    }
}
struct Art { size: f32, rate: f32, eye: [f32; 2], faces: HashMap<String, Face> }
fn load_art(path: &str) -> Result<Art, String> {
    let txt = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(&txt).map_err(|e| e.to_string())?;
    let faces: HashMap<String, Face> = v["faces"].as_object().ok_or("no faces")?.iter().map(|(k, f)| (k.clone(), Face::from(f))).collect();
    if !faces.contains_key("neutral") { return Err("no neutral face".into()) }
    Ok(Art {
        size: v["size"].as_f64().unwrap_or(100.) as f32,
        rate: v["rate"].as_f64().unwrap_or(30.) as f32,
        eye: [v["eye"]["top"].as_f64().unwrap_or(0.36) as f32, v["eye"]["bot"].as_f64().unwrap_or(0.48) as f32],
        faces,
    })
}
/* where each moving part is at one moment */
struct Moment { t: f32, tf: f32, hop: Option<f32>, talk: Option<f32>, lift: f32 }
fn part_at(art: &Art, face: &Face, mo: &Moment, id: usize) -> ([f32; 6], f32) {
    let pick = mo.talk.and_then(|t| face.talk.get(&id).map(|tr| (tr, t)))
        .or_else(|| mo.hop.and_then(|t| face.hop.get(&id).map(|tr| (tr, t))))
        .or_else(|| face.idle.get(&id).map(|tr| (tr, if tr.lp { mo.t } else { mo.tf })));
    let (mut m, o) = pick.map(|(tr, t)| tr.sample(t, art.rate)).unwrap_or(([1., 0., 0., 1., 0., 0.], 1.));
    if mo.lift < 1. && face.look_hover && face.looks.contains(&id) { m = [1., 0., 0., mo.lift, 0., 0.] } // :hover .td-look{scaleY(.72)}
    (m, o)
}
fn frame_svg(art: &Art, face: &Face, mo: &Moment, out: &mut String) {
    out.clear();
    for (k, &(id, is_t)) in face.slots.iter().enumerate() {
        out.push_str(&face.segs[k]);
        let (m, o) = part_at(art, face, mo, id);
        if is_t {
            let _ = write!(out, "matrix({:.4} {:.4} {:.4} {:.4} {:.3} {:.3})", m[0], m[1], m[2], m[3], m[4], m[5]);
        } else {
            let _ = write!(out, "{:.3}", o);
        }
    }
    out.push_str(face.segs.last().map(|s| s.as_str()).unwrap_or(""));
}

/* ── sounds (pet.js chime and ping), made once as little WAV files ── */
fn wav(len: f32, f: impl Fn(f32) -> f32) -> Vec<u8> {
    const RATE: u32 = 22050;
    let n = (len * RATE as f32) as u32;
    let mut b = Vec::with_capacity(44 + n as usize * 2);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + n * 2).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    for x in [1u16, 1] { b.extend_from_slice(&x.to_le_bytes()) } // PCM, mono
    for x in [RATE, RATE * 2] { b.extend_from_slice(&x.to_le_bytes()) }
    for x in [2u16, 16] { b.extend_from_slice(&x.to_le_bytes()) }
    b.extend_from_slice(b"data");
    b.extend_from_slice(&(n * 2).to_le_bytes());
    for i in 0..n { b.extend_from_slice(&((f(i as f32 / RATE as f32).clamp(-1., 1.) * 32767.) as i16).to_le_bytes()) }
    b
}
/* WebAudio's exponentialRampToValueAtTime from .0001 up to peak, then down again */
fn env(t: f32, t0: f32, peak: f32, rise: f32, end: f32) -> f32 {
    if t < t0 || t > end { 0. } else if t < t0 + rise { 0.0001 * (peak / 0.0001).powf((t - t0) / rise) } else { peak * (0.0001 / peak).powf((t - t0 - rise) / (end - t0 - rise)) }
}
fn chime(up: bool) -> Vec<u8> {
    let notes: [(f32, f32); 2] = [(0., if up { 523. } else { 784. }), (0.17, if up { 784. } else { 523. })];
    wav(0.56, move |t| notes.iter().map(|&(d, hz)| env(t, d, 0.2, 0.02, d + 0.36) * (std::f32::consts::TAU * hz * (t - d)).sin()).sum())
}
fn ping() -> Vec<u8> { wav(0.62, |t| env(t, 0., 0.09, 0.03, 0.6) * (std::f32::consts::TAU * 659. * t).sin()) }

/* ── the session pill ── */
struct Session { phase: String, start: f64, target: f64, paused_ms: f64, paused: bool, paused_at: f64 }
struct PillLook { txt: String, bg: &'static str, ring: &'static str, p: f32, dim: bool }
fn pill_look(s: &Session) -> PillLook {
    let e = if s.paused { s.paused_at - s.start - s.paused_ms } else { epoch_ms() - s.start - s.paused_ms };
    let rem = s.target - e;
    let brk = s.phase == "break";
    let t = (rem.abs() / 1000.).floor() as u64;
    let h = t / 3600;
    let mm = if h > 0 { format!("{}:{:02}", h, (t / 60) % 60) } else { format!("{:02}", t / 60) };
    PillLook {
        txt: format!("{}{}:{:02}", if rem < 0. { "+" } else { "" }, mm, t % 60),
        bg: if rem < 0. { "#7a3a2a" } else if brk { "#1d4d3f" } else { "#0f3b41" },
        ring: if brk { "#9fd8b8" } else { "#f7c7a6" },
        p: (e / s.target.max(1.)).clamp(0., 1.) as f32,
        dim: s.paused,
    }
}
const PILL_FONT: &str = r#"font-family="Segoe UI" font-weight="600" font-size="13" letter-spacing="0.26""#;
struct PillCache { key: String, pix: sk::Pixmap, w: f32 }

struct Press { x: i32, y: i32, pill: bool, dragging: bool }

struct Pet {
    hwnd: HWND,
    opt: usvg::Options<'static>,
    font: bool,
    art: Option<Art>,
    model: Option<model::Model>,
    look: [f32;2],
    motion: bool,
    frozen: Option<Instant>,
    geo: [f32; 4], // S, W, H, PILL in DIPs
    scale: f32,    // device pixels per DIP
    pos: (i32, i32),
    size: (i32, i32),
    pix: Option<sk::Pixmap>,
    memdc: HDC,
    dib: HBITMAP,
    bits: *mut u8,
    t0: Instant,
    face: String,
    face_t0: Instant,
    face_until: Option<Instant>,
    hop: Option<Instant>,
    talk: Option<(Instant, Instant)>,
    cheer: Option<Instant>,
    bell: Option<Instant>,
    ring: Option<Instant>,
    toad: Tween<3>, // translate x, y, rotate
    sway: Tween<3>, // lean, scale x, y
    lift: Tween<1>,
    shown: Tween<1>, // the pill
    lifted: bool,
    peek: (Option<char>, f32),
    held: bool,
    hovering: bool,
    away: bool,
    visible: bool,
    busy_until: Instant,
    interval: u32,
    down: Option<Press>,
    session: Option<Session>,
    pill: Option<PillCache>,
    sounds: [Vec<u8>; 3], // chime down, chime up, ping
    chime_up: bool,
    buf: String,
    frames: u64,
    ticks: u64,
    work_us: u64,   // time spent drawing, for tests (process CPU times miss short timer wakeups)
    drawn: Vec<f32>, // the pose last drawn (Pet::pose)
    gen: u32,        // bumped by changes the pose can't see (a new face, the pill's text)
}

fn out(v: Value) {
    let mut o = std::io::stdout().lock();
    let _ = writeln!(o, "{v}");
    let _ = o.flush();
}

impl Pet {
    fn new(hwnd: HWND) -> Pet {
        let now = Instant::now();
        let memdc = unsafe { CreateCompatibleDC(null_mut()) };
        Pet {
            hwnd, opt: usvg::Options::default(), font: false, art: None, model: None, look: [0.;2], motion: true, frozen: None,
            geo: [120., 192., 210., 30.], scale: 1., pos: (0, 0), size: (0, 0), pix: None,
            memdc, dib: null_mut(), bits: null_mut(),
            t0: now, face: "neutral".into(), face_t0: now, face_until: None,
            hop: None, talk: None, cheer: None, bell: None, ring: None,
            toad: Tween::new([0., 0., 0.]), sway: Tween::new([0., 1., 1.]), lift: Tween::new([1.]), shown: Tween::new([0.]),
            lifted: false, peek: (None, 0.), held: false, hovering: false, away: false, visible: false,
            busy_until: now + Duration::from_millis(6000), interval: 0, down: None, session: None, pill: None,
            sounds: [Vec::new(), Vec::new(), Vec::new()], chime_up: false, buf: String::new(), frames: 0, ticks: 0, work_us: 0, drawn: Vec::new(), gen: 0,
        }
    }

    /* ── pace: 15 frames a second at rest, 30 when something's happening, one per 2 s with nobody about ── */
    fn busy(&self, now: Instant) -> bool { self.hovering || self.held || self.down.is_some() || now < self.busy_until }
    fn idle_cycle(&self,now:Instant)->bool{
        self.model.is_some() && self.visible && self.session.is_none() && self.shown.at(now)[0]==0.
            && self.frozen.is_none() && self.face=="neutral" && self.hop.is_none() && self.talk.is_none()
            && !self.busy(now) && self.cheer.is_none() && self.bell.is_none() && self.ring.is_none()
    }
    fn motion_time(&self, now: Instant) -> f32 {
        secs(self.frozen.unwrap_or(now).saturating_duration_since(self.t0))
    }
    fn sync_clock(&mut self) {
        let now=Instant::now();
        let mut animations:i32=1;
        if self.model.is_some() {unsafe{
            SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION,0,&mut animations as *mut _ as *mut c_void,0);
        }}
        let stop=self.away || !self.motion || animations==0 || self.session.as_ref().is_some_and(|s|s.paused);
        if stop { self.frozen.get_or_insert(now); }
        else if let Some(start)=self.frozen.take() { self.t0+=now-start; }
        self.gen+=1;
        if self.visible { self.wake(200.); } else { self.repace(); }
    }
    fn repace(&mut self) {
        let now = Instant::now();
        let want = if !self.visible || (self.art.is_none() && self.model.is_none()) { 0 }
        else if self.model.is_some() {
            let blink=(self.motion_time(now)%5.22-4.8).abs()<0.31;
            if self.held || now<self.busy_until || self.down.is_some() { 40 }
            else if self.frozen.is_some() {
                if self.face_until.is_some() || self.session.as_ref().is_some_and(|s| !s.paused) { 500 }
                else { 0 }
            }
            else if self.hovering || blink { 40 }
            else if self.session.as_ref().is_some_and(|s| s.phase=="focus") { 100 }
            else { 150 }
        } else if self.busy(now) { BUSY_MS } else if self.away { AWAY_MS } else { IDLE_MS };
        if want == self.interval || self.hwnd.is_null() { return }
        unsafe { if want == 0 { KillTimer(self.hwnd, T_FRAME); } else { SetTimer(self.hwnd, T_FRAME, want, None); } }
        self.interval = want;
    }
    fn wake(&mut self, ms: f32) {
        let u = Instant::now() + Duration::from_secs_f32(ms.max(0.) / 1000.);
        if u > self.busy_until { self.busy_until = u }
        self.repace();
    }

    /* ── where the toad sits in its window, from how far it has slipped behind an edge (pet.js pivotFor) ── */
    fn apply_peek(&mut self, animate: bool) {
        let [s, w, h, pl] = self.geo;
        let (edge, p) = self.peek;
        let [et, eb] = self.model.as_ref().map(|m|m.eye()).or_else(||self.art.as_ref().map(|a| a.eye)).unwrap_or([0.36, 0.48]);
        let k = { let p = p.clamp(0., 1.); p * p * (3. - 2. * p) };
        let (gx, gy) = (w / 2., h - pl - (1. - GROUND) * s);
        let he = GROUND - (et + eb) / 2.;
        let th = PK_ROT.to_radians();
        let (mut x, mut y, mut r) = (gx, gy, 0.);
        match edge {
            Some(c @ ('r' | 'l')) => {
                let off = (he * th.sin() - PK_INSIDE) * s;
                x = lerp(gx, if c == 'r' { w + off } else { -off }, k);
                y = lerp(gy, h * 0.46 + he * th.cos() * s, k);
                r = if c == 'r' { -PK_ROT } else { PK_ROT } * k;
            }
            Some('b') => y = lerp(gy, h + (GROUND - eb - PK_BELOW) * s, k),
            _ => {}
        }
        let to = [x - 0.5 * s, y - GROUND * s, r];
        if animate { self.toad.go(to, 0.26, GLIDE, Instant::now()); self.wake(400.) } else { self.toad = Tween::new(to) }
    }
    fn hiding(&self) -> bool { self.peek.0.is_some() && self.peek.1 > 0.5 }

    /* ── reactions ── */
    fn hop(&mut self) { self.hop = Some(Instant::now()); self.wake(1600.) }
    fn set_face(&mut self, name: &str, ms: f32) {
        if self.model.is_none() && !self.art.as_ref().is_some_and(|a| a.faces.contains_key(name)) { return }
        let now = Instant::now();
        if self.face != name { self.face = name.into(); self.face_t0 = now; self.gen += 1 }
        self.face_until = Some(now + Duration::from_secs_f32(ms.max(0.) / 1000.));
    }
    fn play(&mut self, which: usize) {
        if self.sounds[which].is_empty() { self.sounds[which] = match which { 0 => chime(false), 1 => chime(true), _ => ping() } }
        unsafe { PlaySoundW(self.sounds[which].as_ptr() as *const u16, null_mut(), SND_MEMORY | SND_ASYNC | SND_NODEFAULT); }
    }
    fn react(&mut self, v: &Value) {
        let now = Instant::now();
        let kind = v["kind"].as_str().unwrap_or("");
        let sound = v["sound"].as_bool() == Some(true);
        match kind {
            "done" | "focusStart" | "pulled" => self.hop(),
            "allDone" | "sessionEnd" => { self.hop(); self.cheer = Some(now) }
            "undone" => self.wake(2500.),
            "bell" | "breakOver" => {
                self.wake(4000.);
                self.bell = Some(now);
                self.ring = Some(now);
                if sound {
                    self.chime_up = kind == "breakOver";
                    self.play(self.chime_up as usize);
                    unsafe { SetTimer(self.hwnd, T_CHIME, 900, None); }
                }
            }
            "peek" => self.wake(3000.),
            "remind" => { self.hop(); if sound { self.play(2) } }
            "talk" => {
                let ms = v["ms"].as_f64().unwrap_or(1500.) as f32;
                self.wake(ms);
                let until = now + Duration::from_secs_f32(ms.max(0.) / 1000.);
                self.talk = Some((self.talk.map(|t| t.0).unwrap_or(now), until));
            }
            _ => {}
        }
        if let Some(f) = v["face"].as_str() { self.set_face(f, v["faceMs"].as_f64().unwrap_or(3200.) as f32) }
    }

    /* ── the pill: where it sits, what it says ── */
    fn pill_at(&self, pw: f32) -> (f32, f32) {
        let [s, w, h, _] = self.geo;
        let [et, eb] = self.model.as_ref().map(|m|m.eye()).or_else(||self.art.as_ref().map(|a| a.eye)).unwrap_or([0.36, 0.48]);
        match (self.hiding(), self.peek.0) {
            (true, Some('r')) => (w - 5. - pw, (h * 0.46 + 0.36 * s).round()),
            (true, Some('l')) => (5., (h * 0.46 + 0.36 * s).round()),
            (true, Some('b')) => (w / 2. - 36., h - ((eb - et + PK_BELOW + 0.16) * s).round() - PILL_H),
            _ => (w / 2. - 36., h - 3. - PILL_H),
        }
    }
    fn in_pill(&self, x: f32, y: f32) -> bool {
        let Some(c) = &self.pill else { return false };
        if self.session.is_none() || self.shown.at(Instant::now())[0] < 0.5 { return false }
        let (px, py) = self.pill_at(c.w);
        x >= px && x < px + c.w && y >= py && y < py + PILL_H
    }
    fn update_pill(&mut self) {
        let Some(s) = &self.session else { return };
        let l = pill_look(s);
        let key = format!("{}|{}|{}|{:.3}|{}|{}", l.txt, l.bg, l.ring, l.p, l.dim, self.scale);
        if self.pill.as_ref().is_some_and(|c| c.key == key) { return }
        if !self.font {
            /* the one font the pill needs, loaded the first time there's a session */
            self.font = true;
            let dir = std::env::var("WINDIR").unwrap_or_else(|_| "C:\\Windows".into());
            for f in ["seguisb.ttf", "segoeui.ttf"] {
                if let Ok(d) = std::fs::read(format!("{dir}\\Fonts\\{f}")) { self.opt.fontdb_mut().load_font_data(d); break }
            }
        }
        let txt = l.txt.replace('<', "");
        let measure = format!(r#"<svg xmlns="http://www.w3.org/2000/svg" width="200" height="30"><text x="0" y="20" {PILL_FONT}>{txt}</text></svg>"#);
        let tw = usvg::Tree::from_str(&measure, &self.opt).map(|t| t.root().abs_bounding_box().right()).unwrap_or(0.);
        let w = if tw > 0. { (28. + tw + 11.).round() } else { 72. };
        let circ = std::f32::consts::TAU * 5.375;
        let svg = format!(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="{ww}" height="66" viewBox="-20 -20 {ww} 66">
<filter id="s" x="-50%" y="-80%" width="200%" height="260%"><feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="rgb(10,30,32)" flood-opacity=".35"/></filter>
<rect width="{w}" height="26" rx="13" fill="{bg}" fill-opacity=".933" filter="url(#s)"/>
<circle cx="14" cy="13" r="5.375" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="3.25"/>
<circle cx="14" cy="13" r="5.375" fill="none" stroke="{ring}" stroke-width="3.25" stroke-dasharray="{a} {circ}" transform="rotate(-90 14 13)"/>
<text x="28" y="18.4" {PILL_FONT} fill="#fbf8f2" fill-opacity="{o}">{txt}</text></svg>"##,
            ww = w + 40., bg = l.bg, ring = l.ring, a = l.p * circ, o = if l.dim { 0.6 } else { 1. }
        );
        let k = self.scale;
        let (Ok(tree), Some(mut pix)) = (usvg::Tree::from_str(&svg, &self.opt), sk::Pixmap::new(((w + 40.) * k).ceil() as u32, (66. * k).ceil() as u32)) else { return };
        resvg::render(&tree, sk::Transform::from_scale(k, k), &mut pix.as_mut()); // the viewBox already leaves 20 round it for the shadow
        self.pill = Some(PillCache { key, pix, w });
        self.gen += 1;
    }
    fn set_session(&mut self, v: &Value) {
        let now = Instant::now();
        self.session = v.as_object().map(|_| Session {
            phase: v["phase"].as_str().unwrap_or("").into(),
            start: v["phaseStart"].as_f64().unwrap_or(0.),
            target: v["target"].as_f64().unwrap_or(0.),
            paused_ms: v["pausedMs"].as_f64().unwrap_or(0.),
            paused: v["paused"].as_bool().unwrap_or(false),
            paused_at: v["pausedAt"].as_f64().unwrap_or(0.),
        });
        self.shown.go([if self.session.is_some() { 1. } else { 0. }], 0.25, EASE, now);
        self.sync_clock();
        self.update_pill();
        self.wake(300.);
    }

    /* ── the sway: drag lean, cheer and bell (pet.css) ── */
    fn sway_now(&self, now: Instant, s: f32) -> sk::Transform {
        let around = |m: sk::Transform| sk::Transform::from_translate(0.5 * s, 0.3 * s).pre_concat(m).pre_translate(-0.5 * s, -0.3 * s);
        if let Some(t0) = self.cheer {
            let e = secs(now - t0) / 0.7;
            if e < 1. {
                const K: [(f32, f32, f32); 4] = [(0., 0., 0.), (0.35, -9., -4.), (0.7, 0., 3.), (1., 0., 0.)];
                let i = K.windows(2).position(|w| e <= w[1].0).unwrap_or(2);
                let (a, b) = (K[i], K[i + 1]);
                let f = bezier(CHEER, (e - a.0) / (b.0 - a.0));
                return around(sk::Transform::from_translate(0., lerp(a.1, b.1, f)).pre_rotate(lerp(a.2, b.2, f)));
            }
        }
        if let Some(t0) = self.bell {
            let e = secs(now - t0) / 0.18;
            if e < 8. {
                let f = e.fract();
                let f = if (e as u32) % 2 == 1 { 1. - f } else { f };
                return around(sk::Transform::from_rotate(-5. + 10. * bezier(EASE_IN_OUT, f)));
            }
        }
        let [l, sx, sy] = self.sway.at(now);
        around(sk::Transform::from_rotate(l).pre_scale(sx, sy))
    }

    fn tick(&mut self) {
        let now = Instant::now();
        if self.face_until.is_some_and(|u| now >= u) { self.face = "neutral".into(); self.face_until = None; self.gen += 1 }
        if self.hop.is_some_and(|t| secs(now - t) >= 1.1) { self.hop = None }
        if self.talk.is_some_and(|t| now >= t.1) { self.talk = None }
        if self.cheer.is_some_and(|t| secs(now - t) >= 0.8) { self.cheer = None }
        if self.bell.is_some_and(|t| secs(now - t) >= 1.6) { self.bell = None }
        if self.ring.is_some_and(|t| secs(now - t) >= 3.) { self.ring = None }
        self.update_pill();
        self.ticks += 1;
        /* breathing is slow: most ticks nothing has moved half a pixel (or 2.5% opacity), and drawing the toad
           (~5-10 ms) for that is waste. Drawn only when something has. */
        let pose = self.pose(now);
        let moved = pose.len() != self.drawn.len() || pose.iter().zip(&self.drawn).any(|(a, b)| (a - b).abs() > 0.5);
        if moved { self.render(now); self.present(); self.work_us += now.elapsed().as_micros() as u64 }
        self.repace();
    }
    fn moment(&self, now: Instant) -> Moment {
        Moment {
            t: secs(now - self.t0),
            tf: secs(now - if self.face == "neutral" { self.t0 } else { self.face_t0 }),
            hop: self.hop.map(|t| secs(now - t)),
            talk: self.talk.map(|t| secs(now - t.0)),
            lift: self.lift.at(now)[0],
        }
    }
    /* everything that moves, in rough device pixels (a part's turn or stretch counted at ~50 units out) */
    fn pose(&self, now: Instant) -> Vec<f32> {

        let [s, _, _, _] = self.geo;
        let k = self.scale;

        let [tx, ty, r] = self.toad.at(now);
        let sw = self.sway_now(now, s);
        let mut v = vec![tx * k, ty * k, r * 0.0175 * s * k, (sw.sx - 1.) * s * k, sw.ky * s * k, sw.kx * s * k, (sw.sy - 1.) * s * k, sw.tx * k, sw.ty * k];
        let f = self.shown.at(now)[0];
        v.push(f * 40.);
        v.push(self.ring.map(|t| secs(now - t)).unwrap_or(0.) * 100.); // the pill's pulse: drawn every tick while it rings
        v.push(self.gen as f32 * 1000.);
        if self.model.is_some() {
            let t=self.motion_time(now);
            v.push(if self.idle_cycle(now){-1.-model::phase(t).0 as f32}else{t*100.});
            return v;
        }
        let Some(art) = &self.art else { return v };
        let u = k * s / art.size;
        let face = art.faces.get(&self.face).or_else(|| art.faces.get("neutral")).unwrap();
        let mo = self.moment(now);
        for &(id, is_t) in &face.slots {
            let (m, o) = part_at(art, face, &mo, id);
            let e = face.ext.get(&id).copied().unwrap_or(50.) * u;
            if is_t { v.extend([m[0] * e, m[1] * e, m[2] * e, m[3] * e, m[4] * u, m[5] * u]) } else { v.push(o * 20.) }
        }
        v
    }

    fn render(&mut self, now: Instant) {
        let Some(mut pix) = self.pix.take() else { return };
        self.draw(&mut pix, now);
        self.pix = Some(pix);
        self.frames += 1;
        self.drawn = self.pose(now);
    }
    fn draw(&mut self, pix: &mut sk::Pixmap, now: Instant) {
        let [s, _, _, _] = self.geo;
        let k = self.scale;
        pix.fill(sk::Color::TRANSPARENT);
        let [tx, ty, r] = self.toad.at(now);
        let toad = sk::Transform::from_translate(tx + 0.5 * s, ty + GROUND * s).pre_rotate(r).pre_translate(-0.5 * s, -GROUND * s);
        let base = sk::Transform::from_scale(k, k).pre_concat(toad).pre_concat(self.sway_now(now, s));
        /* the whole art box takes clicks, gaps between shapes too (pet.js overToad): a fill nobody can see */
        let mut hit = sk::Paint::default();
        hit.set_color_rgba8(0, 0, 0, 1);
        hit.anti_alias = false;
        if let Some(rc) = sk::Rect::from_xywh(0., 0., s, s) { pix.fill_rect(rc, &hit, base, None) }
        let mo = self.moment(now);
        let t = self.motion_time(now);
        let cache=self.idle_cycle(now);
        if let Some(model)=self.model.as_mut() {
            let boat=self.session.as_ref().is_some_and(|s|s.phase=="focus");
            let progress=self.session.as_ref().map_or(0.,|s|{
                let end=if s.paused{s.paused_at}else{epoch_ms()};
                ((end-s.start-s.paused_ms)/s.target.max(1.)).clamp(0.,1.) as f32
            });
            let active=self.frozen.is_none();
            model.draw(pix,base,s,k,model::Frame{
                t,cache,face:&self.face,look:self.look,hover:self.lifted&&active,
                hop:if active{mo.hop.unwrap_or(0.)/0.86}else{0.},
                talk:active&&mo.talk.is_some(),boat,progress,paused:!active,
            });
        } else if let Some(art)=&self.art {
        let face = art.faces.get(&self.face).or_else(|| art.faces.get("neutral")).unwrap();
        frame_svg(art, face, &mo, &mut self.buf);
        if let Ok(tree) = usvg::Tree::from_str(&self.buf, &self.opt) {
            let a = s / art.size;
            resvg::render(&tree, base.pre_scale(a, a), &mut pix.as_mut());
        }
        }
        /* the pill, under the toad (or beside its head when it's hiding) */
        let f = self.shown.at(now)[0];
        if let (Some(c), true) = (&self.pill, f > 0.001) {
            let (px, py) = self.pill_at(c.w);
            let (cx, cy) = (c.w / 2., PILL_H / 2.);
            let (sc, dy) = match self.ring.map(|t| secs(now - t) / 0.5) {
                Some(e) if e < 6. => { let p = e.fract(); let p = if (e as u32) % 2 == 1 { 1. - p } else { p }; (1. + 0.12 * bezier(EASE_IN_OUT, p), 0.) }
                _ => (0.9 + 0.1 * f, 6. * (1. - f)),
            };
            if self.session.is_some() { if let Some(rc) = sk::Rect::from_xywh(px, py, c.w, PILL_H) { pix.fill_rect(rc, &hit, sk::Transform::from_scale(k, k), None) } }
            let plain = (sc - 1.).abs() < 1e-4 && dy.abs() < 1e-3;
            let (tr, q) = if plain {
                (sk::Transform::from_translate(((px - 20.) * k).round(), ((py - 20.) * k).round()), sk::FilterQuality::Nearest)
            } else {
                (sk::Transform::from_scale(k, k).pre_translate(px + cx, py + cy + dy).pre_scale(sc, sc).pre_translate(-cx - 20., -cy - 20.).pre_scale(1. / k, 1. / k), sk::FilterQuality::Bilinear)
            };
            let paint = sk::PixmapPaint { opacity: f, blend_mode: sk::BlendMode::SourceOver, quality: q };
            pix.draw_pixmap(0, 0, c.pix.as_ref(), &paint, tr, None);
        }
    }

    /* tiny-skia is premultiplied RGBA; a layered window wants premultiplied BGRA */
    fn present(&mut self) {
        let Some(pix) = &self.pix else { return };
        if self.hwnd.is_null() || self.bits.is_null() || !self.visible { return }
        unsafe {
            let dst = std::slice::from_raw_parts_mut(self.bits, pix.data().len());
            for (d, s) in dst.chunks_exact_mut(4).zip(pix.data().chunks_exact(4)) { d.copy_from_slice(&[s[2], s[1], s[0], s[3]]) }
            let size = SIZE { cx: self.size.0, cy: self.size.1 };
            let at = POINT { x: self.pos.0, y: self.pos.1 };
            let src = POINT { x: 0, y: 0 };
            let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: quiet_alpha(), AlphaFormat: AC_SRC_ALPHA as u8 };
            UpdateLayeredWindow(self.hwnd, null_mut(), &at, &size, self.memdc, &src, 0, &blend, ULW_ALPHA);
        }
    }
    fn alloc(&mut self, w: i32, h: i32) {
        let (w, h) = (w.max(1), h.max(1));
        self.size = (w, h);
        self.pix = sk::Pixmap::new(w as u32, h as u32);
        unsafe {
            // Windows cannot free a bitmap that is still selected into a DC.
            let old = self.dib;
            let mut bi: BITMAPINFO = zeroed();
            bi.bmiHeader.biSize = std::mem::size_of::<BITMAPINFOHEADER>() as u32;
            bi.bmiHeader.biWidth = w;
            bi.bmiHeader.biHeight = -h; // top-down
            bi.bmiHeader.biPlanes = 1;
            bi.bmiHeader.biBitCount = 32;
            bi.bmiHeader.biCompression = BI_RGB;
            let mut bits: *mut c_void = null_mut();
            self.dib = CreateDIBSection(self.memdc, &bi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            if !self.dib.is_null() {
                SelectObject(self.memdc, self.dib);
                if !old.is_null() { DeleteObject(old); }
                self.bits = bits as *mut u8;
            } else { self.dib=old; self.bits=null_mut(); }
        }
    }
    fn redraw(&mut self) { self.render(Instant::now()); self.present() }

    /* ── the mouse: a tap talks, a drag moves (the app moves the window) ── */
    fn cursor() -> (i32, i32) { let mut p = POINT { x: 0, y: 0 }; unsafe { GetCursorPos(&mut p); } (p.x, p.y) }
    fn set_lift(&mut self, on: bool) {
        if on == self.lifted { return }
        self.lifted = on;
        self.lift.go([if on { 0.72 } else { 1. }], 0.35, LIFT, Instant::now());
    }
    fn mouse_move(&mut self, x: i32, y: i32) {
        if let Some(d) = &mut self.down {
            if !d.dragging {
                let (cx, cy) = Pet::cursor();
                if (((cx - d.x).pow(2) + (cy - d.y).pow(2)) as f32).sqrt() > 4. * self.scale {
                    d.dragging = true;
                    let (px, py) = (d.x, d.y);
                    self.held = true;
                    out(json!({"t":"drag-start","x":px,"y":py}));
                    self.repace();
                }
            }
            return;
        }
        if self.model.is_some(){
            let [tx,ty,_]=self.toad.at(Instant::now());
            let norm=|v:f32| (v*2./self.geo[0]-1.).clamp(-1.,1.);
            self.look=[norm(x as f32/self.scale-tx),norm(y as f32/self.scale-ty)];
        }
        let over_pill = self.in_pill(x as f32 / self.scale, y as f32 / self.scale);
        if !self.hovering {
            self.hovering = true;
            let mut tme = TRACKMOUSEEVENT { cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32, dwFlags: TME_LEAVE, hwndTrack: self.hwnd, dwHoverTime: 0 };
            unsafe { TrackMouseEvent(&mut tme); }
            self.repace();
        }
        self.set_lift(!over_pill);
    }
    fn mouse_leave(&mut self) {
        if self.down.is_some() { return }
        self.hovering = false;
        self.set_lift(false);
        self.wake(2500.);
    }
    fn press(&mut self, x: i32, y: i32) {
        self.finish(false);
        let (cx, cy) = Pet::cursor();
        self.down = Some(Press { x: cx, y: cy, pill: self.in_pill(x as f32 / self.scale, y as f32 / self.scale), dragging: false });
        unsafe { SetCapture(self.hwnd); }
        self.repace();
    }
    fn finish(&mut self, click: bool) {
        let Some(d) = self.down.take() else { return };
        unsafe { if GetCapture() == self.hwnd { ReleaseCapture(); } } // its WM_CAPTURECHANGED finds nothing pressed
        self.held = false;
        self.sway.go([0., 1., 1.], 0.14, EASE_OUT, Instant::now());
        self.repace();
        if d.dragging { out(json!({"t":"drag-end"})); return }
        if !click { return }
        out(json!({"t":"click","pill":d.pill}));
        if !d.pill { self.hop() }
    }

    /* ── what the app says ── */
    fn on_msg(&mut self, v: &Value) {
        let now = Instant::now();
        let f = |k: &str| v[k].as_f64().unwrap_or(0.) as f32;
        match v["t"].as_str().unwrap_or("") {
            "model" => {
                if let Some(model)=model::Model::load(v["path"].as_str().unwrap_or("")) {
                    let first=self.model.is_none() && self.art.is_none();
                    self.art=None;
                    self.model=Some(model);
                    self.t0=now;
                    self.frozen=None;
                    self.sync_clock();
                    self.face="neutral".into();
                    self.face_until=None;
                    self.apply_peek(false);
                    if !first {self.hop()} else {self.busy_until=now}
                    out(json!({"t":"ready"}));
                    self.redraw();
                    self.repace();
                }else{
                    out(json!({"t":"error","error":"Invalid 3D model"}));
                    if !self.hwnd.is_null(){unsafe{PostMessageW(self.hwnd,WM_EOF,0,0);}}
                }
            }
            "motion" => { self.motion=v["on"].as_bool()!=Some(false); self.sync_clock(); }
            "art" => match load_art(v["path"].as_str().unwrap_or("")) {
                Ok(a) => {
                    let first = self.art.is_none();
                    self.model=None; self.art = Some(a);
                    self.t0 = now;
                    self.face = "neutral".into();
                    self.face_until = None;
                    self.apply_peek(false);
                    if !first { self.hop() } // a new toad hops in (pet.js 'toad')
                    out(json!({"t":"ready"}));
                    self.redraw();
                    self.repace();
                }
                Err(e) => { out(json!({"t":"error","error":e})); if !self.hwnd.is_null() { unsafe { PostMessageW(self.hwnd, WM_EOF, 0, 0); } } }
            },
            "geo" => { self.geo = [f("S"), f("W"), f("H"), f("PILL")]; self.apply_peek(false); self.redraw() }
            "bounds" => {
                let (x, y, w, h) = (f("x") as i32, f("y") as i32, f("w") as i32, f("h") as i32);
                let sc = f("scale");
                self.pos = (x, y);
                if sc > 0. { self.scale = sc }
                if (w, h) != self.size || self.pix.is_none() { self.alloc(w, h); self.update_pill(); self.redraw() }
                else if !self.hwnd.is_null() { unsafe { SetWindowPos(self.hwnd, null_mut(), x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE); } }
            }
            "show" => {
                self.visible = true;
                self.redraw();
                unsafe {
                    ShowWindow(self.hwnd, SW_SHOWNOACTIVATE);
                    SetWindowPos(self.hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
                self.repace();
            }
            "hide" => { self.finish(false); self.visible = false; unsafe { ShowWindow(self.hwnd, SW_HIDE); } self.repace() }
            "top" => unsafe { if self.visible { SetWindowPos(self.hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE); } },
            "peek" => {
                let was = self.hiding();
                self.peek = (v["edge"].as_str().and_then(|s| s.chars().next()), f("p"));
                self.apply_peek(v["animate"].as_bool() == Some(true));
                if self.interval==0 && self.visible { self.redraw(); }
                if was && !self.hiding() && !self.held { self.hop() } // pulled out from behind the edge
            }
            "drag" => {
                if v["on"].as_bool() == Some(true) {
                    self.held = true;
                    let lean = (-f("dx") * 1.6).clamp(-16., 16.); // dangling: it leans against the pull
                    self.sway.go([lean, 0.97, 1.05], 0.09, LINEAR, now);
                    self.repace();
                } else {
                    self.held = false;
                    self.sway.go([0., 1., 1.], 0.14, EASE_OUT, now);
                    self.wake(2000.);
                }
            }
            "react" => self.react(v),
            "face" => { self.set_face(v["name"].as_str().unwrap_or(""), f("ms")); self.wake(f("ms").min(3000.)) }
            "session" => self.set_session(&v["s"]),
            "away" => { self.away = v["on"].as_bool() == Some(true); self.sync_clock() }
            "reset" => {
                self.finish(false);
                self.held = false;
                self.hovering = false;
                self.set_lift(false);
                self.sway = Tween::new([0., 1., 1.]);
                self.repace();
            }
            "state" => {
                let [tx, ty, r] = self.toad.at(now);
                out(json!({"t":"state","id":v["id"],"visible":self.visible,"frames":self.frames,"ticks":self.ticks,"workUs":self.work_us,"interval":self.interval,
                    "face":self.face,"hop":self.hop.is_some(),"talking":self.talk.is_some(),"held":self.held,"hovering":self.hovering,
                    "away":self.away,"pos":[self.pos.0,self.pos.1],"size":[self.size.0,self.size.1],"scale":self.scale,"toad":[tx,ty,r],
                    "pill":self.session.as_ref().map(|s| pill_look(s).txt),"pillW":self.pill.as_ref().map(|c| c.w)}));
            }
            "png" => {
                self.render(now);
                let ok = self.pix.as_ref().is_some_and(|p| p.save_png(v["path"].as_str().unwrap_or("")).is_ok());
                out(json!({"t":"png","id":v["id"],"ok":ok}));
            }
            _ => {}
        }
    }
}

thread_local!(static PET: RefCell<Option<Pet>> = const { RefCell::new(None) });
/* a message sent while one is being handled (ReleaseCapture's WM_CAPTURECHANGED) finds the pet busy and is let go */
fn with_pet(f: impl FnOnce(&mut Pet)) { PET.with(|p| if let Ok(mut p) = p.try_borrow_mut() { if let Some(p) = p.as_mut() { f(p) } }) }
fn lo(lp: LPARAM) -> i32 { (lp & 0xffff) as u16 as i16 as i32 }
fn hi(lp: LPARAM) -> i32 { ((lp >> 16) & 0xffff) as u16 as i16 as i32 }

unsafe extern "system" fn wndproc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_LINE => {
            let line = Box::from_raw(lp as *mut String);
            if let Ok(v) = serde_json::from_str::<Value>(&line) {
                if v["t"] == "quit" { DestroyWindow(hwnd); } else { with_pet(|p| p.on_msg(&v)) }
            }
            0
        }
        WM_EOF => { DestroyWindow(hwnd); 0 }
        WM_TIMER if wp == T_FRAME => { with_pet(|p| p.tick()); 0 }
        WM_TIMER if wp == T_CHIME => { KillTimer(hwnd, T_CHIME); with_pet(|p| p.play(p.chime_up as usize)); 0 }
        WM_SETTINGCHANGE => { with_pet(|p|p.sync_clock()); 0 }
        WM_MOUSEACTIVATE => MA_NOACTIVATE as LRESULT, // a click never takes the focus from what you're doing
        WM_MOUSEMOVE => { with_pet(|p| p.mouse_move(lo(lp), hi(lp))); 0 }
        WM_MOUSELEAVE => { with_pet(|p| p.mouse_leave()); 0 }
        WM_LBUTTONDOWN | WM_LBUTTONDBLCLK => { with_pet(|p| p.press(lo(lp), hi(lp))); 0 }
        WM_LBUTTONUP => { with_pet(|p| p.finish(true)); 0 }
        WM_CAPTURECHANGED => { with_pet(|p| p.finish(false)); 0 }
        WM_RBUTTONUP => {
            with_pet(|p| { p.finish(false); let (x, y) = Pet::cursor(); out(json!({"t":"menu","x":x,"y":y})); });
            0
        }
        WM_DPICHANGED => 0, // the app sends the size it wants, in device pixels
        WM_DESTROY => { PostQuitMessage(0); 0 }
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

fn offline(a: &[String]) -> Option<Pet> {
    let mut p = Pet::new(null_mut());
    let path=a.get(2)?;
    p.on_msg(&json!({"t":if path.ends_with(".mesh"){"model"}else{"art"},"path":path}));
    if p.model.is_none() && p.art.is_none() {return None}
    p.alloc(192, 210);
    p.apply_peek(false);
    Some(p)
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    // per-monitor DPI aware, so Windows doesn't stretch (and blur) the toad on a scaled screen
    unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); }
    match a.get(1).map(|s| s.as_str()) {
        Some("--png") => {
            let Some(mut p) = offline(&a) else { std::process::exit(2) };
            let face = a.get(4).cloned().unwrap_or("neutral".into());
            let t: f32 = a.get(5).and_then(|s| s.parse().ok()).unwrap_or(0.);
            p.set_face(&face, 60000.);
            p.t0 = Instant::now() - Duration::from_secs_f32(t);
            p.face_t0 = p.t0;
            if a.get(6).is_some() {
                p.set_session(&json!({"phase":"focus","phaseStart":epoch_ms()-61000.,"target":1500000.,"pausedMs":0}));
                p.shown = Tween::new([1.]);
            }
            p.render(Instant::now());
            std::process::exit(if p.pix.unwrap().save_png(&a[3]).is_ok() { 0 } else { 1 });
        }
        Some("--bench") => {
            let Some(mut p) = offline(&a) else { std::process::exit(2) };
            let t = Instant::now();
            for i in 0..300 { p.t0 = t - Duration::from_secs_f32(i as f32 / 15.); p.render(Instant::now()) }
            let ms = t.elapsed().as_secs_f64() * 1000. / 300.;
            if p.model.is_some(){out(json!({"msPerFrame":ms}));return}
            let art = p.art.as_ref().unwrap();
            let face = &art.faces["neutral"];
            let t = Instant::now();
            for i in 0..300 {
                frame_svg(art, face, &Moment { t: i as f32 / 15., tf: 0., hop: None, talk: None, lift: 1. }, &mut p.buf);
                let _ = usvg::Tree::from_str(&p.buf, &p.opt);
            }
            out(json!({"msPerFrame": ms, "parseMs": t.elapsed().as_secs_f64() * 1000. / 300.}));
            return;
        }
        Some("--svg2png") => {
            let tree = usvg::Tree::from_str(&std::fs::read_to_string(&a[2]).unwrap(), &usvg::Options::default()).unwrap();
            let mut p = sk::Pixmap::new(400, 400).unwrap();
            resvg::render(&tree, sk::Transform::from_translate(80., 80.), &mut p.as_mut());
            p.save_png(&a[3]).unwrap();
            return;
        }
        _ => {}
    }
    unsafe {
        let hinst = GetModuleHandleW(null());
        let cls = windows_sys::w!("CatchingDaysToadNative");
        let wc = WNDCLASSW { lpfnWndProc: Some(wndproc), hInstance: hinst, hCursor: LoadCursorW(null_mut(), IDC_HAND), lpszClassName: cls, ..zeroed() };
        RegisterClassW(&wc);
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            cls, windows_sys::w!("Catching Days toad"), WS_POPUP, 0, 0, 1, 1, null_mut(), null_mut(), hinst, null(),
        );
        if hwnd.is_null() { std::process::exit(3) }
        PET.with(|p| *p.borrow_mut() = Some(Pet::new(hwnd)));
        /* stdin on its own thread; each line is handed to the window's thread as a message */
        let h = hwnd as isize;
        std::thread::spawn(move || {
            for line in std::io::stdin().lock().lines() {
                let Ok(l) = line else { break };
                if l.trim().is_empty() { continue }
                PostMessageW(h as HWND, WM_LINE, 0, Box::into_raw(Box::new(l)) as isize);
            }
            PostMessageW(h as HWND, WM_EOF, 0, 0);
        });
        let mut msg: MSG = zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn models_draw_and_freeze() {
        let mut p=Pet::new(null_mut());
        p.alloc(192,210);
        for name in ["hasu","ame","sumi","tabi","hotaru","neri","oto","kuri","mame"] {
            let path=format!("models/{name}.mesh");
            p.model=None;
            p.on_msg(&json!({"t":"model","path":path}));
            assert!(p.model.is_some(), "build models first: {name}");
            p.set_session(&Value::Null);
            p.render(Instant::now());
            let pixels=p.pix.as_ref().unwrap().data().to_vec();
            assert!(pixels.chunks_exact(4).filter(|p|p[3]>128).count()>1500);
            p.visible=true;
            p.busy_until=Instant::now(); p.hop=None;
            let tick=Instant::now()+Duration::from_secs(1);
            p.render(tick);
            let original=p.pix.as_ref().unwrap().data().to_vec();
            p.render(tick+Duration::from_millis(5220));
            assert!(original==p.pix.as_ref().unwrap().data());
            p.visible=false;
            p.set_session(&json!({"phase":"focus","phaseStart":1000,"target":60000,"paused":true,"pausedAt":11000}));
            p.shown=Tween::new([1.]);
            let now=Instant::now();
            p.render(now);
            let paused=p.pix.as_ref().unwrap().data().to_vec();
            assert!(pixels!=paused);
            p.render(now+Duration::from_secs(1));
            assert!(paused==p.pix.as_ref().unwrap().data());
            p.set_session(&Value::Null);
            assert!(p.frozen.is_none());
        }
    }
    #[test]
    fn easing_matches_css() {
        assert!(bezier(EASE_IN_OUT, 0.).abs() < 1e-4 && (bezier(EASE_IN_OUT, 1.) - 1.).abs() < 1e-4);
        assert!((bezier(EASE_IN_OUT, 0.5) - 0.5).abs() < 1e-3);
        assert!((bezier(LINEAR, 0.3) - 0.3).abs() < 1e-3);
        assert!((0..100).any(|i| bezier(GLIDE, i as f32 / 100.) > 1.), "the glide overshoots, like the CSS one");
    }
    #[test]
    fn tracks_loop_and_hold() {
        // a loop starting at 1 s, 2 s long, sampled at 2 a second; then a one-shot
        let tr = Track { lp: true, d: 1., p: 2., m: vec![], o: vec![0., 1., 2., 3., 4., 5.] };
        assert_eq!(tr.sample(0.5, 2.).1, 1.);
        assert_eq!(tr.sample(1.5, 2.).1, 3.);
        assert_eq!(tr.sample(3.5, 2.).1, 3.); // a cycle later, the same
        assert_eq!(tr.sample(2.75, 2.).1, 3.5); // last sample to the loop's start
        let once = Track { lp: false, d: 0., p: 0., m: vec![], o: vec![0., 1., 2.] };
        assert_eq!(once.sample(0.75, 2.).1, 1.5);
        assert_eq!(once.sample(9., 2.).1, 2.);
    }
    #[test]
    fn placeholders_split() {
        let (segs, slots) = split(r#"<g transform="{T3}" opacity="{O3}"><style>a{b:c}</style>"#);
        assert_eq!(slots, vec![(3, true), (3, false)]);
        assert_eq!(segs.len(), 3);
        assert!(segs[2].contains("a{b:c}"));
    }
    #[test]
    fn pill_text() {
        let now = epoch_ms();
        let s = |start: f64, target: f64, phase: &str| Session { phase: phase.into(), start, target, paused_ms: 0., paused: false, paused_at: 0. };
        assert_eq!(pill_look(&s(now - 60_500., 1_500_000., "focus")).txt, "23:59");
        assert_eq!(pill_look(&s(now - 1_510_500., 1_500_000., "focus")).txt, "+00:10");
        assert_eq!(pill_look(&s(now, 3_725_000., "focus")).txt, "1:02:04");
        assert_eq!(pill_look(&s(now, 300_000., "break")).bg, "#1d4d3f");
    }
    #[test]
    fn sounds_are_wavs() {
        let c = chime(true);
        assert_eq!(&c[..4], b"RIFF");
        assert_eq!(c.len(), 44 + (0.56f32 * 22050.) as usize * 2);
    }
}
