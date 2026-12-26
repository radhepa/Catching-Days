use super::*;
use pond::MIN;
const DIM: [i32; 3] = [96, 120, 150];
fn new_settings() -> V {
    json!({"size":"m","toad":"hasu","mem":{"said":{},"recent":[],"rung":{},"reminded":{},"blocks":{}},"notes":{},"port":8765,"checkEvery":30,"remind":45,"startAtLogin":false})
}
fn merge(v: &mut V, b: &V) {
    if let (Some(a), Some(b)) = (v.as_object_mut(), b.as_object()) {
        a.extend(b.clone())
    }
}
fn area(v: i32, k: f64) -> i32 {
    (v as f64 * k).round() as i32
}
fn note_color(c: &str) -> bool {
    matches!(c, "lilac" | "mint" | "sky" | "butter" | "peach" | "blush")
}
pub struct App {
    tx: Tx,
    profile: PathBuf,
    dir: PathBuf,
    test: bool,
    pub settings: V,
    pub view: V,
    db: V,
    ops: Vec<V>,
    link: link::Link,
    changed: Option<SystemTime>,
    pub quit: bool,
    pub locked: bool,
    pipes: HashMap<String, Pipe>,
    opened: HashMap<String, i64>,
    last: i64,
    check: i64,
    touch: i64,
    nudge: i64,
    pending: V,
    tick_count: i64,
    away: i64,
    x: i32,
    y: i32,
    edge: String,
    p: f64,
    dpi: f64,
    drag: Option<(i32, i32, i32)>,
    home: Option<(i32, i32)>,
    opts: V,
    active: bool,
    height: i32,
    until: i64,
    ritual: V,
    corner: (i32, i32),
    drafts: HashMap<String, String>,
    study: study::Study,
    wheel: i64,
    last_session: V,
    was_away: bool,
    was_idle: bool,
    crashes: u8,
    note_retries: u8,
    smoke: u32,
    awaiting: bool,
    closing_notes: std::collections::HashSet<String>,
}
impl App {
    pub fn new(tx: Tx, profile: &Path, test: bool) -> Result<Self, String> {
        let mut s = new_settings();
        if profile.join("settings.json").exists() {
            let prev = read(&profile.join("settings.json"))
                .filter(V::is_object)
                .ok_or("Unreadable settings. The file was left unchanged.")?;
            merge(&mut s, &prev);
            let mut mem = new_settings()["mem"].clone();
            merge(&mut mem, &s["mem"]);
            s["mem"] = mem
        }
        if !s["notes"].is_object() {
            s["notes"] = json!({})
        }
        if !NAMES.contains(&st(&s["toad"])) {
            s["toad"] = json!("hasu")
        }
        let home = PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default());
        let mut dirs = vec![
            PathBuf::from(st(&s["appDir"])),
            home.join("Radhe Labs Focus"),
            root().parent().unwrap().into(),
        ];
        if let Some(path) = arg("--app-dir") {
            dirs = vec![path.into()]
        }
        let dir = dirs
            .into_iter()
            .find(|p| p.is_absolute() && p.join("focus-data.json").exists())
            .or_else(|| {
                if test || arg("--app-dir").is_some() {
                    None
                } else {
                    shell::choose_folder()
                }
            })
            .ok_or("Cannot find Catching Days. Choose the folder containing focus-data.json.")?;
        if let Some(page) = arg("--page") {
            if Path::new(&page).components().count() == 1 && page.ends_with(".html") {
                s["page"] = json!(page);
            }
        }
        if !test && std::env::args().any(|a| a == "--start-at-login") {
            s["startAtLogin"] = json!(true);
        }
        s["appDir"] = json!(dir);
        let db = read(&dir.join("focus-data.json"))
            .filter(|d| d["assignments"].is_array())
            .ok_or("Cannot read the pond save. Your files were left unchanged.")?;
        let inbox = dir.join("desktop-pet-inbox.json");
        let old = if inbox.exists() {
            read(&inbox)
                .filter(|x| x["ops"].is_array())
                .ok_or("Unable to read the desktop inbox. It was left untouched.")?
        } else {
            json!({"ops":[]})
        };
        let mut ops = arr(&old["ops"]).to_vec();
        ops.sort_by_key(|o| num(&o["t"]));
        let last = ops
            .last()
            .map(|o| num(&o["t"]))
            .unwrap_or_default()
            .max(num(&db["desktopPet"]["upto"]));
        let mut a = App {
            tx,
            profile: profile.into(),
            dir,
            check: now() + num(&s["checkEvery"]) * MIN,
            settings: s,
            db,
            ops,
            link: link::Link::start(tx),
            last,
            test,
            view: V::Null,
            changed: None,
            pipes: HashMap::new(),
            opened: HashMap::new(),
            quit: false,
            locked: false,
            touch: now(),
            nudge: 0,
            pending: V::Null,
            tick_count: 0,
            away: 0,
            x: 0,
            y: 0,
            edge: String::new(),
            p: 0.,
            dpi: 1.,
            drag: None,
            home: None,
            opts: V::Null,
            active: false,
            height: 330,
            until: 0,
            ritual: V::Null,
            corner: (0, 0),
            drafts: HashMap::new(),
            study: study::Study::new(profile)?,
            wheel: 0,
            last_session: V::Null,
            was_away: false,
            was_idle: false,
            crashes: 0,
            note_retries: 0,
            smoke: 0,
            awaiting: false,
            closing_notes: Default::default(),
        };
        if test && (!a.dir.join(".toad-fixture").exists() || !profile.starts_with(&a.dir)) {
            return Err("Tests need a disposable .toad-fixture folder".into());
        }
        a.spawn_pet()?;
        a.refresh();
        a.inbox(true).map_err(|e| e.to_string())?;
        let keys = a.settings["notes"]
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect::<Vec<_>>();
        for key in keys {
            if a.note(&key).is_some() {
                a.open_note(&key, "mint", false)
            } else {
                a.settings["notes"].as_object_mut().unwrap().remove(&key);
            }
        }
        a.save();
        Ok(a)
    }
    fn save(&self) {
        if let Err(e) = write(&self.profile.join("settings.json"), &self.settings) {
            log(&self.profile, &e.to_string())
        }
    }
    fn inbox(&self, running: bool) -> std::io::Result<()> {
        write(
            &self.dir.join("desktop-pet-inbox.json"),
            &json!({"v":1,"running":running,"pid":std::process::id(),"at":now(),"blocks":true,"port":self.link.port,"ops":self.ops}),
        )
    }
    fn request_quit(&mut self) {
        self.closing_notes = self
            .pipes
            .keys()
            .filter(|k| k.starts_with("note/"))
            .cloned()
            .collect();
        if self.closing_notes.is_empty() {
            self.quit = true;
            return;
        }
        for k in self.closing_notes.clone() {
            self.event(&k, "save-before-quit", V::Null)
        }
    }
    pub fn shutdown(&mut self) {
        self.save();
        let _ = self.inbox(false);
        self.pipes.clear()
    }
    fn send(&mut self, k: &str, v: V) {
        if let Some(w) = self.pipes.get_mut(k) {
            w.send(v)
        }
    }
    fn event(&mut self, k: &str, ch: &str, d: V) {
        self.send(k, json!({"ch":ch,"data":d}))
    }
    fn pet(&mut self, v: V) {
        self.send("pet", v)
    }
    fn has(&self, k: &str) -> bool {
        self.pipes.contains_key(k)
    }
    fn name(&self) -> &str {
        st(&self.settings["toad"])
    }
    fn geo(&self) -> (i32, i32, i32) {
        let s = DIM[match st(&self.settings["size"]) {
            "s" => 0,
            "l" => 2,
            _ => 1,
        }];
        (s, (s * 16 + 5) / 10, s * 3 / 2 + 30)
    }
    fn geometry(&self) -> V {
        let (s, w, h) = self.geo();
        json!({"t":"geo","S":s,"W":w,"H":h,"PILL":30})
    }
    fn spawn_pet(&mut self) -> Result<(), String> {
        let mut c = Command::new(root().join("native/toad-3d.exe"));
        if self.test {
            c.env("TOAD_NATIVE_QUIET", "1");
        }
        self.pipes.insert(
            "pet".into(),
            Pipe::spawn(c, self.tx, "pet").map_err(|e| format!("Cannot start renderer: {e}"))?,
        );
        self.pet(self.geometry());
        self.art();
        Ok(())
    }
    fn art(&mut self) {
        let n = self.name().to_owned();
        let model = self.settings["toads3D"] != false;
        let p = root().join(if model {
            format!("native/models/{n}.mesh")
        } else {
            format!("native/flat/{n}.json")
        });
        self.pet(json!({"t":if model{"model"}else{"art"},"path":p}));
        if !self.test {
            shell::tray(self.tx.0 as HWND, &n, false)
        }
    }
    pub fn restore(&mut self) {
        let (s, w, h) = self.geo();
        let (wa, k) = shell::work(0, 0);
        let pos = &self.settings["pos"];
        let (mut x, mut y) = (wa.right - area(w + 24, k), wa.bottom - area(h + 8, k));
        if pos["x"].is_number() {
            let (px, py) = (num(&pos["x"]) as i32, num(&pos["y"]) as i32);
            let (a, d) = shell::work(px, py);
            let (xx, yy) = if yes(&pos["pixels"]) {
                (px, py)
            } else {
                (a.left + area(px - a.left, d), a.top + area(py - a.top, d))
            };
            if xx + area(w, d) > a.left && xx < a.right && yy + area(h, d) > a.top && yy < a.bottom
            {
                x = xx;
                y = yy;
                let t = area(s, d);
                match st(&self.settings["peek"]["edge"]) {
                    "l" => x -= t,
                    "r" => x += t,
                    "b" => y += t,
                    _ => {}
                }
            }
        }
        self.place(x, y, false);
    }
    fn remember(&mut self) {
        self.settings["pos"] = json!({"x":self.x,"y":self.y,"pixels":true});
        self.settings["peek"] = if self.p > 0.5 {
            json!({"edge":self.edge})
        } else {
            V::Null
        };
        self.save()
    }
    fn place(&mut self, x: i32, y: i32, animate: bool) {
        let (s, w, h) = self.geo();
        let (wa, k) = shell::work(x + area(w, self.dpi) / 2, y + area(h, self.dpi) / 2);
        let (w, h) = (area(w, k), area(h, k));
        let px = x.max(wa.left).min(wa.right - w);
        let py = y.max(wa.top).min(wa.bottom - h);
        let (amount, edge) = [(x - px, "r"), (px - x, "l"), (y - py, "b")]
            .into_iter()
            .max_by_key(|p| p.0)
            .unwrap();
        self.x = px;
        self.y = py;
        self.dpi = k;
        self.edge = if amount > 0 {
            edge.to_owned()
        } else {
            String::new()
        };
        self.p = (amount as f64 / (0.8 * s as f64 * k)).clamp(0., 1.);
        self.pet(json!({"t":"bounds","x":px,"y":py,"w":w,"h":h,"scale":k}));
        self.pet(json!({"t":"peek","edge":self.edge,"p":self.p,"animate":animate}));
    }
    fn offset(&self) -> (i32, i32) {
        let d = (self.geo().0 as f64 * self.dpi * 0.8 * self.p) as i32;
        match self.edge.as_str() {
            "r" => (d, 0),
            "l" => (-d, 0),
            "b" => (0, d),
            _ => (0, 0),
        }
    }
    pub fn drag_tick(&mut self) {
        if let Some((a, b, last)) = self.drag {
            let p = cursor();
            self.place(p.x - a, p.y - b, false);
            self.pet(json!({"t":"drag","on":true,"dx":(p.x-last)as f64/self.dpi}));
            self.drag = Some((a, b, p.x))
        }
    }
    fn pet_input(&mut self, m: &V) {
        match st(&m["t"]) {
            "ready" => {
                self.restore();
                if !self.has("stage") {
                    self.pet(json!({"t":"show"}))
                }
                self.session(true);
            }
            "menu" if !self.test => {
                self.action(shell::menu(self.tx.0 as HWND, &self.settings, &self.view))
            }
            "click" => {
                self.touch = now();
                if yes(&m["pill"]) {
                    self.panel("focus", json!({}))
                } else if self.has("panel") {
                    self.close("panel")
                } else {
                    if self.p > 0.5 {
                        self.react("peek", false, 0)
                    }
                    self.panel("chat", json!({}))
                }
            }
            "drag-start" => {
                self.home = None;
                self.close("panel");
                let (dx, dy) = self.offset();
                self.drag = Some((
                    num(&m["x"]) as i32 - self.x - dx,
                    num(&m["y"]) as i32 - self.y - dy,
                    cursor().x,
                ));
                unsafe {
                    SetTimer(self.tx.0 as HWND, 2, 12, None);
                }
            }
            "drag-end" => {
                unsafe {
                    KillTimer(self.tx.0 as HWND, 2);
                }
                self.drag_tick();
                self.drag = None;
                self.pet(json!({"t":"drag","on":false}));
                self.p = if self.p >= 0.35 { 1. } else { 0. };
                let (a, b) = self.offset();
                self.place(self.x + a, self.y + b, true);
                self.remember()
            }
            "error" => log(&self.profile, st(&m["error"])),
            _ => {}
        }
    }
    fn react(&mut self, kind: &str, sound: bool, ms: i64) {
        let (faces, dur) = match kind {
            "done" => ("fond content pleased proud delighted content", 3200),
            "allDone" => ("chuckle glad proud excited glowing delighted", 4200),
            "bell" => (
                "considering nodding thoughtful encouraging earnest curious",
                5000,
            ),
            "breakOver" => (
                "amused certain thoughtful encouraging earnest curious",
                5000,
            ),
            "focusStart" => ("tender nodding pleased encouraging peaceful nodding", 3200),
            "sessionEnd" => ("fond glad proud proud glowing delighted", 4000),
            "peek" | "remind" => (
                "curious watchful thoughtful encouraging drowsy curious",
                if kind == "peek" { 2600 } else { 3600 },
            ),
            "undone" => (
                "considering certain thoughtful reassuring peaceful thoughtful",
                2200,
            ),
            _ => ("", 0),
        };
        let idx = NAMES
            .iter()
            .position(|&n| n == self.name())
            .unwrap_or(0)
            .min(5);
        self.pet(json!({"t":"react","kind":kind,"face":faces.split_whitespace().nth(idx),"faceMs":dur,"ms":if ms==0{1500}else{ms},"sound":sound&&yes(&self.view["settings"]["sound"])}))
    }
    fn session(&mut self, force: bool) {
        let s = &self.view["session"];
        let v = if s.is_null() {
            V::Null
        } else {
            json!({"phase":s["phase"],"phaseStart":s["phaseStart"],"target":s["target"],"pausedMs":s["pausedMs"],"paused":s["paused"],"pausedAt":s["pausedAt"]})
        };
        if force || v != self.last_session {
            self.last_session = v.clone();
            self.pet(json!({"t":"session","s":v}))
        }
        if force {
            self.pet(json!({"t":"motion","on":self.view["settings"]["pondMotion"]!=false}))
        }
    }
    fn note(&self, id: &str) -> Option<&V> {
        arr(&self.view["notes"]).iter().find(|n| n["id"] == id)
    }
    fn refresh(&mut self) {
        let upto = num(&self.db["desktopPet"]["upto"]);
        self.last = self.last.max(upto);
        let old = self.ops.len();
        self.ops.retain(|o| num(&o["t"]) > upto);
        if old != self.ops.len() {
            let _ = self.inbox(true);
        }
        self.link.publish(&self.ops, self.name());
        let (version, open, visible, _) = self.link.status();
        let mut v = pond::build(&self.db, &self.ops, now());
        v["appOpen"] = json!(open);
        v["appVisible"] = json!(visible);
        v["appOld"] = json!(version < 2);
        v["size"] = self.settings["size"].clone();
        v["toad"] = json!(self.name());
        v["desk"] = json!(self
            .pipes
            .keys()
            .filter_map(|k| k.strip_prefix("note/"))
            .collect::<Vec<_>>());
        if self
            .study
            .award(&self.view["session"], &v["session"], &self.db)
        {
            self.wheel = now() + 1200;
        }
        let motion = v["settings"]["pondMotion"] != self.view["settings"]["pondMotion"];
        self.view = v;
        self.session(motion);
        if self.has("panel") {
            self.event("panel", "view", self.view.clone())
        }
        for k in self
            .pipes
            .keys()
            .filter(|k| k.starts_with("note/"))
            .cloned()
            .collect::<Vec<_>>()
        {
            let id = &k[5..];
            if let Some(n) = self.note(id).cloned() {
                self.drafts.remove(id);
                self.event(
                    &k,
                    "note",
                    json!({"note":n,"top":self.settings["notes"][id]["top"]}),
                )
            } else if !self.drafts.contains_key(id) {
                self.close(&k)
            }
        }
    }
    fn append(&mut self, mut op: V) -> V {
        self.last = now().max(self.last + 1);
        op["id"] = json!(uid());
        op["t"] = json!(self.last);
        self.ops.push(op.clone());
        if let Err(e) = self.inbox(true) {
            self.ops.pop();
            log(&self.profile, &e.to_string());
            return json!({"ok":false,"why":"save"});
        }
        self.refresh();
        json!({"ok":true,"op":op})
    }
    fn operation(&mut self, o: &V) -> V {
        let fail = json!({"ok":false});
        let k = st(&o["k"]);
        let act = st(&o["act"]);
        let version = self.link.status().0;
        if (matches!(k, "add" | "note") && version < 2) || (k == "checkin" && version < 3) {
            return json!({"ok":false,"why":"reload"});
        }
        let line = |key: &str, n| {
            st(&o[key])
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(n)
                .collect::<String>()
        };
        let text = |key: &str, n| st(&o[key]).trim().chars().take(n).collect::<String>();
        match k {
            "task" => {
                if !o["aid"].is_string()
                    || !(arr(&self.db["assignments"])
                        .iter()
                        .any(|a| a["id"] == o["aid"] && !yes(&a["ann"]))
                        || self
                            .ops
                            .iter()
                            .any(|v| v["k"] == "add" && v["aid"] == o["aid"]))
                {
                    return fail;
                }
                self.append(json!({"k":k,"aid":o["aid"],"on":yes(&o["on"])}))
            }
            "checkin" => {
                let t = line("text", 500);
                if t.is_empty() {
                    return fail;
                }
                self.append(json!({"k":k,"text":t,"kind":text("kind",20),"toad":self.name()}))
            }
            "add" => {
                let t = line("title", 200);
                if t.is_empty() {
                    return fail;
                }
                let id = uid();
                let today = st(&self.view["today"]);
                let due = match st(&o["due"]) {
                    "today" => today.to_owned(),
                    "tomorrow" => pond::plus(today, 1),
                    v if pond::date(v).is_some() => v.to_owned(),
                    _ => String::new(),
                };
                let cls = arr(&self.view["classes"])
                    .iter()
                    .find(|c| c["id"] == o["cls"])
                    .map(|c| &c["id"]);
                let mut r=self.append(json!({"k":k,"title":t,"aid":id,"due":due,"plan":if o["due"]=="plan"{today}else{""},"cls":cls}));
                r["aid"] = json!(id);
                r
            }
            "note" => {
                let c = st(&o["color"]);
                let color = note_color(c).then_some(c);
                let t = text("text", 5000);
                let mut id = st(&o["nid"]).to_owned();
                if act == "add" {
                    if t.is_empty() {
                        return fail;
                    }
                    if !self.drafts.contains_key(&id) {
                        id = uid()
                    }
                    let mut r=self.append(json!({"k":k,"act":"add","nid":id,"text":t,"color":color.unwrap_or("mint")}));
                    r["nid"] = json!(id);
                    if yes(&r["ok"]) {
                        if yes(&o["desk"]) {
                            self.open_note(&id, c, false)
                        }
                        self.save()
                    }
                    r
                } else if self.note(&id).is_none() {
                    fail
                } else if act == "edit" && (!t.is_empty() || color.is_some()) {
                    self.append(json!({"k":k,"act":act,"nid":id,"text":t,"color":color}))
                } else if act == "archive" {
                    self.append(json!({"k":k,"act":act,"nid":id}))
                } else {
                    fail
                }
            }
            "focus" => {
                let s = &self.view["session"];
                if act == "start" {
                    if !s.is_null() {
                        return json!({"ok":false,"why":"running"});
                    }
                    let f = int(&o["f"], num(&self.view["settings"]["focus"])).clamp(5, 180);
                    let b = int(&o["b"], num(&self.view["settings"]["brk"])).clamp(1, 90);
                    return self.append(json!({"k":k,"act":act,"sid":uid(),"f":f,"b":b,"ids":arr(&o["ids"]).iter().filter(|x|x.is_string()).take(12).collect::<Vec<_>>(),"name":text("name",80)}));
                }
                if s.is_null() {
                    return json!({"ok":false,"why":"none"});
                }
                let sid = s["id"].clone();
                let n = arr(&s["cycles"]).len();
                let rating = (1..=5).contains(&num(&o["r"])).then(|| num(&o["r"]));
                match act {
                    "pause" | "resume" => self.append(json!({"k":k,"act":act,"sid":sid})),
                    "break-end" => self.append(json!({"k":k,"act":act,"sid":sid,"n":n})),
                    "rate" | "finish" => {
                        if act == "rate"
                            || (!o["r"].is_null() && matches!(st(&s["phase"]), "focus" | "rating"))
                        {
                            let r=self.append(json!({"k":k,"act":"rate","sid":sid,"n":int(&s["pending"]["n"],(n+1)as i64),"r":rating,"j":if act=="rate"{text("j",2000)}else{String::new()}}));
                            if act == "rate" || !yes(&r["ok"]) {
                                return r;
                            }
                        }
                        self.append(json!({"k":k,"act":"finish","sid":sid,"name":text("name",80),"j":text("j",4000)}))
                    }
                    _ => fail,
                }
            }
            _ => fail,
        }
    }

    fn open(&mut self, key: &str, kind: &str) {
        if self.has(key) {
            return;
        }
        let mut cmd = Command::new(std::env::current_exe().unwrap());
        cmd.arg(format!("--surface={kind}"))
            .arg(format!("--root={}", root().display()))
            .arg(format!("--art={}", self.dir.display()))
            .arg(format!("--profile={}", self.profile.display()));
        if self.test {
            cmd.arg("--test-ui=1");
        }
        match Pipe::spawn(cmd, self.tx, key) {
            Ok(p) => {
                self.pipes.insert(key.into(), p);
                self.opened.insert(key.into(), now());
            }
            Err(e) => log(&self.profile, &e.to_string()),
        }
    }
    fn close(&mut self, k: &str) {
        self.pipes.remove(k);
        self.opened.remove(k);
        if k == "stage" {
            self.pet(json!({"t":"show"}));
            self.ritual = V::Null
        }
        if k == "panel" {
            self.active = false;
            self.until = 0;
            if let Some((x, y)) = self.home.take() {
                self.place(x, y, true)
            }
        }
        if let Some(id) = k.strip_prefix("note/") {
            self.drafts.remove(id);
            self.settings["notes"].as_object_mut().unwrap().remove(id);
            self.save();
        }
    }
    fn init(&self, key: &str) -> V {
        let mut names = json!({});
        for (i, n) in NAMES.iter().enumerate() {
            names[*n] = json!(LABELS[i])
        }
        let note=key.strip_prefix("note/").map(|id|{let n=self.note(id);json!({"id":id,"draft":n.is_none(),"color":n.map(|n|st(&n["color"])).or_else(||self.drafts.get(id).map(String::as_str)).unwrap_or("mint"),"top":self.settings["notes"][id]["top"],"data":n})});
        let s = &self.settings;
        json!({"who":key,"view":self.view,"geo":self.geometry(),"note":note,"ritual":self.ritual,"toad":self.name(),"size":s["size"],"mem":s["mem"],"names":names,"toads":NAMES,"checkEvery":s["checkEvery"],"checkOpts":CHECK,"remind":s["remind"],"remindOpts":REMIND,"login":yes(&s["startAtLogin"]),"loginLabel":"Start with Windows","ext":self.study.enabled})
    }
    fn panel(&mut self, mode: &str, mut opts: V) {
        if self.has("stage") {
            return;
        }
        if self.has("panel")
            && self.active
            && yes(&opts["quiet"])
            && mode != "rate"
            && mode != "break-over"
        {
            return;
        }
        self.touch = now();
        opts["mode"] = json!(mode);
        opts["peeking"] = json!(self.p > 0.5);
        self.until = match st(&opts["reason"]) {
            "remind" => now() + 45000,
            "block" => now() + 180000,
            _ => 0,
        };
        self.opts = opts;
        if self.has("panel") {
            self.event("panel", "open", self.opts.clone());
            self.panel_box(true)
        } else {
            self.open("panel", "panel");
            self.panel_box(true)
        }
    }
    fn panel_box(&mut self, show: bool) {
        let (s, w, h) = self.geo();
        let (a, k) = shell::work(
            self.x + area(w, self.dpi) / 2,
            self.y + area(h, self.dpi) / 2,
        );
        let maxh = ((a.bottom - a.top) as f64 / k) as i32 - 16;
        let wid = area(388, k).min(a.right - a.left);
        let ht = area(self.height.min(maxh), k);
        let px = self.x + area(w / 2, k);
        let py = self.y + area(h, k);
        let bottom = self.edge == "b" && self.p > 0.5;
        let x = if bottom {
            px - wid / 2
        } else if px > (a.left + a.right) / 2 {
            px - area(s / 2 - 6, k) - wid
        } else {
            px + area(s / 2 - 6, k)
        };
        let x = x.min(a.right - wid - 6).max(a.left);
        let y = (py - ht + if bottom { -area(s / 2, k) } else { 0 })
            .min(a.bottom - ht - 6)
            .max(a.top + 6);
        self.send("panel",json!({"cmd":"place","box":[x,y,wid,ht],"top":true,"show":show,"active":!yes(&self.opts["quiet"])}));
        if show {
            self.event("panel","side",json!({"side":if x<px{"left"}else{"right"},"maxH":maxh,"toadY":((py-y)as f64/k)-s as f64/2.}))
        }
    }
    fn open_note(&mut self, id: &str, color: &str, focus: bool) {
        let key = format!("note/{id}");
        if self.note(id).is_none() {
            self.drafts.insert(
                id.into(),
                if note_color(color) {
                    color.into()
                } else {
                    "mint".into()
                },
            );
        }
        let (a, k) = shell::work(self.x, self.y);
        let n = self.pipes.keys().filter(|s| s.starts_with("note/")).count() as i32 % 6;
        let old = &self.settings["notes"][id];
        let mut b = if old["x"].is_number() {
            old.clone()
        } else {
            let x = if self.x > (a.left + a.right) / 2 {
                self.x - area(250 + 26 * n, k)
            } else {
                self.x + area(self.geo().1 + 26 * n, k)
            };
            json!({"x":x,"y":self.y-area(40+26*n,k),"w":area(240,k),"h":area(220,k),"pixels":true,"top":false})
        };
        if !yes(&b["pixels"]) {
            for k1 in ["x", "y", "w", "h"] {
                b[k1] = json!(area(num(&b[k1]) as i32, k))
            }
            b["pixels"] = json!(true);
        }
        let mut x = num(&b["x"]) as i32;
        let mut y = num(&b["y"]) as i32;
        let (mut wa, scale) = shell::work(x, y);
        if x < wa.left - 100 || x > wa.right - 20 || y < wa.top - 10 || y > wa.bottom - 30 {
            wa = a;
            x = self.x;
            y = self.y
        }
        let w = (num(&b["w"]) as i32).max(area(170, scale));
        let h = (num(&b["h"]) as i32).max(area(130, scale));
        x = x.min(wa.right - w).max(wa.left);
        y = y.min(wa.bottom - h).max(wa.top);
        self.settings["notes"][id] = b.clone();
        self.open(&key, "note");
        self.send(
            &key,
            json!({"cmd":"place","box":[x,y,w,h],"show":true,"top":yes(&b["top"]),"active":focus}),
        );
        self.save();
        self.refresh()
    }
    fn ritual(&mut self, o: &V) {
        if self.has("stage") {
            return;
        }
        if !self.view["session"].is_null() {
            self.panel("focus", json!({}));
            return;
        }
        self.close("panel");
        let (s, w, h) = self.geo();
        let (a, k) = shell::work(self.x, self.y);
        let right = self.x + area(w / 2, k) >= (a.left + a.right) / 2;
        self.corner = (
            if right { a.right - area(w, k) } else { a.left },
            a.bottom - area(h + 10, k),
        );
        let xy = |x: i32, y: i32| json!({"x":(x-a.left)as f64/k+(w-s)as f64/2.,"y":(y-a.top)as f64/k+(h-30-s)as f64,"s":s,"fade":self.p>0.5});
        let c = &self.view["settings"];
        let last = &self.settings["mem"]["rhythm"];
        self.ritual = json!({"f":int(&o["f"],int(&last[0],num(&c["focus"]))),"b":int(&o["b"],int(&last[1],num(&c["brk"]))),"ids":arr(&o["ids"]),"fixed":o["f"].is_number(),"usual":[c["focus"],c["brk"]],"name":st(&o["name"]),"sound":c["sound"],"from":xy(self.x,self.y),"to":xy(self.corner.0,self.corner.1)});
        self.open("stage", "stage");
        self.fullscreen("stage", a)
    }
    fn fullscreen(&mut self, key: &str, a: RECT) {
        self.send(key,json!({"cmd":"place","box":[a.left,a.top,a.right-a.left,a.bottom-a.top],"show":true,"top":true,"active":true}))
    }
    fn study_stage(&mut self, scene: &str) {
        if self.has("study") || self.has("stage") {
            return;
        }
        self.close("panel");
        let p = cursor();
        let (a, _) = shell::work(p.x, p.y);
        self.study.scene = scene.into();
        self.study.guest = NAMES
            .iter()
            .filter(|&&n| n != self.name())
            .nth(now() as usize % 8)
            .unwrap()
            .to_string();
        self.open("study", "study");
        self.fullscreen("study", a)
    }
    pub fn action(&mut self, i: u32) {
        match i {
            1 => self.panel("chat", json!({})),
            2 | 5 => self.panel("tasks", json!({"add":i==5})),
            3 => self.panel("day", json!({})),
            4 => self.ritual(&V::Null),
            6 => self.open_note(&uid(), "mint", true),
            7 => self.panel("notes", json!({})),
            8 => {
                let ids = self.settings["notes"]
                    .as_object()
                    .unwrap()
                    .keys()
                    .cloned()
                    .collect::<Vec<_>>();
                for id in ids {
                    self.open_note(&id, "mint", true)
                }
            }
            9 => {
                self.settings["quietDay"] = if self.settings["quietDay"] == self.view["today"] {
                    V::Null
                } else {
                    self.view["today"].clone()
                }
            }
            10 => {
                self.check = now() + num(&self.settings["checkEvery"]) * MIN;
                self.panel("checkup", json!({"reason":"checkup"}))
            }
            11 => {
                self.settings["toads3D"] = json!(self.settings["toads3D"] == false);
                self.art()
            }
            12 => {
                self.settings["pos"] = V::Null;
                self.settings["peek"] = V::Null;
                self.restore();
                self.pet(json!({"t":"show"}))
            }
            13 if !self.test => shell::open(&self.dir, &self.settings),
            14 if !self.test => {
                let on = !yes(&self.settings["startAtLogin"]);
                if shell::startup(on) {
                    self.settings["startAtLogin"] = json!(on)
                }
            }
            15 => self.request_quit(),
            20..=28 => {
                self.settings["toad"] = json!(NAMES[(i - 20) as usize]);
                self.art();
                self.event("panel", "toad", json!({"name":self.name()}));
                self.refresh()
            }
            30..=32 => {
                let (_, w, h) = self.geo();
                self.settings["size"] = json!(["s", "m", "l"][(i - 30) as usize]);
                let (_, nw, nh) = self.geo();
                self.pet(self.geometry());
                let (dx, dy) = self.offset();
                self.place(
                    self.x + area((w - nw) / 2, self.dpi) + dx,
                    self.y + area(h - nh, self.dpi) + dy,
                    false,
                );
                self.remember();
                self.refresh()
            }
            100..=220 if CHECK.contains(&(i as i64 - 100)) => {
                let n = i - 100;
                self.settings["checkEvery"] = json!(n);
                self.check = now() + n as i64 * MIN;
                self.event("panel", "checkup", json!({"every":n}))
            }
            200..=320 if REMIND.contains(&(i as i64 - 200)) => {
                self.settings["remind"] = json!(i - 200);
                self.touch = now();
                self.event("panel", "remind-set", json!(i - 200))
            }
            _ => return,
        }
        self.save()
    }
    pub fn receive(&mut self, source: &str, v: V) {
        if source == "link" {
            self.refresh();
            return;
        }
        let Some((token, key)) = source.split_once(':') else {
            return;
        };
        if self.pipes.get(key).is_none_or(|p| p.token != token) {
            return;
        }
        let ch = st(&v["ch"]);
        let d = &v["data"];
        let nid = key.strip_prefix("note/");
        if ch == "exit" {
            log(
                &self.profile,
                &format!("{key} closed unexpectedly ({})", v["code"]),
            );
            if key == "pet" {
                self.crashes += 1;
                if self.crashes > 2 || self.spawn_pet().is_err() {
                    self.quit = true
                }
            } else if let Some(id) = nid {
                self.pipes.remove(key);
                self.opened.remove(key);
                if self.note(id).is_some() && self.note_retries < 2 {
                    self.note_retries += 1;
                    self.open_note(id, "mint", false)
                }
            } else {
                self.close(key)
            }
            return;
        }
        if key == "pet" {
            self.pet_input(&v);
            return;
        }
        let mut response = V::Null;
        match ch {
            "init" => response = self.init(key),
            "op" => response = self.operation(d),
            "loaded" => {
                if key != "stage" && key != "panel" {
                    self.opened.remove(key);
                }
            }
            "panel-height" if key == "panel" => {
                self.height = (num(d) as i32).clamp(120, 900);
                let first = self.opened.remove(key).is_some();
                if first {
                    self.event(key, "open", self.opts.clone())
                }
                self.panel_box(first)
            }
            "active" if key == "panel" => {
                if yes(d) {
                    self.active = true
                } else if self.active && !self.test {
                    self.close(key)
                }
            }
            "panel-pin" => {
                self.active = true;
                self.until = 0
            }
            "panel-close" => self.close("panel"),
            "window-close" => {
                if nid.is_some() {
                    self.event(key, "flush", V::Null)
                } else {
                    self.close(key)
                }
            }
            "mem" => {
                merge(&mut self.settings["mem"], d);
                self.save()
            }
            "react" => self.react(
                st(&d["kind"]),
                yes(&d["sound"]),
                num(&d["ms"]).clamp(0, 60000),
            ),
            "set-toad" => {
                if let Some(i) = NAMES.iter().position(|&n| n == st(d)) {
                    self.action(20 + i as u32)
                }
            }
            "set-size" => {
                if let Some(i) = ["s", "m", "l"].iter().position(|&n| n == st(d)) {
                    self.action(30 + i as u32)
                }
            }
            "set-login" if yes(d) != yes(&self.settings["startAtLogin"]) => self.action(14),
            "set-checkup" if CHECK.contains(&num(d)) => self.action(100 + num(d) as u32),
            "set-remind" if REMIND.contains(&num(d)) => self.action(200 + num(d) as u32),
            "open-app" => self.action(13),
            "quit" => self.request_quit(),
            "saved" if self.closing_notes.remove(key) => {
                self.quit = self.closing_notes.is_empty();
            }
            "save-failed" => self.closing_notes.clear(),
            "note-new" => {
                self.close("panel");
                self.open_note(&uid(), st(d), true)
            }
            "note-show" if self.note(st(d)).is_some() => {
                self.close("panel");
                self.open_note(st(d), "mint", true)
            }
            "note-hide" => self.event(&format!("note/{}", st(d)), "flush", V::Null),
            "note-close" if nid.is_some() => {
                self.close(key);
                self.refresh()
            }
            "note-top" => {
                if let Some(id) = nid {
                    self.settings["notes"][id]["top"] = json!(yes(d));
                    self.save();
                    self.send(key, json!({"cmd":"top","on":yes(d)}))
                }
            }
            "bounds" => {
                if let Some(id) = nid {
                    for (i, k) in ["x", "y", "w", "h"].iter().enumerate() {
                        self.settings["notes"][id][*k] = d[i].clone()
                    }
                    self.save()
                }
            }
            "nonclient" if nid.is_some() => self.send(key, json!({"cmd":"drag","hit":d})),
            "focus-ritual" => self.ritual(d),
            "stage-ready" if key == "stage" => {
                self.opened.remove(key);
                self.pet(json!({"t":"hide"}));
                self.event(key, "go", json!({}))
            }
            "stage-done" if key == "stage" => {
                if yes(&d["started"]) {
                    self.place(self.corner.0, self.corner.1, false);
                    self.remember();
                    self.react("focusStart", false, 0)
                }
                self.close(key);
                if yes(&d["pick"]) {
                    self.panel("setup", json!({}))
                }
            }
            "ext" => match st(&d["k"]) {
                "onboard" if self.study.empty() => self.study_stage("intro"),
                "wheel" if self.study.pending() => self.study_stage("wheel"),
                "stage-done" if key == "study" => {
                    self.close(key);
                    if yes(&d["open"]) {
                        self.panel("studymon", json!({}))
                    }
                }
                _ => {
                    response = self.study.request(d);
                    if !response.is_null() {
                        study::images(
                            response,
                            self.profile.clone(),
                            self.tx,
                            source.to_owned(),
                            v["id"].clone(),
                        );
                        return;
                    }
                }
            },
            "image-result" => self.send(key, json!({"id":v["id"],"data":d})),
            "error" => log(&self.profile, &format!("{key}: {}", st(d))),
            "probe" if self.test => {
                self.awaiting = false;
                log(&self.profile, &format!("probe {key} {d}"));
            }
            _ => {}
        }
        if v["id"].is_number() && ch != "image-result" {
            self.send(key, json!({"id":v["id"],"data":response}))
        }
    }

    fn nudge(&mut self, t: i64, idle: i64) {
        let s = &self.view["session"];
        let free =
            !self.has("panel") && !self.has("stage") && !self.has("study") && self.drag.is_none();
        if !s.is_null() || !free {
            self.touch = t
        }
        if self.locked || idle > 90000 {
            if self.away == 0 {
                self.away = t - idle
            }
        } else if self.away != 0 {
            self.was_away |= t - self.away > 600000;
            self.away = 0
        }
        let minute = num(&self.view["day"]["nowMin"]);
        if self.view["blockRemind"] != false {
            let mut best = V::Null;
            for item in arr(&self.view["day"]["items"]) {
                let start = num(&item["s"]);
                let kind = st(&item["kind"]);
                if !matches!(kind, "task" | "busy")
                    || yes(&item["done"])
                    || !(0..3).contains(&(minute - start))
                {
                    continue;
                }
                let key = format!(
                    "block|{}|{start}|{kind}|{}",
                    st(&self.view["today"]),
                    st(&item["title"])
                );
                if self.settings["mem"]["blocks"][&key].is_number() {
                    continue;
                }
                self.settings["mem"]["blocks"][key] = json!(t);
                if best.is_null() || (kind == "task" && best["kind"] != "task") {
                    best = item.clone()
                }
            }
            if !best.is_null() {
                best["until"] = json!(t + 8 * MIN);
                best["mins"] = json!(num(&best["e"]) - num(&best["s"]));
                best["name"] = json!(if best["eid"].is_string() {
                    format!("Study for {}", st(&best["study"]))
                } else {
                    String::new()
                });
                best["focus"] = json!(best["aid"].is_string() || best["eid"].is_string());
                self.pending = best;
                self.save()
            }
        }
        if self.settings["quietDay"] == self.view["today"] {
            self.pending = V::Null;
            return;
        }
        if !s.is_null() || num(&self.pending["until"]) < t {
            self.pending = V::Null
        }
        if !self.pending.is_null() {
            if !free {
                return;
            }
            let b = self.pending.take();
            self.nudge = t;
            let visible = yes(&self.view["appVisible"]);
            self.react("remind", !visible, 0);
            if !visible {
                if self.p > 0.5 {
                    let (dx, dy) = self.offset();
                    self.home = Some((self.x + dx, self.y + dy));
                    self.place(self.x, self.y, true)
                }
                self.panel("block", json!({"reason":"block","quiet":true,"block":b}))
            }
            return;
        }
        if !free || t - self.nudge < 15 * MIN || self.locked {
            return;
        }
        let every = num(&self.settings["checkEvery"]);
        if every > 0
            && self.away == 0
            && t >= self.check
            && !(s["phase"] == "focus" && !yes(&s["paused"]))
        {
            self.nudge = t;
            self.check = t + every * MIN;
            self.panel(
                "checkup",
                json!({"reason":"checkup","quiet":true,"away":self.was_away}),
            );
            self.was_away = false;
            return;
        }
        let gap = num(&self.settings["remind"]);
        let hr = num(&self.view["hr"]);
        if !s.is_null() || gap == 0 || !(8..22).contains(&hr) || t - self.touch < gap * MIN {
            return;
        }
        self.touch = t;
        let Some(r) = reminder(&self.view, &self.settings["mem"]["reminded"], t) else {
            return;
        };
        self.settings["mem"]["reminded"][st(&r["key"])] = json!(t);
        self.save();
        self.nudge = t;
        self.react("remind", true, 0);
        self.panel("chat", json!({"quiet":true,"reason":"remind","remind":r}));
    }
    pub fn tick(&mut self) {
        let t = now();
        self.tick_count += 1;
        let path = self.dir.join("focus-data.json");
        let stamp = fs::metadata(&path).and_then(|m| m.modified()).ok();
        let mut refresh = self.tick_count % 30 == 0;
        if self.changed != stamp {
            if let Some(d) = read(&path).filter(|d| d["assignments"].is_array()) {
                self.db = d;
                self.changed = stamp;
                refresh = true
            }
        }
        if self.tick_count % 20 == 0 {
            refresh |= self.link.ping();
            if !self.test {
                shell::keys(self.tx.0 as HWND)
            }
        }
        if refresh {
            self.refresh()
        }
        if self.until > 0 && t >= self.until && !self.active {
            self.close("panel")
        }
        for k in self
            .opened
            .iter()
            .filter(|(_, when)| t - **when > 60000)
            .map(|(k, _)| k.clone())
            .collect::<Vec<_>>()
        {
            log(&self.profile, &format!("window timed out {k}"));
            if k.starts_with("note/") {
                // A temporarily unavailable window must not unpin a saved note.
                self.pipes.remove(&k);
                self.opened.remove(&k);
            } else {
                self.close(&k)
            }
        }
        if self.wheel > 0 && t >= self.wheel && !self.has("stage") {
            self.wheel = 0;
            if self.study.pending() {
                self.study_stage("wheel")
            }
        }
        let idle = if self.test { 0 } else { shell::idle() };
        if !self.has("panel") && !self.has("stage") && !self.has("study") && !self.locked {
            self.pet(json!({"t":"top"}))
        }
        let s = &self.view["session"];
        let away = self.locked || (idle >= 120000 && (s.is_null() || yes(&s["paused"])));
        if away != self.was_idle {
            self.was_idle = away;
            self.pet(json!({"t":"away","on":away}))
        }
        let s = &self.view["session"];
        if !yes(&s["paused"])
            && matches!(st(&s["phase"]), "focus" | "break")
            && pond::elapsed(s, t) >= num(&s["target"])
        {
            let focus = s["phase"] == "focus";
            let key = format!(
                "{}|{}{}",
                st(&s["id"]),
                if focus { "f" } else { "b" },
                arr(&s["cycles"]).len() + focus as usize
            );
            if self.settings["mem"]["rung"][&key].is_null() {
                self.settings["mem"]["rung"][key] = json!(t);
                self.save();
                let kind = if focus { "bell" } else { "breakOver" };
                let ringing = self.link.status().3;
                self.react(kind, !ringing, 0);
                if !ringing {
                    self.panel(
                        if focus { "rate" } else { "break-over" },
                        json!({"reason":kind,"quiet":!self.active}),
                    )
                }
            }
        }
        if self.tick_count % 15 == 0 {
            self.nudge(t, idle)
        }
        if self.tick_count % 3600 == 0 {
            for k in ["rung", "blocks", "reminded"] {
                if let Some(m) = self.settings["mem"][k].as_object_mut() {
                    m.retain(|_, v| num(v) > t - 2 * 86400000)
                }
            }
            self.save()
        }
        if self.test {
            self.test_tick()
        }
    }
    fn test_tick(&mut self) {
        if arg("--test-ui").as_deref() == Some("idle") {
            if self.tick_count == 38 {
                self.quit = true
            }
            return;
        }
        // A new process can take several seconds to initialize.
        if self.tick_count > 165 {
            self.quit = true;
            return;
        }
        if self.awaiting || !self.opened.is_empty() {
            return;
        }
        self.smoke += 1;
        match self.smoke {
            1 => self.panel("tasks", json!({"add":true})),
            4 => self.probe("panel", "task"),
            6 => self.probe("panel", "tabs"),
            8 => {
                self.close("panel");
                self.action(6)
            }
            10 => {
                if let Some(id) = self.drafts.keys().next().cloned() {
                    self.probe(&format!("note/{id}"), "note")
                }
            }
            13 => self.action(4),
            16 => self.probe("stage", "focus"),
            24 => {
                self.close("stage");
                self.action(1);
            }
            26 => self.probe("panel", "pause"),
            28 => self.probe("panel", "resume"),
            30 => self.probe("panel", "rate"),
            32 => self.probe("panel", "return"),
            34 => self.probe("panel", "finish"),
            36 => {
                self.close("panel");
                self.close("stage");
                self.action(11);
                self.action(22);
                self.action(11);
                self.action(10)
            }
            38 => self.probe("panel", "checkin"),
            41 => {
                self.close("panel");
                if self.study.enabled {
                    self.study_stage("intro")
                }
            }
            43 => self.probe("study", "study"),
            45 if self.study.enabled => self.probe("study", "adopt"),
            48 => {
                self.close("study");
                self.action(7)
            }
            51 => self.probe("panel", "notes"),
            53 => self.request_quit(),
            _ => {}
        }
    }
    fn probe(&mut self, k: &str, action: &str) {
        self.awaiting = self.has(k);
        self.send(k, json!({"cmd":"probe","action":action}))
    }
}
pub(crate) fn reminder(v: &V, recent: &V, t: i64) -> Option<V> {
    let mut out = vec![];
    let day = st(&v["today"]);
    let n = &v["day"]["next"];
    let e = &v["exams"][0];
    if (3..=20).contains(&num(&n["inMin"])) {
        out.push(json!({"kind":"next","key":format!("next|{day}|{}|{}",st(&n["at"]),st(&n["title"])),"title":n["title"],"inMin":n["inMin"]}))
    }
    if e.is_object() && num(&e["days"]) <= 2 {
        out.push(json!({"kind":"exam","key":format!("exam|{day}|{}",st(&e["title"])),"title":e["title"],"days":e["days"]}))
    }
    let tasks = &v["tasks"];
    let today: Vec<_> = arr(&tasks["today"])
        .iter()
        .filter(|x| !yes(&x["ann"]) && !yes(&x["done"]))
        .collect();
    let late = arr(&tasks["reeds"]);
    let task = |kind: &str, x: &V| json!({"kind":kind,"key":format!("task|{}",st(&x["id"])),"id":x["id"],"title":x["title"],"late":x["late"]});
    if let Some(x) = today.first() {
        out.push(task("today", x))
    }
    if let Some(x) = late.first() {
        out.push(task("late", x))
    }
    let hr = num(&v["hr"]);
    if hr >= 15 {
        for x in arr(&tasks["soon"])
            .iter()
            .filter(|x| x["due"] == pond::plus(day, 1))
            .take(2)
        {
            out.push(task("tomorrow", x))
        }
    }
    let left = num(&v["settings"]["goal"]) - num(&v["mins"]);
    if left > 0 {
        out.push(json!({"kind":"focus","key":format!("focus|{day}|{}",hr/3),"left":left}))
    }
    for x in today.iter().skip(1) {
        out.push(task("today", x))
    }
    for x in late.iter().skip(1).take(3) {
        out.push(task("late", x))
    }
    out.into_iter().min_by_key(|r| {
        let a = num(&recent[st(&r["key"])]);
        if t - a > 180 * MIN {
            0
        } else {
            a
        }
    })
}
