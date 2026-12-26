//! Optional StudyMon state and focus-block rewards.
use super::*;
const START: [i64; 29] = [
    1, 4, 7, 152, 155, 158, 252, 255, 258, 387, 390, 393, 495, 498, 501, 650, 653, 656, 722, 725,
    728, 810, 813, 816, 906, 909, 912, 25, 133,
];
pub struct Study {
    pub enabled: bool,
    file: PathBuf,
    g: V,
    dex: V,
    pub scene: String,
    pub guest: String,
}
fn roll() -> f64 {
    use std::hash::{BuildHasher, RandomState};
    (RandomState::new().hash_one(uid()) >> 11) as f64 / (1u64 << 53) as f64
}
fn flag(v: &V) -> bool {
    yes(v) || num(v) > 0
}
fn need(l: i64) -> i64 {
    60 + 3 * (l - 1)
}
fn hatch(d: &V) -> i64 {
    60 * if flag(&d["legend"]) {
        12
    } else {
        match num(&d["rate"]) {
            190.. => 1,
            120.. => 2,
            75.. => 3,
            45.. => 5,
            _ => 8,
        }
    }
}
fn img(id: &V, shiny: &V) -> V {
    json!({"_sprite":num(id),"shiny":yes(shiny)})
}
fn xp(dex: &V, party: &mut V, amount: i64) -> (Vec<V>, Vec<V>) {
    let (mut ups, mut evos) = (vec![], vec![]);
    for m in party.as_array_mut().unwrap() {
        if yes(&m["egg"]) {
            continue;
        }
        let start = num(&m["lv"]);
        let mut l = start;
        let mut pts = num(&m["xp"]) + amount;
        while l < 100 && pts >= need(l) {
            pts -= need(l);
            l += 1
        }
        m["xp"] = json!(if l == 100 { 0 } else { pts });
        m["lv"] = json!(l);
        if l <= start {
            continue;
        }
        let name = |m: &V| {
            m["nick"]
                .as_str()
                .unwrap_or(st(&dex[m["id"].to_string()]["name"]))
                .to_string()
        };
        ups.push(json!({"name":name(m),"from":start,"to":l}));
        for _ in 0..10 {
            let choices = arr(&dex[m["id"].to_string()]["evo"])
                .iter()
                .filter(|e| num(&e[1]) <= l)
                .collect::<Vec<_>>();
            if choices.is_empty() {
                break;
            }
            let to = &choices[(roll() * choices.len() as f64) as usize][0];
            evos.push(json!({"name":name(m),"from":m["id"],"to":to,"shiny":yes(&m["shiny"])}));
            m["id"] = to.clone()
        }
    }
    (ups, evos)
}
fn slices(mins: f64, respun: bool) -> Vec<V> {
    let q = (mins / 50.).clamp(0., 1.);
    [
        ("nothing", 6. + 60. * (1. - q)),
        ("xp", 10. + 30. * q),
        ("respin", 12.),
        ("egg", 2. + 22. * q),
        ("wild", 1. + 14. * q),
    ]
    .iter()
    .filter(|(k, _)| !respun || *k != "respin")
    .map(|(k, w)| json!({"k":k,"w":w}))
    .collect()
}
impl Study {
    pub fn new(profile: &Path) -> Result<Self, String> {
        let file = profile.join("studymon.json");
        let dex = read(&root().join("studymon/dex.json")).unwrap_or_default();
        let mut g = if file.exists() {
            read(&file)
                .filter(|g| g["party"].is_array() && g["box"].is_array())
                .ok_or("StudyMon save is unreadable. It has not been overwritten.")?
        } else {
            json!({"v":2,"party":[],"box":[],"pending":null,"lastSid":""})
        };
        for k in ["party", "box"] {
            for m in g[k].as_array_mut().unwrap() {
                if yes(&m["egg"]) && num(&m["left"]) <= 0 {
                    m["left"] = json!(hatch(&dex[m["id"].to_string()]))
                }
            }
        }
        Ok(Self {
            enabled: dex.is_object(),
            file,
            g,
            dex,
            scene: String::new(),
            guest: String::new(),
        })
    }
    fn save(&self) {
        if let Err(e) = write(&self.file, &self.g) {
            log(self.file.parent().unwrap(), &format!("StudyMon: {e}"))
        }
    }
    pub fn pending(&self) -> bool {
        self.g["pending"].is_object()
    }
    pub fn empty(&self) -> bool {
        arr(&self.g["party"]).is_empty()
    }
    pub fn award(&mut self, was: &V, s: &V, db: &V) -> bool {
        if !self.enabled || self.empty() || was.is_null() {
            return false;
        }
        let end = s.is_null();
        let id = &was["id"];
        if end && self.g["lastSid"] == *id
            || !end && (s["id"] != *id || arr(&s["cycles"]).len() <= arr(&was["cycles"]).len())
        {
            return false;
        }
        let paid = if self.g["paid"]["sid"] == *id {
            num(&self.g["paid"]["ms"])
        } else {
            0
        };
        let total = if !end {
            pond::net(s)
        } else if let Some(saved) = arr(&db["sessions"]).iter().find(|x| x["id"] == *id) {
            pond::net(saved)
        } else {
            pond::net(was)
                + match st(&was["phase"]) {
                    "focus" => pond::elapsed(was, now()).max(0),
                    "rating" => num(&was["pending"]["actual"]),
                    _ => 0,
                }
        }
        .max(0);
        let ms = (total - paid).max(0);
        if end {
            self.g["lastSid"] = id.clone();
            if paid > 0 && ms < 30000 {
                self.save();
                return false;
            }
        }
        let minutes = ms as f64 / 60000.;
        let amount = (total.max(paid) + 30000) / 60000 - (paid + 30000) / 60000;
        let (mut ups, mut evos) = xp(&self.dex, &mut self.g["party"], amount);
        let mut hatched = vec![];
        for m in self.g["party"].as_array_mut().unwrap() {
            if yes(&m["egg"]) {
                let left = m["left"].as_f64().unwrap_or(0.) - minutes;
                if left > 0. {
                    m["left"] = json!(left)
                } else {
                    m.as_object_mut().unwrap().remove("left");
                    m.as_object_mut().unwrap().remove("egg");
                    hatched.push(json!({"id":m["id"],"shiny":m["shiny"]}))
                }
            }
        }
        let p = self.g["pending"].take();
        ups.splice(0..0, arr(&p["ups"]).iter().cloned());
        if !yes(&p["told"]) {
            evos.splice(0..0, arr(&p["evos"]).iter().cloned());
            hatched.splice(0..0, arr(&p["hatched"]).iter().cloned());
        }
        self.g["pending"] = json!({"mins":num(&p["mins"])+minutes.round()as i64,"xp":num(&p["xp"])+amount,"ups":ups,"evos":evos,"hatched":hatched,"respun":false,"told":false});
        self.g["paid"] = json!({"sid":id,"ms":total.max(paid)});
        self.save();
        true
    }
    fn evo(&self, e: &V) -> V {
        json!({"name":e["name"],"from":self.dex[e["from"].to_string()]["name"],"to":self.dex[e["to"].to_string()]["name"],"a":img(&e["from"],&e["shiny"]),"b":img(&e["to"],&e["shiny"])})
    }
    fn spin(&mut self) -> V {
        if !self.pending() {
            return V::Null;
        }
        let p = self.g["pending"].clone();
        let mins = num(&p["mins"]) as f64;
        let sl = slices(mins, yes(&p["respun"]));
        let weight = |x: &V| x["w"].as_f64().unwrap();
        let mut r = roll() * sl.iter().map(weight).sum::<f64>();
        let i = sl
            .iter()
            .position(|x| {
                r -= weight(x);
                r < 0.
            })
            .unwrap_or(0);
        let k = st(&sl[i]["k"]);
        let mut out = json!({"i":i,"k":k});
        self.g["pending"] = V::Null;
        match k {
            "respin" => {
                self.g["pending"] = p;
                self.g["pending"]["respun"] = json!(true);
                out["slices"] = json!(slices(mins, true))
            }
            "xp" => {
                let n = (mins / 2.).round().max(15.) as i64;
                let (ups, evos) = xp(&self.dex, &mut self.g["party"], n);
                out["xp"] = json!(n);
                out["ups"] = json!(ups);
                out["evos"] = json!(evos.iter().map(|e| self.evo(e)).collect::<Vec<_>>())
            }
            "egg" | "wild" => {
                let legend = roll() < 0.01;
                let pool = self
                    .dex
                    .as_object()
                    .unwrap()
                    .iter()
                    .filter(|(_, d)| {
                        flag(&d["legend"]) == legend && (k != "egg" || flag(&d["base"]))
                    })
                    .collect::<Vec<_>>();
                let rate = |d: &V| if legend { 1. } else { num(&d["rate"]) as f64 };
                let mut pick = roll() * pool.iter().map(|(_, d)| rate(d)).sum::<f64>();
                let Some((key, d)) = pool.into_iter().find(|(_, d)| {
                    pick -= rate(d);
                    pick < 0.
                }) else {
                    self.g["pending"] = p;
                    return V::Null;
                };
                let shiny = roll() < 0.03 + 0.02 * (mins / 50.).min(1.);
                let mut m = json!({"uid":uid(),"id":key.parse::<i64>().unwrap_or(1),"lv":1,"xp":0,"shiny":shiny});
                if k == "egg" {
                    m["egg"] = json!(true);
                    m["left"] = json!(hatch(d));
                    out["hours"] = json!(hatch(d) / 60)
                } else {
                    let lead = arr(&self.g["party"])
                        .iter()
                        .filter(|m| !yes(&m["egg"]))
                        .map(|m| num(&m["lv"]))
                        .max()
                        .unwrap_or(1);
                    m["lv"] = json!(2
                        .max(num(&d["min"]))
                        .max((lead as f64 * (0.5 + 0.5 * roll())).round() as i64));
                    out["mon"] = json!({"name":d["name"],"lv":m["lv"],"shiny":shiny,"legend":legend,"img":img(&m["id"],&m["shiny"])})
                }
                let team = arr(&self.g["party"]).len() < 6;
                out["where"] = json!(if team { "team" } else { "box" });
                self.g[if team { "party" } else { "box" }]
                    .as_array_mut()
                    .unwrap()
                    .push(m)
            }
            _ => {}
        }
        self.save();
        out
    }
    pub fn request(&mut self, o: &V) -> V {
        if !self.enabled {
            return V::Null;
        }
        let fail = json!({"ok":false});
        let k = st(&o["k"]);
        let p = &self.g["pending"];
        match k{
 "state"=>{let list=|key:&str|arr(&self.g[key]).iter().map(|m|{
 if yes(&m["egg"]){return json!({"uid":m["uid"],"egg":true,"left":m["left"]})}
 let name=&self.dex[m["id"].to_string()]["name"];json!({"uid":m["uid"],"name":m["nick"].as_str().unwrap_or(st(name)),"species":name,"nick":st(&m["nick"]),"shiny":yes(&m["shiny"]),"lv":m["lv"],"xp":m["xp"],"need":need(num(&m["lv"])),"img":img(&m["id"],&m["shiny"])})
 }).collect::<Vec<_>>();return json!({"party":list("party"),"box":list("box"),"team":6,"nick":12,"spin":self.pending()})},
 "stage"=>{let mut data=V::Null;if self.scene=="wheel"&&self.pending(){let show=!yes(&p["told"]);
 data=json!({"mins":p["mins"],"xp":p["xp"],"ups":p["ups"],"slices":slices(num(&p["mins"])as f64,yes(&p["respun"])),"evos":arr(&p["evos"]).iter().filter(|_|show).map(|e|self.evo(e)).collect::<Vec<_>>(),"hatched":arr(&p["hatched"]).iter().filter(|_|show).map(|h|json!({"name":self.dex[h["id"].to_string()]["name"],"shiny":yes(&h["shiny"]),"img":img(&h["id"],&h["shiny"])})).collect::<Vec<_>>()})}
 return json!({"scene":self.scene,"toad":self.guest,"pending":data})},
 "starters"=>return json!(START.iter().map(|id|json!({"id":id,"name":self.dex[id.to_string()]["name"],"img":img(&json!(id),&V::Null)})).collect::<Vec<_>>()),
 "choose" if self.empty()&&START.contains(&num(&o["id"]))=>self.g["party"]=json!([{"uid":uid(),"id":o["id"],"lv":5,"xp":0}]),
 "told" if self.pending()=>self.g["pending"]["told"]=json!(true),
 "spin"=>return self.spin(),
 "move"|"nick"|"release"=>{
 let Some((from,i))=["party","box"].into_iter().find_map(|key|arr(&self.g[key]).iter().position(|x|x["uid"]==o["uid"]).map(|i|(key,i)))else{return fail};
 if k=="nick"{let name:String=st(&o["nick"]).split_whitespace().collect::<Vec<_>>().join(" ").chars().take(12).collect();
 if name.is_empty(){self.g[from][i].as_object_mut().unwrap().remove("nick");}else{self.g[from][i]["nick"]=json!(name)}}
 else{let count=arr(&self.g["party"]).len();
 if from=="party"&&count<=1{return json!({"ok":false,"why":"last"})}
 if from=="box"&&k=="move"&&count>=6{return json!({"ok":false,"why":"full"})}
 let m=self.g[from].as_array_mut().unwrap().remove(i);if k=="move"{self.g[if from=="party"{"box"}else{"party"}].as_array_mut().unwrap().push(m)}}
 },_=>return fail
 }
        self.save();
        json!({"ok":true})
    }
}
pub fn images(mut v: V, profile: PathBuf, tx: Tx, src: String, id: V) {
    std::thread::spawn(move || {
        let dir = profile.join("studymon-sprites");
        let _ = fs::create_dir_all(&dir);
        let mut todo = vec![];
        fn collect(v: &mut V, dir: &Path, todo: &mut Vec<(PathBuf, i64, bool)>) {
            if v["_sprite"].is_number() {
                let n = num(&v["_sprite"]);
                let shiny = yes(&v["shiny"]);
                let path = dir.join(format!("{n}{}.png", if shiny { "s" } else { "" }));
                if !path.exists() {
                    todo.push((path.clone(), n, shiny))
                }
                *v = json!(format!(
                    "/sprites/{}",
                    path.file_name().unwrap().to_string_lossy()
                ));
                return;
            }
            match v {
                V::Array(a) => {
                    for x in a {
                        collect(x, dir, todo)
                    }
                }
                V::Object(a) => {
                    for x in a.values_mut() {
                        collect(x, dir, todo)
                    }
                }
                _ => {}
            }
        }
        collect(&mut v, &dir, &mut todo);
        if arg("--test-ui").is_none() && !todo.is_empty() {
            std::thread::scope(|scope| {
                for chunk in todo.chunks(todo.len().div_ceil(6)) {
                    scope.spawn(move || {
                        for (p, n, s) in chunk {
                            if let Some(bytes) = download(*n, *s) {
                                let _ = fs::write(p, bytes);
                            }
                        }
                    });
                }
            });
        }
        tx.post(&src, json!({"ch":"image-result","id":id,"data":v}));
    });
}
fn download(id: i64, shiny: bool) -> Option<Vec<u8>> {
    use windows_sys::Win32::Networking::WinHttp::*;
    struct H(*mut std::ffi::c_void);
    impl Drop for H {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WinHttpCloseHandle(self.0);
                }
            }
        }
    }
    let path = format!(
        "/PokeAPI/sprites/master/sprites/pokemon/{}{id}.png",
        if shiny { "shiny/" } else { "" }
    );
    unsafe {
        let a = H(WinHttpOpen(
            wide("Catching Days Toad").as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            null_mut(),
            null_mut(),
            0,
        ));
        if a.0.is_null() {
            return None;
        }
        WinHttpSetTimeouts(a.0, 2500, 3000, 3000, 5000);
        let b = H(WinHttpConnect(
            a.0,
            wide("raw.githubusercontent.com").as_ptr(),
            443,
            0,
        ));
        if b.0.is_null() {
            return None;
        }
        let r = H(WinHttpOpenRequest(
            b.0,
            wide("GET").as_ptr(),
            wide(&path).as_ptr(),
            null_mut(),
            null_mut(),
            null_mut(),
            WINHTTP_FLAG_SECURE,
        ));
        if r.0.is_null()
            || WinHttpSendRequest(r.0, null_mut(), 0, null_mut(), 0, 0, 0) == 0
            || WinHttpReceiveResponse(r.0, null_mut()) == 0
        {
            return None;
        }
        let mut data = vec![];
        let mut bytes = [0u8; 4096];
        let mut n = 0;
        while data.len() < 512000 {
            if WinHttpReadData(r.0, bytes.as_mut_ptr().cast(), 4096, &mut n) == 0 {
                return None;
            }
            if n == 0 {
                return data.starts_with(b"\x89PNG\r\n\x1a\n").then_some(data);
            }
            data.extend_from_slice(&bytes[..n as usize]);
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn earned_points_evolve_once_and_skip_eggs() {
        let dex = json!({"1":{"name":"Seed","evo":[[2,2]]},"2":{"name":"Bloom"}});
        let mut party =
            json!([{"id":1,"lv":1,"xp":59},{"id":1,"egg":true,"left":10},{"id":2,"lv":100,"xp":0}]);
        let (levels, changes) = xp(&dex, &mut party, 3);
        assert_eq!(levels.len(), 1);
        assert_eq!(changes.len(), 1);
        assert_eq!(party[0], json!({"id":2,"lv":2,"xp":2}));
        assert_eq!(party[1], json!({"id":1,"egg":true,"left":10}));
        assert_eq!(party[2]["xp"], 0);
        assert!(slices(50., true).iter().all(|s| s["k"] != "respin"));
    }
}
