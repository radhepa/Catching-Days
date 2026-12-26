//! The pending inbox overlays the last valid save. All dates use the pond's clock.
use super::*;
use chrono::{Datelike, NaiveDate, TimeZone, Timelike};
pub const MIN: i64 = 60000;
pub fn date(s: &str) -> Option<NaiveDate> {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").ok()
}
pub fn plus(s: &str, n: i64) -> String {
    date(s)
        .and_then(|d| d.checked_add_signed(chrono::Duration::days(n)))
        .map(|d| d.to_string())
        .unwrap_or_default()
}
fn diff(a: &str, b: &str) -> Option<i64> {
    Some((date(b)? - date(a)?).num_days())
}
fn label(today: &str, s: &str) -> String {
    match diff(today, s) {
        None => String::new(),
        Some(0) => "Today".into(),
        Some(1) => "Tomorrow".into(),
        Some(-1) => "Yesterday".into(),
        Some(n) if n < 0 => format!("{} days late", -n),
        Some(n) => date(s)
            .unwrap()
            .format(if n < 7 { "%a" } else { "%b %-d" })
            .to_string(),
    }
}
fn hm(m: i64, short: bool) -> String {
    let m = m.rem_euclid(1440);
    format!(
        "{}{}{}",
        (m / 60 + 11) % 12 + 1,
        if m % 60 == 0 {
            String::new()
        } else {
            format!(":{:02}", m % 60)
        },
        if short {
            ""
        } else if m < 720 {
            " AM"
        } else {
            " PM"
        }
    )
}
fn range(s: i64, e: i64) -> String {
    format!(
        "{} – {}",
        hm(s, (s < 720) == (e < 720) && e < 1440),
        hm(e, false)
    )
}
pub fn elapsed(s: &V, t: i64) -> i64 {
    (if yes(&s["paused"]) {
        num(&s["pausedAt"])
    } else {
        t
    }) - num(&s["phaseStart"])
        - num(&s["pausedMs"])
}
pub fn step(s: &mut V, o: &V) {
    let t = num(&o["t"]);
    let a = st(&o["act"]);
    if a == "start" && s.is_null() {
        let f = int(&o["f"], 25);
        let b = int(&o["b"], 5);
        *s = json!({"id":o["sid"],"started":t,"name":st(&o["name"]),"focusMin":f,"brkMin":b,"ratio":b as f64/f as f64,"assignmentIds":arr(&o["ids"]),"cycles":[],"phase":"focus","phaseStart":t,"target":f*MIN,"paused":false,"pausedAt":null,"pausedMs":0,"earned":0,"pending":null});
        return;
    }
    if s.is_null() || s["id"] != o["sid"] {
        return;
    }
    let n = arr(&s["cycles"]).len();
    match a {
        "pause" if !yes(&s["paused"]) && s["phase"] != "rating" => {
            s["paused"] = json!(true);
            s["pausedAt"] = json!(t)
        }
        "resume" if yes(&s["paused"]) => {
            s["pausedMs"] = json!(num(&s["pausedMs"]) + t - num(&s["pausedAt"]));
            s["paused"] = json!(false);
            s["pausedAt"] = V::Null
        }
        "rate" => {
            let mut c = if s["phase"] == "focus" && int(&o["n"], 1) == n as i64 + 1 {
                let ms = elapsed(s, t).max(1000);
                json!({"n":n+1,"actual":ms,"earned":(ms as f64*s["ratio"].as_f64().unwrap_or(0.2)).round() as i64,"over":(ms-num(&s["target"])).max(0)})
            } else if s["phase"] == "rating" && s["pending"].is_object() {
                s["pending"].clone()
            } else {
                return;
            };
            c["rating"] = o["r"].clone();
            c["breakActual"] = json!(0);
            c["overBreak"] = json!(0);
            s["earned"] = c["earned"].clone();
            s["target"] = c["earned"].clone();
            s["pending"] = V::Null;
            if let Some(cs) = s["cycles"].as_array_mut() {
                cs.push(c)
            }
            s["phase"] = json!("break");
            reset(s, t)
        }
        "break-end" if s["phase"] == "break" => {
            let ms = elapsed(s, t);
            if n > 0 {
                let c = &mut s["cycles"][n - 1];
                c["breakActual"] = json!(ms);
                c["overBreak"] = json!((ms - num(&c["earned"])).max(0))
            }
            s["phase"] = json!("focus");
            s["target"] = json!(int(&s["focusMin"], 25) * MIN);
            reset(s, t)
        }
        "finish" => *s = V::Null,
        _ => {}
    }
}
fn reset(s: &mut V, t: i64) {
    s["phaseStart"] = json!(t);
    s["paused"] = json!(false);
    s["pausedAt"] = V::Null;
    s["pausedMs"] = json!(0)
}
pub fn net(s: &V) -> i64 {
    arr(&s["cycles"])
        .iter()
        .map(|c| num(&c["actual"]) - num(&c["overBreak"]))
        .sum()
}
fn score(a: &V, w: &V, today: &str) -> V {
    let due = st(&a["due"]);
    let d = diff(today, due);
    if d.is_some_and(|n| n < 0) {
        return json!(100);
    }
    let mut total = 0.;
    let mut weights = 0.;
    let mut add = |key: &str, default: f64, val: f64| {
        let x = w[key].as_f64().unwrap_or(default);
        if x > 0. {
            total += x * val.round();
            weights += x;
        }
    };
    let subs = arr(&a["subs"]);
    let done = subs.iter().filter(|s| yes(&s["done"])).count();
    if let Some(d) = d {
        add("wDue", 40., 100. / (1. + d as f64 / 3.));
        if let Some(est) = a["est"].as_f64().filter(|x| *x > 0.) {
            let frac = done as f64 / subs.len().max(1) as f64;
            let cap = w["capHrsPerDay"].as_f64().filter(|x| *x > 0.).unwrap_or(3.);
            add(
                "wWork",
                25.,
                (100. * est * (1. - frac) / 60. / (d as f64).max(1. / 24.) / cap).min(100.),
            )
        }
        if let Some(el) = diff(st(&a["assignedDate"]), today) {
            let started = num(&a["logged"]) > 0 || done > 0 || !arr(&a["log"]).is_empty();
            add(
                "wProc",
                15.,
                100. * (el.max(0) as f64 / (el + d).max(1) as f64).min(1.)
                    * if started { 0.35 } else { 1. },
            );
        }
    }
    if let Some(x) = [50., 10., 30., 50., 75., 100.].get(num(&a["imp"]) as usize) {
        add("wImp", 20., *x)
    }
    if weights == 0. {
        V::Null
    } else {
        json!((total / weights).round() as i64)
    }
}
fn short(c: &V) -> &str {
    let name = st(&c["name"]);
    let mut parts = name.splitn(3, ' ');
    if matches!(
        parts.next().unwrap_or("").to_ascii_lowercase().as_str(),
        "fall" | "spring" | "summer" | "winter"
    ) && parts
        .next()
        .is_some_and(|y| y.len() == 4 && y.parse::<u16>().is_ok())
    {
        parts.next().unwrap_or(name)
    } else {
        name
    }
}
fn color<'a>(c: &'a V, fallback: &'a str) -> &'a str {
    c["color"].as_str().unwrap_or(fallback)
}
pub fn build(db: &V, ops: &[V], now: i64) -> V {
    let cfg = &db["settings"];
    let tz = cfg["tz"]
        .as_str()
        .unwrap_or("America/New_York")
        .parse::<chrono_tz::Tz>()
        .unwrap_or(chrono_tz::America::New_York);
    let local = |ms| {
        tz.timestamp_millis_opt(ms)
            .single()
            .unwrap_or_else(|| tz.timestamp_millis_opt(0).unwrap())
    };
    let clock = local(now);
    let day = clock.date_naive();
    let today = day.to_string();
    let tomorrow = plus(&today, 1);
    let wd = day.weekday().num_days_from_sunday();
    let wm = |ms| local(ms).num_seconds_from_midnight() as i64 / 60;
    let nm = wm(now);
    let mut tasks = arr(&db["assignments"]).to_vec();
    let mut notes = arr(&db["stickies"]).to_vec();
    let mut picks = arr(&db["dailyPicks"][&today]).to_vec();
    let mut sess = db["active"].clone();
    if sess.is_object() {
        for k in ["cycles", "assignmentIds"] {
            if !sess[k].is_array() {
                sess[k] = json!([])
            }
        }
    }
    for o in ops {
        match st(&o["k"]) {
            "add" => {
                if !tasks.iter().any(|x| x["id"] == o["aid"]) {
                    tasks.push(
                        json!({"id":o["aid"],"title":o["title"],"due":o["due"],"classId":o["cls"]}),
                    )
                }
                if o["plan"] == today {
                    picks.push(o["aid"].clone())
                }
            }
            "task" => {
                if let Some(a) = tasks.iter_mut().find(|a| a["id"] == o["aid"]) {
                    a["done"] = o["on"].clone();
                    a["_tick"] = o["on"].clone()
                }
            }
            "note" => {
                if let Some(s) = notes.iter_mut().find(|s| s["id"] == o["nid"]) {
                    match st(&o["act"]) {
                        "archive" => s["archived"] = json!(true),
                        "edit" => {
                            for k in ["text", "color"] {
                                if !st(&o[k]).is_empty() {
                                    s[k] = o[k].clone()
                                }
                            }
                        }
                        _ => {}
                    }
                } else if o["act"] == "add" {
                    notes.push(json!({"id":o["nid"],"text":o["text"],"color":o["color"],"created":o["t"],"archived":false}))
                }
            }
            "focus" => step(&mut sess, o),
            _ => {}
        }
    }
    notes.retain(|n| !yes(&n["archived"]) && !n["id"].is_null());
    notes.sort_by_key(|n| std::cmp::Reverse(num(&n["created"])));
    let classes = arr(&db["classes"]);
    let cls = |a: &V| {
        classes
            .iter()
            .find(|c| c["id"] == a["classId"])
            .unwrap_or(&V::Null)
    };
    let journey = arr(&db["journeys"]);
    let habit = |id: &V| {
        journey.iter().find_map(|j| {
            arr(&j["habits"])
                .iter()
                .find(|h| h["id"] == *id)
                .map(|h| (h, j))
        })
    };
    let mut rows = vec![];
    let mut reeds = vec![];
    let mut soon = vec![];
    let mut open = vec![];
    let mut ticked = vec![];
    let mut items = vec![];
    let mut all = vec![];
    let mut exams = vec![];
    let task_color = |a: &V| {
        if !cls(a).is_null() {
            color(cls(a), "#9399a0")
        } else if a["habitId"].is_string() {
            "#715c95"
        } else {
            "#2f7a74"
        }
    };
    for a in &tasks {
        let c = cls(a);
        let hid = &a["habitId"];
        let h = habit(hid);
        if yes(&c["archived"]) || h.is_some_and(|(h, _)| h["active"] == false) {
            continue;
        }
        if hid.is_string() || a["journeyId"].is_string() {
            let j = journey
                .iter()
                .find(|j| j["id"] == a["journeyId"])
                .or_else(|| h.map(|(_, j)| j));
            if j.is_none_or(|j| j["status"] != "active") {
                continue;
            }
        }
        let due = st(&a["due"]);
        let days = diff(&today, due).unwrap_or(0);
        let done = yes(&a["done"]);
        let ann = yes(&a["ann"]);
        let r = json!({"id":a["id"],"title":a["title"].as_str().unwrap_or("(untitled)"),"cls":if hid.is_string()&&c.is_null(){"Habit"}else{short(c)},"color":task_color(a),"due":due,"dueLabel":label(&today,due),"done":done,"ann":ann,"est":num(&a["est"]),"imp":num(&a["imp"]),"habit":hid.is_string(),"score":if done{V::Null}else{score(a,&cfg["urgency"],&today)},"late":(-days).max(0)});
        if !done && !ann {
            open.push(r.clone());
            if due == today && !hid.is_string() {
                all.push(
                    json!({"kind":"due","title":a["title"],"color":task_color(a),"aid":a["id"]}),
                )
            }
        }
        if a["habitOutcome"] != "skipped" && (due == today || picks.contains(&a["id"])) {
            rows.push(r)
        } else if days < 0 && yes(&a["_tick"]) {
            ticked.push(r)
        } else if !done && !ann {
            if days < 0 {
                reeds.push(r)
            } else if (1..=3).contains(&days) && (!hid.is_string() || due == tomorrow) {
                soon.push(r)
            }
        }
    }
    let rank = |a: &V| -num(&a["score"]);
    rows.sort_by_key(|a| (yes(&a["done"]), rank(a)));
    open.sort_by_key(rank);
    open.truncate(40);
    reeds.sort_by_key(|a| st(&a["due"]).to_string());
    soon.sort_by_key(|a| (st(&a["due"]).to_string(), rank(a)));
    soon.truncate(8);
    let total = rows.iter().filter(|a| !yes(&a["ann"])).count();
    let done = rows
        .iter()
        .filter(|a| !yes(&a["ann"]) && yes(&a["done"]))
        .count();
    rows.extend(ticked);
    for x in arr(&db["exams"]) {
        if yes(&x["done"]) {
            continue;
        }
        if let Some(d) = diff(&today, st(&x["examDate"])).filter(|d| (0..=7).contains(d)) {
            let kind = x["kind"].as_str().unwrap_or("exam");
            let col = color(cls(x), "#715c95");
            exams.push(
                json!({"title":x["title"],"kind":kind,"days":d,"date":x["examDate"],"color":col}),
            );
            if d == 0 && !yes(&cls(x)["archived"]) {
                all.push(json!({"kind":"exam","title":format!("{}: {}",if kind=="quiz"{"Quiz"}else{"Exam"},st(&x["title"])),"color":col}))
            }
        }
    }
    exams.sort_by_key(|x| num(&x["days"]));
    let p = &db["planner"];
    for e in arr(&p["cal"]["ev"]) {
        let Some(f) = arr(&p["feeds"])
            .iter()
            .find(|f| f["id"] == e["f"] && f["on"] != false)
        else {
            continue;
        };
        let col = color(f, "#4f86b3");
        let title = e["t"].as_str().unwrap_or("(busy)");
        if yes(&e["ad"]) {
            if st(&e["d0"]) <= today.as_str() && st(&e["d1"]) > today.as_str() {
                all.push(json!({"kind":"event","title":title,"color":col}))
            }
            continue;
        }
        let (s, e2) = (num(&e["s"]), num(&e["e"]));
        if local(s).date_naive() > day || local(e2 - 1).date_naive() < day {
            continue;
        }
        let a = if local(s).date_naive() < day {
            0
        } else {
            wm(s)
        };
        let mut b = if local(e2).date_naive() > day {
            1440
        } else {
            wm(e2)
        };
        if b <= a {
            b = 1440.min(a + 15.max((e2 - s) / MIN))
        }
        items.push(json!({"kind":"event","s":a,"e":b,"title":title,"sub":st(&e["l"]),"color":col,"free":yes(&e["fr"])}))
    }
    let mut placed = vec![];
    for key in ["blocks", "routines"] {
        for b in arr(&p[key]) {
            let repeat = key == "routines";
            let hid = &b["hid"];
            let habit_row = b["kind"] == "habit";
            if repeat {
                if arr(&b["skip"]).contains(&json!(today))
                    || st(&b["from"]) > today.as_str()
                    || (!habit_row && !arr(&b["days"]).contains(&json!(wd)))
                {
                    continue;
                }
            } else if b["day"] != today {
                continue;
            }
            let s = num(&b["start"]);
            let mut item = json!({"s":s,"e":s+num(&b["dur"]),"kind":"task"});
            if b["kind"] == "busy" || (repeat && !habit_row) {
                item["kind"] = json!("busy");
                item["color"] = json!("#8f978f");
                item["title"] = json!(b["title"].as_str().unwrap_or("Busy"));
                if repeat {
                    item["sub"] = json!("Repeats")
                }
            } else if b["eid"].is_string() {
                let Some(x) = arr(&db["exams"]).iter().find(|x| x["id"] == b["eid"]) else {
                    continue;
                };
                item["title"] = json!(format!("Study: {}", st(&x["title"])));
                item["color"] = json!(color(cls(x), "#715c95"));
                item["sub"] = json!(short(cls(x)));
                item["done"] = json!(yes(&x["done"]));
                item["eid"] = b["eid"].clone();
                item["study"] = x["title"].clone()
            } else {
                let a = tasks
                    .iter()
                    .find(|x| {
                        x["id"] == b["aid"] && (!x["habitId"].is_string() || x["due"] == today)
                    })
                    .or_else(|| {
                        tasks
                            .iter()
                            .find(|x| hid.is_string() && x["habitId"] == *hid && x["due"] == today)
                    });
                if repeat && (placed.contains(hid) || a.is_none() || habit(hid).is_none()) {
                    continue;
                }
                if hid.is_string() {
                    placed.push(hid.clone())
                }
                if let Some(a) = a {
                    item["title"] = a["title"].clone();
                    item["color"] = json!(if repeat { "#715c95" } else { task_color(a) });
                    item["sub"] = json!(if hid.is_string() || a["habitId"].is_string() {
                        "Habit"
                    } else {
                        short(cls(a))
                    });
                    item["aid"] = a["id"].clone();
                    item["done"] = json!(yes(&a["done"]))
                } else if let Some((h, _)) = habit(hid) {
                    item["title"] = h["name"].clone();
                    item["color"] = json!("#715c95");
                    item["sub"] = json!("Habit");
                    item["done"] = json!(false)
                } else {
                    continue;
                }
            }
            items.push(item);
        }
    }
    items.sort_by_key(|i| (num(&i["s"]), num(&i["e"])));
    for i in &mut items {
        let (s, e) = (num(&i["s"]), num(&i["e"]));
        i["range"] = json!(range(s, e));
        i["past"] = json!(e <= nm);
        i["now"] = json!(s <= nm && nm < e)
    }
    let cur=items.iter().filter(|i|yes(&i["now"])&&!yes(&i["free"])).min_by_key(|i|i["kind"]!="task").map(|i|json!({"title":i["title"],"untilMin":num(&i["e"])-nm,"until":hm(num(&i["e"]),false),"color":i["color"]}));
    let next=items.iter().find(|i|num(&i["s"])>nm&&!yes(&i["free"])).map(|i|json!({"title":i["title"],"inMin":num(&i["s"])-nm,"at":hm(num(&i["s"]),false),"color":i["color"]}));
    let mins = arr(&db["sessions"])
        .iter()
        .filter(|s| local(num(&s["started"])).date_naive() == day)
        .map(net)
        .sum::<i64>()
        .max(0);
    let cs = classes
        .iter()
        .filter(|c| !yes(&c["archived"]))
        .map(|c| json!({"id":c["id"],"name":short(c),"color":color(c,"#9399a0")}))
        .collect::<Vec<_>>();
    json!({"now":now,"tz":tz.name(),"today":today,"todayLabel":day.format("%A, %B %-d").to_string(),"hr":clock.hour(),"tasks":{"today":rows,"open":open,"reeds":reeds,"soon":soon},"counts":{"total":total,"done":done,"left":total-done,"overdue":reeds.len()},"session":sess,"day":{"day":today,"items":items,"all":all,"nowMin":nm,"now":cur,"next":next},"exams":exams,"notes":notes,"classes":cs,"mins":(mins+30000)/MIN,"settings":{"pondMotion":cfg["pondMotion"]!=false,"focus":int(&cfg["focus"],25),"brk":int(&cfg["brk"],5),"goal":num(&cfg["goal"]),"sound":cfg["sound"]!=false},"pending":ops.len(),"upto":num(&db["desktopPet"]["upto"]),"blockRemind":p["prefs"]["remind"]!=false,"hasData":db["assignments"].is_array()})
}
