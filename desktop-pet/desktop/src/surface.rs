//! Native Win32 panels. One disposable process per open surface.
use super::*;
use std::cell::RefCell;
use windows_sys::Win32::UI::Controls::{EM_SETCUEBANNER, EM_SETLIMITTEXT, EM_SETSEL};
mod actor;
mod events;
mod pages;
mod paint;
mod voice;
use paint::*;
const INPUT: u32 = WM_APP + 22;
const CHANGED: u32 = WM_APP + 23;
const RESIZED: u32 = WM_APP + 24;
const CLOSE: u32 = WM_APP + 25;
const LOST: u32 = WM_APP + 26;
thread_local! {static FRAME:RefCell<Option<Frame>>=const{RefCell::new(None)};}
fn emit(v: V) {
    let mut out = std::io::stdout().lock();
    let _ = writeln!(out, "{v}");
    let _ = out.flush();
}
fn post(ch: &str, data: V) {
    emit(json!({"ch":ch,"data":data}))
}
fn tell(ch: &str) {
    post(ch, V::Null)
}
unsafe extern "system" fn proc(h: HWND, msg: u32, w: usize, l: isize) -> isize {
    match msg {
        WM_PAINT => {
            FRAME.with(|f| {
                if let Some(f) = f.borrow_mut().as_mut() {
                    f.paint(h)
                } else {
                    ValidateRect(h, null_mut());
                }
            });
            return 0;
        }
        WM_ERASEBKGND => return 1,
        WM_CTLCOLOREDIT => {
            let bg = FRAME.with(|f| f.borrow().as_ref().map_or(PAPER, |fr| fr.page.base));
            let dc = w as HDC;
            let color = rgb(if bg == PAPER { 0xffffff } else { bg });
            SetTextColor(dc, rgb(INK));
            SetBkColor(dc, color);
            SetDCBrushColor(dc, color);
            return GetStockObject(DC_BRUSH) as isize;
        }
        WM_ACTIVATE => {
            post("active", json!(w & 65535 != 0));
            if w & 65535 == 0 {
                PostMessageW(h, LOST, 0, 0);
            }
        }
        WM_EXITSIZEMOVE => {
            let mut r = zeroed();
            GetWindowRect(h, &mut r);
            post(
                "bounds",
                json!([r.left, r.top, r.right - r.left, r.bottom - r.top]),
            )
        }
        WM_GETMINMAXINFO => {
            let m = &mut *(l as *mut MINMAXINFO);
            let d = GetDpiForWindow(h) as i32;
            m.ptMinTrackSize = POINT {
                x: px(170, d),
                y: px(130, d),
            };
            return 0;
        }
        WM_SIZE => {
            PostMessageW(h, RESIZED, 0, 0);
        }
        WM_DPICHANGED => {
            let r = &*(l as *const RECT);
            SetWindowPos(
                h,
                null_mut(),
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                SWP_NOZORDER | SWP_NOACTIVATE,
            );
            PostMessageW(h, RESIZED, 0, 0);
        }
        WM_COMMAND if w >> 16 == EN_CHANGE as usize => {
            PostMessageW(h, CHANGED, 0, l);
        }
        WM_CLOSE => {
            PostMessageW(h, CLOSE, 0, 0);
            return 0;
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            return 0;
        }
        _ => {}
    }
    DefWindowProcW(h, msg, w, l)
}
struct Edit {
    key: String,
    h: HWND,
    font: HFONT,
    dpi: i32,
}
impl Drop for Edit {
    fn drop(&mut self) {
        unsafe {
            DestroyWindow(self.h);
            DeleteObject(self.font);
        }
    }
}
struct Ui {
    h: HWND,
    dim: HWND,
    kind: String,
    test: bool,
    profile: PathBuf,
    init: V,
    v: V,
    s: V,
    mode: String,
    words: String,
    hover: String,
    scroll: i32,
    limit: i32,
    highlight: usize,
    fields: HashMap<String, String>,
    edits: Vec<Edit>,
    next: u32,
    requests: HashMap<i64, (String, V)>,
    focus: String,
    last_height: i32,
    ready: bool,
    bounds: [i32; 4],
    due: i64,
    deadline: i64,
    start: i64,
    dirty: bool,
    saving: bool,
    closing: String,
    displayed: bool,
    actor: actor::Actor,
    timer: u32,
    region: (i32, i32),
}
impl Ui {
    fn new(h: HWND, kind: &str, p: &Path) -> Self {
        Self {
            h,
            dim: null_mut(),
            kind: kind.into(),
            profile: p.into(),
            test: arg("--test-ui").is_some(),
            init: V::Null,
            v: V::Null,
            s: json!({"due":"plan","color":"mint","picked":[],"note":{},"step":0}),
            mode: "chat".into(),
            words: String::new(),
            hover: String::new(),
            scroll: 0,
            limit: 0,
            highlight: 0,
            fields: HashMap::new(),
            edits: vec![],
            next: 0,
            requests: HashMap::new(),
            focus: String::new(),
            last_height: 0,
            ready: false,
            bounds: [0; 4],
            due: 0,
            deadline: 0,
            start: 0,
            dirty: false,
            saving: false,
            closing: String::new(),
            displayed: false,
            actor: Default::default(),
            timer: 0,
            region: (0, 0),
        }
    }
    fn ask(&mut self, ch: &str, tag: &str, data: V) {
        self.next += 1;
        self.requests
            .insert(self.next.into(), (tag.into(), data.clone()));
        emit(json!({"ch":ch,"data":data,"id":self.next}))
    }
    fn op(&mut self, tag: &str, data: V) {
        self.ask("op", tag, data)
    }
    fn ext(&mut self, k: &str) {
        self.ask("ext", k, json!({"k":k}))
    }
    fn field(&self, k: &str) -> &str {
        self.fields.get(k).map(String::as_str).unwrap_or("")
    }
    fn name(&self) -> &str {
        st(&self.init["toad"])
    }
    fn stage(&self) -> bool {
        matches!(self.kind.as_str(), "stage" | "study")
    }
    fn dpi(&self) -> i32 {
        unsafe { GetDpiForWindow(self.h).max(96) as i32 }
    }
    fn client(&self) -> (i32, i32) {
        unsafe {
            let mut b = zeroed();
            GetClientRect(self.h, &mut b);
            let d = self.dpi();
            ((b.right * 96 + d / 2) / d, (b.bottom * 96 + d / 2) / d)
        }
    }
    fn hit(&self, l: isize) -> String {
        let d = self.dpi();
        let x = l as i16 as i32 * 96 / d;
        let y = (l >> 16) as i16 as i32 * 96 / d + self.scroll;
        FRAME.with(|f| {
            f.borrow()
                .as_ref()
                .and_then(|f| {
                    f.page
                        .hits
                        .iter()
                        .rev()
                        .find(|(b, _)| b.inside(x, y))
                        .map(|a| a.1.clone())
                })
                .unwrap_or_default()
        })
    }
    fn actions(&self) -> Vec<String> {
        FRAME.with(|f| {
            f.borrow()
                .as_ref()
                .map(|f| f.page.hits.iter().map(|x| x.1.clone()).collect())
                .unwrap_or_default()
        })
    }
    fn update_text(&mut self, h: HWND) {
        if let Some(e) = self.edits.iter().find(|e| e.h == h) {
            unsafe {
                let mut buf = vec![0; GetWindowTextLengthW(h) as usize + 1];
                let n = GetWindowTextW(h, buf.as_mut_ptr(), buf.len() as i32);
                let text = String::from_utf16_lossy(&buf[..n as usize]).replace("\r\n", "\n");
                if self.field(&e.key) != text {
                    self.fields.insert(e.key.clone(), text);
                    if self.kind == "note" {
                        self.dirty = true;
                        self.due = now() + 900
                    }
                    if self.mode == "checkup" {
                        self.deadline = 0
                    }
                }
            }
        }
    }
    fn set_text(&mut self, key: &str, val: &str) {
        self.fields.insert(key.into(), val.into());
        if let Some(e) = self.edits.iter().find(|e| e.key == key) {
            unsafe {
                SetWindowTextW(e.h, wide(&val.replace('\n', "\r\n")).as_ptr());
            }
        }
    }
    fn read_note(&mut self) {
        if self.kind == "note" {
            if let Some(e) = self.edits.first() {
                self.update_text(e.h)
            }
        }
    }
    unsafe fn draw(&mut self) {
        if !self.ready || (self.kind == "stage" && self.mode == "chat") {
            return;
        }
        let d = self.dpi();
        let (w, h) = self.client();
        let mut page = self.page(w, h);
        if self.kind == "panel" {
            let wanted = page.y + 48;
            if self.last_height != wanted {
                self.last_height = wanted;
                post("panel-height", json!(wanted))
            }
        }
        if self.stage() && self.bounds[2] > 0 {
            self.position_stage(&mut page, d);
        }
        let (w, h) = self.client();
        self.limit = (page.y - h).max(0);
        self.scroll = self.scroll.clamp(0, self.limit);
        if self.limit > 0 {
            let hh = (h * h / page.y).max(18);
            page.fill(
                Box2(
                    w - 5,
                    (h - hh) * self.scroll / self.limit + self.scroll,
                    3,
                    hh,
                ),
                0xb5b8ab,
                2,
            );
        }
        let mut live = vec![];
        for (b, key, cue, multi) in &page.inputs {
            let e = if let Some(pos) = self.edits.iter().position(|e| e.key == *key && e.dpi == d) {
                self.edits.remove(pos)
            } else {
                let style = WS_CHILD
                    | WS_TABSTOP
                    | if *multi {
                        (ES_MULTILINE | ES_AUTOVSCROLL | ES_WANTRETURN) as u32 | WS_VSCROLL
                    } else {
                        ES_AUTOHSCROLL as u32
                    };
                let val = self.field(key).replace('\n', "\r\n");
                let hwnd = CreateWindowExW(
                    0,
                    wide("EDIT").as_ptr(),
                    wide(&val).as_ptr(),
                    style,
                    0,
                    0,
                    0,
                    0,
                    self.h,
                    null_mut(),
                    GetModuleHandleW(null_mut()),
                    null_mut(),
                );
                let font = font(if self.kind == "note" { 15 } else { 14 }, d);
                SendMessageW(hwnd, WM_SETFONT, font as usize, 1);
                SendMessageW(
                    hwnd,
                    EM_SETLIMITTEXT,
                    match key.as_str() {
                        "task" => 200,
                        "check" => 500,
                        "nick" => 12,
                        "name" => 80,
                        "journal" => 4000,
                        "cycle" => 2000,
                        _ => 5000,
                    },
                    0,
                );
                SendMessageW(hwnd, EM_SETCUEBANNER, 1, wide(cue).as_ptr() as isize);
                Edit {
                    h: hwnd,
                    key: key.clone(),
                    font,
                    dpi: d,
                }
            };
            let r = b.physical(d);
            let y = r.top - px(self.scroll, d);
            SetWindowPos(
                e.h,
                null_mut(),
                r.left,
                y,
                r.right - r.left,
                r.bottom - r.top,
                SWP_NOZORDER | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
            if self.focus == *key && !self.test && GetForegroundWindow() == self.h {
                SetFocus(e.h);
                SendMessageW(e.h, EM_SETSEL, usize::MAX, -1);
                self.focus.clear()
            }
            live.push(e)
        }
        self.edits = live;
        FRAME.with(|f| {
            let mut guard = f.borrow_mut();
            let fr = guard.as_mut().unwrap();
            if self.test
                && self
                    .mode
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-')
            {
                let key = format!("{}-{}", self.kind, self.mode);
                if !self.profile.join(format!("{key}.png")).exists() {
                    fr.capture = Some(key)
                }
            }
            fr.page = page;
            fr.scroll = self.scroll;
            fr.dpi = d
        });
        let rr = px(if self.kind == "note" { 22 } else { 44 }, d);
        let mut rect = zeroed();
        GetClientRect(self.h, &mut rect);
        if self.region != (rect.right, rect.bottom) {
            self.region = (rect.right, rect.bottom);
            let region = CreateRoundRectRgn(0, 0, rect.right + 1, rect.bottom + 1, rr, rr);
            if SetWindowRgn(self.h, region, 1) == 0 {
                DeleteObject(region);
            }
        }
        InvalidateRect(self.h, null_mut(), 0);
        let moving = self.start > 0 || self.entering();
        let ticking = self.due > 0
            || self.deadline > 0
            || (!self.v["session"].is_null() && self.kind == "panel");
        let rate = if moving {
            40
        } else if self.due > 0 {
            200
        } else if ticking {
            1000
        } else {
            0
        };
        if self.timer != rate {
            self.timer = rate;
            if rate == 0 {
                KillTimer(self.h, 1);
            } else {
                SetTimer(self.h, 1, rate, None);
            }
        }
    }
    unsafe fn place(&mut self, m: &V) {
        for i in 0..4 {
            self.bounds[i] = num(&m["box"][i]) as i32
        }
        let [mut x, mut y, mut w, mut h] = self.bounds;
        let d = (shell::work(x + w / 2, y + h / 2).1 * 96.) as i32;
        if self.kind == "panel" {
            let pad = px(24, d);
            x += pad;
            y += pad;
            w -= pad * 2;
            h -= pad * 2
        }
        if self.stage() {
            if !self.test && self.dim.is_null() {
                self.dim = CreateWindowExW(
                    WS_EX_TOOLWINDOW | WS_EX_LAYERED | WS_EX_NOACTIVATE,
                    wide("STATIC").as_ptr(),
                    null_mut(),
                    WS_POPUP | 4,
                    x,
                    y,
                    w,
                    h,
                    null_mut(),
                    null_mut(),
                    GetModuleHandleW(null_mut()),
                    null_mut(),
                );
                SetLayeredWindowAttributes(self.dim, 0, 124, LWA_ALPHA);
                SetWindowPos(
                    self.dim,
                    HWND_TOPMOST,
                    x,
                    y,
                    w,
                    h,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                );
            }
            x += (w - px(400, d)) / 2;
            y += (h - px(400, d)) / 2;
            w = px(400, d);
            h = w;
        }
        SetWindowPos(
            self.h,
            if yes(&m["top"]) {
                HWND_TOPMOST
            } else {
                HWND_NOTOPMOST
            },
            x,
            y,
            w,
            h,
            SWP_NOACTIVATE,
        );
        if yes(&m["show"]) {
            self.displayed = true;
            self.s["activate"] = m["active"].clone()
        }
    }
    unsafe fn reveal(&mut self) {
        if self.ready && self.displayed && !(self.kind == "stage" && self.mode == "chat") {
            self.displayed = false;
            let active = !self.test && yes(&self.s["activate"]);
            ShowWindow(self.h, if active { SW_SHOW } else { SW_SHOWNOACTIVATE });
            if active {
                SetForegroundWindow(self.h);
                if let Some(e) = self.edits.iter().find(|e| e.key == self.focus) {
                    SetFocus(e.h);
                    self.focus.clear()
                }
            }
        }
    }
    unsafe fn key(&mut self, msg: &MSG) -> bool {
        let k = msg.wParam as u16;
        let ctrl = GetKeyState(VK_CONTROL as i32) < 0;
        let shift = GetKeyState(VK_SHIFT as i32) < 0;
        if k == VK_ESCAPE {
            self.act("close");
            return true;
        }
        if ctrl && self.kind == "note" && matches!(k, 78 | 83) {
            self.act(if k == 78 { "blank" } else { "save" });
            return true;
        }
        if ctrl && k == 65 && msg.hwnd != self.h {
            SendMessageW(msg.hwnd, EM_SETSEL, 0, -1);
            return true;
        }
        if k == VK_TAB {
            let actions = self.actions();
            let count = self.edits.len() + actions.len();
            if count == 0 {
                return true;
            }
            let cur = self
                .edits
                .iter()
                .position(|e| e.h == GetFocus())
                .or_else(|| {
                    actions
                        .iter()
                        .position(|x| x == &self.hover)
                        .map(|n| n + self.edits.len())
                });
            self.highlight = if let Some(i) = cur {
                (i + if shift { count - 1 } else { 1 }) % count
            } else {
                0
            };
            if self.highlight < self.edits.len() {
                SetFocus(self.edits[self.highlight].h);
                self.hover.clear()
            } else {
                SetFocus(self.h);
                self.hover = actions[self.highlight - self.edits.len()].clone();
                let height = self.client().1;
                FRAME.with(|f| {
                    if let Some((b, _)) = f
                        .borrow()
                        .as_ref()
                        .unwrap()
                        .page
                        .hits
                        .iter()
                        .find(|x| x.1 == self.hover)
                    {
                        if b.1 < self.scroll || b.1 + b.3 > self.scroll + height {
                            self.scroll = b.1 - 12
                        }
                    }
                });
            }
            return true;
        }
        if k == VK_RETURN || k == VK_SPACE && msg.hwnd == self.h {
            let action = if let Some(e) = self.edits.iter().find(|e| e.h == msg.hwnd) {
                match e.key.as_str() {
                    "task" => "add",
                    "check" => "answer",
                    "nick" => "rename",
                    "jot" if ctrl => "stick",
                    _ => return false,
                }
            } else if !self.hover.is_empty() {
                &self.hover
            } else {
                match self.mode.as_str() {
                    "ask" => "yes",
                    "intro" => "next",
                    "tasks" => "add",
                    "checkup" => "answer",
                    _ => return false,
                }
            };
            self.act(&action.to_owned());
            return true;
        }
        false
    }
}
pub unsafe fn run(kind: &str, profile: &Path) -> Result<(), Box<dyn std::error::Error>> {
    if !matches!(kind, "panel" | "stage" | "study" | "note") {
        return Err("Unknown surface".into());
    }
    let test = arg("--test-ui").is_some();
    FRAME.with(|f| *f.borrow_mut() = Some(Frame::new(profile)));
    let h = window(
        "CatchingDaysNativePanel",
        Some(proc),
        WS_POPUP | WS_CLIPCHILDREN,
        WS_EX_TOOLWINDOW
            | if test {
                WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT
            } else {
                0
            },
    );
    if h.is_null() {
        return Err("Could not create panel".into());
    }
    if test {
        SetLayeredWindowAttributes(h, 0, 0, LWA_ALPHA);
    }
    SetWindowTextW(
        h,
        wide(if kind == "note" {
            "Sticky note"
        } else {
            "Catching Days Toad"
        })
        .as_ptr(),
    );
    let mut ui = Ui::new(h, kind, profile);
    let addr = h as isize;
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        for line in std::io::stdin().lock().lines().map_while(Result::ok) {
            if tx.send(line).is_err() || PostMessageW(addr as HWND, INPUT, 0, 1) == 0 {
                break;
            }
        }
        PostMessageW(addr as HWND, INPUT, 0, 0);
    });
    ui.ask("init", "init", V::Null);
    let mut m: MSG = zeroed();
    while GetMessageW(&mut m, null_mut(), 0, 0) > 0 {
        let l = m.lParam;
        match m.message {
            INPUT if m.hwnd == h => {
                if l == 0 {
                    break;
                }
                let Ok(line) = rx.try_recv() else { continue };
                let Ok(v) = serde_json::from_str::<V>(&line) else {
                    continue;
                };
                match st(&v["cmd"]) {
                    "place" => ui.place(&v),
                    "quit" => break,
                    "top" => {
                        SetWindowPos(
                            h,
                            if yes(&v["on"]) {
                                HWND_TOPMOST
                            } else {
                                HWND_NOTOPMOST
                            },
                            0,
                            0,
                            0,
                            0,
                            SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE,
                        );
                    }
                    "probe" if test => ui.probe(st(&v["action"])),
                    _ => ui.receive(&v),
                }
            }
            CLOSE => ui.act("close"),
            WM_MOUSEWHEEL => {
                ui.scroll = (ui.scroll - (m.wParam as i32 >> 16) * 48 / 120).clamp(0, ui.limit)
            }
            WM_CHAR if m.hwnd != h && kind == "note" => {
                DispatchMessageW(&m);
                ui.read_note();
            }
            WM_KEYDOWN if ui.key(&m) => {}
            WM_MOUSEMOVE if m.hwnd == h => {
                let id = ui.hit(l);
                if ui.hover == id {
                    continue;
                }
                ui.hover = id;
                SetCursor(LoadCursorW(
                    null_mut(),
                    if ui.hover.is_empty() {
                        IDC_ARROW
                    } else {
                        IDC_HAND
                    },
                ));
            }
            WM_LBUTTONDOWN if m.hwnd == h => {
                let id = ui.hit(l);
                if kind == "note" {
                    let (w, ht) = ui.client();
                    let x = l as i16 as i32 * 96 / ui.dpi();
                    let y = (l >> 16) as i16 as i32 * 96 / ui.dpi();
                    let side = if x < 6 {
                        1
                    } else if x > w - 7 {
                        2
                    } else {
                        0
                    };
                    let hit = if y < 6 {
                        12 + side
                    } else if y > ht - 7 {
                        15 + side
                    } else if side != 0 {
                        9 + side
                    } else if y < 39 && id.is_empty() {
                        2
                    } else {
                        0
                    };
                    if hit != 0 {
                        ReleaseCapture();
                        let pt = cursor();
                        SendMessageW(
                            h,
                            WM_NCLBUTTONDOWN,
                            hit,
                            ((pt.x & 65535) | (pt.y << 16)) as isize,
                        );
                        continue;
                    }
                }
                if !id.is_empty() {
                    ui.act(&id)
                }
            }
            CHANGED => ui.update_text(l as HWND),
            LOST if kind == "note" => {
                ui.read_note();
                ui.flush()
            }
            WM_TIMER if m.hwnd == h => ui.tick(),
            RESIZED if m.hwnd == h => {}
            _ => {
                TranslateMessage(&m);
                DispatchMessageW(&m);
                continue;
            }
        }
        ui.draw();
        ui.reveal();
    }
    ui.edits.clear();
    if !ui.dim.is_null() {
        DestroyWindow(ui.dim);
    }
    DestroyWindow(h);
    Ok(())
}
