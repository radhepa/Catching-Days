use super::*;
use chrono::Datelike;
impl Ui {
    fn speak(&mut self, k: &str, data: V) -> String {
        let mut m = self.init["mem"].clone();
        if m.is_object() {
            m.as_object_mut().unwrap().retain(|key, _| {
                matches!(
                    key.as_str(),
                    "said" | "recent" | "ckPrev" | "ckDid" | "ckDay"
                )
            })
        }
        let v = &self.v;
        let q = json!({"view":{"session":v["session"],"today":v["today"],"settings":v["settings"],"mins":v["mins"],"hr":v["hr"],"exams":v["exams"],"counts":v["counts"],"day":{"next":v["day"]["next"],"now":v["day"]["now"]}},"toad":self.name(),"kind":k,"data":data,"mem":m,"peeking":self.s["peeking"],"away":self.s["away"]});
        if let Some(out) = voice::dialogue(self.name(), &q) {
            self.words = st(&out["text"]).into();
            self.init["mem"] = out["mem"].clone();
            if k != "answer" {
                post("mem", out["mem"].clone())
            }
            if !self.words.is_empty() {
                return st(&out["kind"]).to_owned();
            }
        }
        log(&self.profile, &format!("Dialogue fallback {k}"));
        self.words = match k {
            "ask" => "What are you doing right now?",
            "answer" => "I’m listening. Thanks for checking in.",
            "ready" => "Ready to focus?",
            "committed" => "Let’s start.",
            "notYet" => "Later, then.",
            _ => "What would you like to do?",
        }
        .into();
        "unknown".into()
    }
    fn say(&mut self, k: &str) {
        self.speak(k, V::Null);
    }
    fn go(&mut self, m: &str) {
        self.mode = m.into();
        self.scroll = 0;
        self.hover.clear();
        self.deadline = 0;
        self.focus = match m {
            "tasks" => "task",
            "notes" => "jot",
            "checkup" => "check",
            "end" => "name",
            "rate" => "cycle",
            _ => "",
        }
        .into();
        if m == "studymon" && yes(&self.init["ext"]) {
            self.ext("state")
        }
    }
    fn open(&mut self, d: &V) {
        let mode = st(&d["mode"]);
        self.go(mode);
        for k in ["block", "away", "peeking"] {
            self.s[k] = d[k].clone()
        }
        self.s["rate"] = json!(0);
        self.s["answered"] = json!(false);
        self.set_text("check", "");
        if mode == "checkup" {
            self.say("ask");
            self.deadline = now() + 240000;
            return;
        }
        match st(&d["reason"]) {
            "remind" => {
                self.speak("remind", d["remind"].clone());
            }
            "block" => {
                self.speak("block", d["block"].clone());
            }
            "bell" => self.say("bell"),
            "breakOver" => self.say("breakOver"),
            _ => self.say(if mode == "chat" { "chat" } else { "hello" }),
        }
    }
    pub(super) fn receive(&mut self, msg: &V) {
        let d = &msg["data"];
        if let Some(id) = msg["id"].as_i64() {
            if let Some((tag, o)) = self.requests.remove(&id) {
                self.reply(&tag, &o, d)
            }
            return;
        }
        match st(&msg["ch"]) {
            "open" => self.open(d),
            "view" => {
                self.v = d.clone();
                if self.v["session"].is_null()
                    && matches!(self.mode.as_str(), "rate" | "end" | "break-over")
                {
                    self.go("focus")
                }
            }
            "checkup" => self.init["checkEvery"] = d["every"].clone(),
            "remind-set" => self.init["remind"] = d.clone(),
            "toad" => {
                self.init["toad"] = d["name"].clone();
                self.say("choose")
            }
            "note" => {
                self.s["top"] = d["top"].clone();
                if !self.dirty && !self.saving {
                    let n = &d["note"];
                    self.s["color"] = n["color"].clone();
                    self.s["draft"] = json!(false);
                    if self.field("text") != st(&n["text"]) {
                        self.set_text("text", st(&n["text"]))
                    }
                }
            }
            "save-before-quit" => {
                self.read_note();
                self.closing = "quit".into();
                self.flush();
            }
            "flush" => self.act("close"),
            "go" => {
                self.go("ask");
                self.say("ready")
            }
            _ => {}
        }
    }
    fn reply(&mut self, tag: &str, o: &V, d: &V) {
        if tag == "init" {
            self.init = d.clone();
            self.v = d["view"].clone();
            self.ready = true;
            let r = &d["ritual"];
            self.s["f"] = json!(int(&r["f"], num(&self.v["settings"]["focus"])));
            self.s["b"] = json!(int(&r["b"], num(&self.v["settings"]["brk"])));
            self.s["custom"] = json!(!matches!(
                (num(&self.s["f"]), num(&self.s["b"])),
                (15, 3) | (25, 5) | (50, 10)
            ));
            match self.kind.as_str() {
                "note" => {
                    let n = &d["note"];
                    for k in ["color", "top", "draft"] {
                        self.s[k] = n[k].clone()
                    }
                    self.set_text("text", st(&n["data"]["text"]));
                    self.focus = "text".into()
                }
                "stage" => tell("stage-ready"),
                "study" => {
                    self.words = "Just a moment…".into();
                    self.ext("stage")
                }
                _ => {}
            }
            tell("loaded");
            return;
        }
        if tag == "save" {
            self.saving = false
        }
        if d["ok"] == false || d.is_null() {
            self.words = match st(&d["why"]) {
                "reload" => "Reload Catching Days once, then try again.",
                "last" => "Keep at least one companion on the team.",
                "full" => "Your team is full. Move one to the box first.",
                _ => "Couldn’t save. Please try again.",
            }
            .into();
            if self.closing == "quit" {
                tell("save-failed");
            }
            self.closing.clear();
            if tag == "start" {
                self.finish_stage(false, false)
            }
            return;
        }
        match tag {
            "add" => {
                self.set_text("task", "");
                self.focus = "task".into();
                self.s["soon"] = json!(o["due"] == "tomorrow" || st(&o["due"]).len() == 10);
                self.speak("added", o["title"].clone());
                post("react", json!({"kind":"done"}))
            }
            "task" => {
                let k = if !yes(&o["on"]) {
                    "undone"
                } else if yes(&self.s["last"]) {
                    "allDone"
                } else {
                    "done"
                };
                self.speak(k, self.s["taskTitle"].clone());
                post("react", json!({"kind":k}))
            }
            "stick" => {
                self.set_text("jot", "");
                self.say("noted")
            }
            "archive" => self.say("settled"),
            "answer" => {
                self.s["answered"] = json!(true);
                self.deadline = 0;
                post("mem", self.init["mem"].clone());
                if matches!(
                    st(&o["kind"]),
                    "switched" | "resisted" | "finished" | "turnaround"
                ) {
                    post("react", json!({"kind":"done"}))
                }
            }
            "save" => {
                self.s["draft"] = json!(false);
                self.words.clear();
                self.dirty = self.field("text").trim() != st(&o["text"]);
                if self.dirty || !self.closing.is_empty() {
                    self.flush()
                }
            }
            "start" => {
                self.go("leaving");
                self.words = "Focus time".into();
                self.start = now()
            }
            "break" => {
                self.set_text("cycle", "");
                self.go("focus");
                self.say("breakStart");
                post("react", json!({"kind":"done"}))
            }
            "return" => {
                self.go("focus");
                self.say("focusStart")
            }
            "finish" => {
                self.go("chat");
                self.say("sessionEnd");
                self.set_text("journal", "");
                self.set_text("name", "");
                self.s["picked"] = json!([]);
                post("react", json!({"kind":"sessionEnd"}))
            }
            "stage" | "state" | "starters" | "choose" | "spin" | "move" | "nick" | "release" => {
                self.study_reply(tag, d)
            }
            _ => {}
        }
    }
    pub(super) fn flush(&mut self) {
        self.due = 0;
        if self.saving {
            return;
        }
        let text = self.field("text").trim().to_owned();
        let draft = yes(&self.s["draft"]);
        let id = &self.init["note"]["id"];
        if self.dirty && (!text.is_empty() || (!draft && yes(&self.s["recolor"]))) {
            self.saving = true;
            self.s["recolor"] = json!(false);
            self.op("save",json!({"k":"note","nid":id,"act":if draft{"add"}else{"edit"},"text":text,"color":self.s["color"]}));
            return;
        }
        if self.closing == "quit" {
            tell("saved");
        } else if self.closing == "settle" && !draft {
            self.op("archive", json!({"k":"note","act":"archive","nid":id}))
        } else if !self.closing.is_empty() {
            tell("note-close")
        }
    }
    fn finish_stage(&self, started: bool, pick: bool) {
        post("stage-done", json!({"started":started,"pick":pick}))
    }
    pub(super) fn act(&mut self, id: &str) {
        let (k, val) = id.split_once(':').unwrap_or((id, ""));
        let n = val.parse::<i64>().unwrap_or_default();
        match k {
 "close"|"settle"=>match self.kind.as_str(){
 "note"=>{self.read_note();self.closing=k.into();self.flush()}
 "study"=>post("ext",json!({"k":"stage-done","open":false})),
 "stage" if self.mode=="ask"=>{self.go("bye");self.say("notYet");self.deadline=now()+1600}
 "stage" if self.mode=="leaving"=>self.finish_stage(true,false),
 "stage" if self.mode=="starting"=>{},
 "stage" if self.mode!="back"=>{self.go("back");self.start=now()},
 "stage"=>self.finish_stage(false,false),
 _=>tell("panel-close")},
 "settings"=>self.go(if self.mode=="settings"{"chat"}else{"settings"}),
 "tasks"|"day"|"notes"|"focus"=>self.go(k),
 "open-app"|"quit"=>tell(k),
 "toad"=>post("set-toad",json!(val)),
 "size"=>{self.init["size"]=json!(val);post("set-size",json!(val))}
 "remind"|"checkup"=>post(&format!("set-{k}"),json!(n)),
 "login"=>{self.init["login"]=json!(!yes(&self.init["login"]));post("set-login",self.init["login"].clone())}
 "late"|"soon"|"more"|"palette"|"sure"=>self.s[k]=json!(!yes(&self.s[k])),
 "due"=>{self.s["due"]=json!(val);self.s["month"]=V::Null}
 "class"=>self.s["cls"]=if val.is_empty(){V::Null}else{json!(val)},
 "calendar"=>{self.s["month"]=if self.s["month"].is_null(){let base=pond::date(st(&self.s["due"])).or_else(||pond::date(st(&self.v["today"])));json!(base.and_then(|d|d.with_day(1)).map(|d|d.to_string()))}else{V::Null}}
 "prev"|"nextmonth"=>if let Some(d)=pond::date(st(&self.s["month"])){let m=chrono::Months::new(1);self.s["month"]=json!(if k=="prev"{d.checked_sub_months(m)}else{d.checked_add_months(m)}.map(|d|d.to_string()))},
 "add" if !self.field("task").trim().is_empty()=>self.op("add",json!({"k":"add","title":self.field("task"),"due":self.s["due"],"cls":self.s["cls"]})),
 "task"=>if let Some(t)=self.candidates().into_iter().find(|t|t["id"]==val).cloned(){
 self.s["last"]=json!(num(&self.v["counts"]["left"])==1&&arr(&self.v["tasks"]["today"]).contains(&t));self.s["taskTitle"]=t["title"].clone();
 self.op("task",json!({"k":"task","aid":val,"on":!yes(&t["done"])}))},
 "color"=>{self.s["color"]=json!(val);self.s["palette"]=json!(false);if self.kind=="note"&&!yes(&self.s["draft"]){self.s["recolor"]=json!(true);self.dirty=true;self.flush()}}
 "stick" if !self.field("jot").trim().is_empty()=>self.op("stick",json!({"k":"note","act":"add","text":self.field("jot"),"color":self.s["color"],"desk":true})),
 "blank"=>post("note-new",self.s["color"].clone()),
 "top"=>{self.s["top"]=json!(!yes(&self.s["top"]));post("note-top",self.s["top"].clone())}
 "save"=>self.flush(),
 "show"|"hide"=>post(&format!("note-{k}"),json!(val)),
 "archive"=>self.op("archive",json!({"k":"note","act":"archive","nid":val})),
 "answer" if !self.field("check").trim().is_empty()=>{
 let text=self.field("check").trim().to_owned();let kind=self.speak("answer",json!(text));
 self.op("answer",json!({"k":"checkin","kind":kind,"text":text}))}
 "gentle"|"classic"|"deep"|"custom"=>{self.s["custom"]=json!(k=="custom");if k!="custom"{let f=match k{"gentle"=>15,"deep"=>50,_=>25};self.s["f"]=json!(f);self.s["b"]=json!(f/5)}}
 "f+"|"f-"=>self.s["f"]=json!((num(&self.s["f"])+if k=="f+"{5}else{-5}).clamp(5,180)),
 "b+"|"b-"=>self.s["b"]=json!((num(&self.s["b"])+if k=="b+"{1}else{-1}).clamp(1,90)),
 "pick"=>{let ids=self.s["picked"].as_array_mut().unwrap();if ids.contains(&json!(val)){ids.retain(|a|a!=val)}else if ids.len()<12{ids.push(json!(val))}}
 "begin"=>post("focus-ritual",json!({"ids":self.s["picked"],"f":self.s["f"],"b":self.s["b"]})),
 "block"=>{let b=&self.s["block"];post("focus-ritual",json!({"ids":b["aid"].as_str().into_iter().collect::<Vec<_>>(),"name":b["name"]}))}
 "pause"|"resume"=>self.op(k,json!({"k":"focus","act":k})),
 "rate" if !val.is_empty()=>self.s["rate"]=json!(n),
 "rate"|"end"=>{self.s["rate"]=json!(0);self.go(k)}
 "break" if num(&self.s["rate"])>0=>self.op("break",json!({"k":"focus","act":"rate","r":self.s["rate"],"j":self.field("cycle")})),
 "return"=>self.op("return",json!({"k":"focus","act":"break-end"})),
 "finish"=>self.op("finish",json!({"k":"focus","act":"finish","r":self.s["rate"],"name":self.field("name"),"j":self.field("journal")})),
 "choose"=>self.finish_stage(false,true),
 "yes" if self.mode=="ask"=>{self.go("count");self.say("committed");post("mem",json!({"rhythm":[self.s["f"],self.s["b"]]}));self.start=now()}
 "hop" if self.start==0=>self.start=now(),
 _=>self.study_act(k,val,n)
 }
    }
    pub(super) fn tick(&mut self) {
        let t = now();
        if self.due > 0 && t >= self.due {
            self.flush()
        }
        if self.deadline > 0 && t >= self.deadline {
            self.deadline = 0;
            self.act("close")
        }
        if self.start <= 0 {
            return;
        }
        let dt = t - self.start;
        match self.mode.as_str() {
            "count" if dt >= 3700 => {
                self.start = 0;
                self.go("starting");
                let r = &self.init["ritual"];
                self.op("start",json!({"k":"focus","act":"start","f":self.s["f"],"b":self.s["b"],"name":r["name"],"ids":r["ids"]}))
            }
            "count" => {
                let n = (dt - 1000) / 900;
                if dt >= 1000 && self.s["tick"] != n {
                    self.s["tick"] = json!(n);
                    if !self.test && yes(&self.init["ritual"]["sound"]) {
                        unsafe {
                            #[link(name = "user32")]
                            extern "system" {
                                fn MessageBeep(t: u32) -> i32;
                            }
                            MessageBeep(0);
                        }
                    }
                }
            }
            "back" if dt > 530 => {
                self.start = 0;
                self.finish_stage(false, false)
            }
            "leaving" if dt > 1150 => {
                self.start = 0;
                self.finish_stage(true, false)
            }
            "spinning" if dt > 1550 => {
                self.start = 0;
                self.go("waiting");
                self.ext("spin")
            }
            "leaving" | "spinning" => {}
            _ if dt > 800 => self.start = 0,
            _ => {}
        }
    }
}
impl Ui {
    fn story(&mut self, key: &str) {
        self.words = st(&self.s["lines"][key]).to_owned()
    }
    fn study_act(&mut self, k: &str, val: &str, n: i64) {
        match k {
            "mon" if self.mode == "studymon" => self.go("chat"),
            "mon" => {
                self.s["openTeam"] = json!(true);
                self.ext("state")
            }
            "wheel" => self.ext("wheel"),
            "team" => post("ext", json!({"k":"stage-done","open":true})),
            "next" => {
                let step = num(&self.s["step"]) as usize + 1;
                self.s["step"] = json!(step);
                if let Some(t) = self.s["lines"]["intro"][step].as_str() {
                    self.words = t.into()
                } else {
                    self.go("offer");
                    self.story("offer")
                }
            }
            "later" => {
                self.go("later");
                self.story("later")
            }
            "starters" => {
                self.go("waiting");
                self.words = "Fetching them…".into();
                self.ext("starters")
            }
            "older" | "newer" => {
                self.s["page"] =
                    json!((num(&self.s["page"]) + if k == "older" { -1 } else { 1 }).rem_euclid(3))
            }
            "starter" => {
                if let Some(m) = arr(&self.s["starters"])
                    .iter()
                    .find(|m| m["id"] == n)
                    .cloned()
                {
                    self.words = st(&m["name"]).into();
                    self.s["starter"] = m
                }
            }
            "adopt" if self.s["starter"]["id"].is_number() => self.ask(
                "ext",
                "choose",
                json!({"k":"choose","id":self.s["starter"]["id"]}),
            ),
            "spin" if self.mode == "wheel" => {
                self.go("spinning");
                self.start = now()
            }
            "advance" => self.advance(),
            "member" => {
                self.s["selected"] = json!(val);
                self.s["sure"] = json!(false);
                self.scroll = 0;
                let nick = ["party", "box"]
                    .into_iter()
                    .flat_map(|key| arr(&self.s["team"][key]))
                    .find(|m| m["uid"] == val)
                    .map(|m| st(&m["nick"]).to_owned())
                    .unwrap_or_default();
                self.set_text("nick", &nick)
            }
            "back" => self.s["selected"] = V::Null,
            "cancel" => self.s["sure"] = json!(false),
            "rename" | "move" | "release" => {
                let action = if k == "rename" { "nick" } else { k };
                self.ask(
                    "ext",
                    action,
                    json!({"k":action,"uid":self.s["selected"],"nick":self.field("nick")}),
                )
            }
            _ => {}
        }
    }
    fn advance(&mut self) {
        let q = self.s["moments"].as_array_mut().unwrap();
        if !q.is_empty() {
            let a = q.remove(0);
            self.go("moment");
            self.words = st(&a["text"]).into();
            self.s["caption"] = a["caption"].clone();
            self.s["mon"] = a["mon"].clone();
            return;
        }
        if yes(&self.s["told"]) {
            self.ext("told");
            self.s["told"] = json!(false)
        }
        if self.s["prize"].is_null() {
            self.go("wheel");
            self.story("spin");
            self.words
                .push_str(&format!("   +{} XP", self.s["pending"]["xp"]));
        } else {
            self.go("reward");
            self.story(st(&self.s["prize"]["k"]).to_owned().as_str())
        }
    }
    fn study_reply(&mut self, k: &str, d: &V) {
        match k {
            "state" => {
                self.s["team"] = d.clone();
                if yes(&self.s["openTeam"]) {
                    self.s["openTeam"] = json!(false);
                    if arr(&d["party"]).is_empty() {
                        self.ext("onboard")
                    } else {
                        self.mode = "studymon".into();
                        self.scroll = 0
                    }
                }
            }
            "move" | "nick" | "release" => {
                self.s["selected"] = V::Null;
                self.s["sure"] = json!(false);
                self.ext("state")
            }
            "stage" => {
                self.init["toad"] = d["toad"].clone();
                self.s["lines"] = voice::guest(self.name());
                if d["scene"] == "intro" {
                    self.go("intro");
                    self.words = st(&self.s["lines"]["intro"][0]).into()
                } else {
                    let p = &d["pending"];
                    self.s["pending"] = p.clone();
                    self.s["slices"] = p["slices"].clone();
                    self.moments(p);
                    self.s["told"] = json!(!arr(&self.s["moments"]).is_empty());
                    self.advance()
                }
            }
            "starters" => {
                self.s["starters"] = d.clone();
                self.words = "Pick a companion".into();
                self.go("starters")
            }
            "choose" => {
                self.go("chosen");
                self.story("chosen");
                self.words = self.words.replace("{name}", st(&self.s["starter"]["name"]));
                self.s["mon"] = self.s["starter"].clone()
            }
            "spin" => {
                self.s["prize"] = d.clone();
                let kind = st(&d["k"]);
                self.go("reward");
                self.story(kind);
                self.words = self.words.replace("{name}", st(&d["mon"]["name"]));
                self.s["mon"] = d["mon"].clone();
                self.s["caption"] = json!(match kind {
                    "wild" => format!(
                        "{} · Lv {} · {}",
                        st(&d["mon"]["name"]),
                        d["mon"]["lv"],
                        st(&d["where"])
                    ),
                    "egg" => format!("{} hours to hatch · {}", d["hours"], st(&d["where"])),
                    "xp" => format!("+{} XP", d["xp"]),
                    _ => String::new(),
                });
                if kind == "respin" {
                    self.s["slices"] = d["slices"].clone();
                    self.go("wheel")
                }
                if kind == "xp" {
                    self.moments(d);
                    if !arr(&self.s["moments"]).is_empty() {
                        self.advance()
                    }
                }
            }
            _ => {}
        }
    }
    fn moments(&mut self, p: &V) {
        let mut list = vec![];
        for h in arr(&p["hatched"]) {
            let text = st(&self.s["lines"]["hatch"]).replace("{name}", st(&h["name"]));
            list.push(json!({"text":text,"caption":"Hatched · Lv 1","mon":h}))
        }
        for m in arr(&p["ups"]) {
            list.push(json!({"text":format!("{} grew to Lv {}",st(&m["name"]),m["to"]),"caption":"Level up"}))
        }
        for e in arr(&p["evos"]) {
            let text = st(&self.s["lines"]["evolve"])
                .replace("{from}", st(&e["from"]))
                .replace("{to}", st(&e["to"]));
            list.push(json!({"text":text,"caption":"Evolution","mon":{"img":e["b"]}}))
        }
        self.s["moments"] = json!(list)
    }
    pub(super) fn probe(&mut self, k: &str) {
        if !self.test {
            return;
        }
        let actions = self.actions();
        let ok = match k {
            "task" => {
                let ok = actions.iter().any(|a| a == "add");
                self.set_text("task", "Test task");
                self.act("due:today");
                self.act("add");
                ok
            }
            "tabs" => {
                let ok = self.candidates().iter().any(|m| m["title"] == "Test task");
                for m in ["day", "notes", "focus", "settings"] {
                    self.act(m);
                    unsafe {
                        self.draw();
                        UpdateWindow(self.h);
                    }
                }
                ok
            }
            "note" => {
                let ok = self.edits.iter().any(|e| e.key == "text");
                if let Some(e) = self.edits.first() {
                    unsafe {
                        for c in "Rust note".encode_utf16() {
                            PostMessageW(e.h, WM_CHAR, c as usize, 1);
                        }
                    }
                }
                self.act("top");
                ok
            }
            "focus" => {
                let ok = self.mode == "ask" && actions.iter().any(|a| a == "yes");
                self.act("gentle");
                self.act("yes");
                ok
            }
            "checkin" => {
                let ok = self.mode == "checkup";
                self.set_text("check", "I finished homework and went to the gym");
                self.act("answer");
                ok
            }
            "study" => {
                let ok = self.mode == "intro" && !self.words.is_empty();
                for _ in 0..3 {
                    self.act("next");
                }
                self.act("starters");
                ok
            }
            "adopt" => {
                let ok = self.mode == "starters" && arr(&self.s["starters"]).len() == 29;
                self.act("starter:1");
                self.act("adopt");
                ok
            }
            "pause" | "resume" | "return" | "finish" | "rate" => {
                let ok = !self.v["session"].is_null();
                if k == "pause" {
                    self.act("focus");
                }
                match k {
                    "finish" => {
                        self.act("end");
                        self.act("rate:4");
                        self.act("finish")
                    }
                    "rate" => {
                        self.act("rate");
                        self.act("rate:4");
                        self.act("break")
                    }
                    _ => self.act(k),
                }
                ok
            }
            "notes" => arr(&self.v["notes"])
                .iter()
                .any(|n| n["text"] == "Rust note"),
            _ => false,
        };
        post(
            "probe",
            json!({"action":k,"ok":ok,"mode":self.mode,"words":self.words}),
        )
    }
}
