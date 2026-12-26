use super::*;
use chrono::Datelike;
const TITLES: [&str; 9] = [
    "Keeper of the Lotus",
    "Keeper of the Rain",
    "Keeper of the Ink",
    "Keeper of the Road",
    "Keeper of the Lanterns",
    "Keeper of the Kiln",
    "Keeper of the Reeds",
    "Keeper of the Roots",
    "A Small Child of the Pond",
];
fn color(v: &V) -> u32 {
    u32::from_str_radix(st(v).trim_start_matches('#'), 16).unwrap_or(GREEN)
}
fn clock(ms: i64) -> String {
    let n = ms.abs() / 1000;
    format!(
        "{}{:02}:{:02}",
        if ms < 0 { "+" } else { "" },
        n / 60,
        n % 60
    )
}
fn label(m: &V) -> String {
    if yes(&m["egg"]) {
        "Egg".into()
    } else {
        format!(
            "{}{}",
            if yes(&m["shiny"]) { "✦ " } else { "" },
            st(&m["name"])
        )
    }
}
fn progress(m: &V) -> String {
    if yes(&m["egg"]) {
        format!("{} min left", num(&m["left"]))
    } else {
        format!(
            "Lv {} · {}/{} XP",
            num(&m["lv"]),
            num(&m["xp"]),
            num(&m["need"])
        )
    }
}
impl Ui {
    pub(super) fn candidates(&self) -> Vec<&V> {
        let mut ids = std::collections::HashSet::new();
        ["today", "reeds", "soon", "open"]
            .iter()
            .flat_map(|k| arr(&self.v["tasks"][*k]))
            .filter(|t| ids.insert(st(&t["id"])))
            .collect()
    }
    pub(super) fn page(&self, w: i32, h: i32) -> Page {
        if self.kind == "note" {
            return self.note_page(w, h);
        }
        let v = &self.v;
        let s = &self.s;
        let mut p = Page::new(if self.stage() { 400 } else { 340 }, &self.hover, PAPER);
        let index = NAMES.iter().position(|n| *n == self.name()).unwrap_or(0);
        if self.stage() {
            p.y = 14;
            p.mid(
                Box2(10, 12, 380, 19),
                &LABELS[index].to_uppercase(),
                -12,
                GREEN,
            );
            p.y = 38;
            p.wrap(&self.words, 16, INK, 38);
            if self.kind == "stage" {
                self.ritual(&mut p)
            } else {
                self.study_page(&mut p)
            }
            let moving = self.start > 0;
            let t = if moving {
                (now() - self.start).max(0) as f64 / 1000.
            } else {
                0.
            };
            let y = p.y + 6
                - if moving {
                    (12. * (t * 4.).sin().abs()) as i32
                } else {
                    0
                };
            let face = match self.mode.as_str() {
                "ask" => [
                    "considering",
                    "attentive",
                    "thoughtful",
                    "encouraging",
                    "earnest",
                ]
                .get(index)
                .copied()
                .unwrap_or("neutral"),
                "count" => "fond",
                "bye" => "tender",
                _ => "neutral",
            };
            let size = if self.kind == "study" { 112 } else { 164 };
            let x = (400 - size) / 2
                + if self.mode == "leaving" {
                    (t * 12.).sin().mul_add(45., 0.) as i32
                } else {
                    0
                };
            p.image(Box2(x, y, size, size), &format!("{}:{face}", self.name()));
            p.y += size + 12;
            if self.mode != "leaving" {
                p.hit(Box2(x, y, size, size), "hop")
            }
            return p;
        }
        p.fill(Box2(14, 14, 52, 52), DARK, 26);
        p.image(Box2(14, 14, 52, 52), &format!("{}:portrait", self.name()));
        p.text(
            Box2(78, 16, 160, 18),
            &TITLES[index].to_uppercase(),
            -11,
            GREEN,
        );
        p.text(Box2(78, 33, 158, 30), LABELS[index], 21, INK);
        for (i, (id, sign)) in [("close", "×"), ("settings", "⚙"), ("mon", "◉")]
            .iter()
            .enumerate()
        {
            if i == 2 && !yes(&self.init["ext"]) {
                continue;
            }
            let b = Box2(302 - i as i32 * 32, 13, 29, 30);
            if self.hover == *id || self.mode == *id {
                p.fill(b, SAND, 10)
            }
            p.mid(b, sign, -17, if i == 2 { ORANGE } else { DIM });
            p.hit(b, id)
        }
        p.y = 77;
        p.wrap(&self.words, 15, INK, 43);
        p.y += 8;
        let session = &v["session"];
        let active = !session.is_null();
        let c = &v["counts"];
        let day = &v["day"];
        let sub = [
            if num(&c["total"]) == 0 {
                "all clear".into()
            } else {
                format!("{} left", num(&c["left"]))
            },
            if !day["now"].is_null() {
                "now".into()
            } else if day["next"].is_null() {
                "clear".into()
            } else {
                format!("in {}m", num(&day["next"]["inMin"]))
            },
            match arr(&v["notes"]).len() {
                0 => "jot one".into(),
                n => format!("{n} saved"),
            },
            if active {
                clock(num(&session["target"]) - pond::elapsed(session, now()))
            } else {
                format!("{} min", num(&s["f"]))
            },
        ];
        for (i, (mode, label)) in [
            ("tasks", "Tasks"),
            ("day", "My day"),
            ("notes", "Notes"),
            ("focus", "Focus"),
        ]
        .iter()
        .enumerate()
        {
            let x = 12 + 80 * i as i32;
            let b = Box2(x, p.y, 75, 52);
            let on = self.mode == *mode
                || i == 3 && matches!(self.mode.as_str(), "setup" | "rate" | "end" | "break-over");
            p.fill(
                b,
                if on {
                    DARK
                } else if self.hover == *mode {
                    LINE
                } else {
                    SAND
                },
                14,
            );
            p.text(
                Box2(x + 9, p.y + 6, 64, 19),
                label,
                -14,
                if on { PAPER } else { INK },
            );
            p.text(
                Box2(x + 9, p.y + 26, 62, 18),
                &sub[i],
                12,
                if i == 3 && active {
                    ORANGE
                } else if on {
                    0xcfe2dd
                } else {
                    DIM
                },
            );
            p.hit(b, mode)
        }
        p.y += 64;
        match self.mode.as_str() {
            "tasks" => self.tasks(&mut p),
            "day" => {
                let current = !day["now"].is_null();
                let n = if current { &day["now"] } else { &day["next"] };
                if !n.is_null() {
                    p.sec(
                        if current { "Now" } else { "Next" },
                        if current {
                            st(&n["until"])
                        } else {
                            st(&n["at"])
                        },
                    );
                    p.wrap(st(&n["title"]), -15, DARK, 28)
                }
                for x in arr(&day["all"])
                    .iter()
                    .chain(arr(&v["exams"]).iter().filter(|x| num(&x["days"]) > 0))
                {
                    p.fill(Box2(14, p.y + 4, 7, 14), color(&x["color"]), 4);
                    let title = if x["days"].is_number() {
                        format!(
                            "{} in {} days · {}",
                            st(&x["kind"]),
                            num(&x["days"]),
                            st(&x["title"])
                        )
                    } else {
                        format!(
                            "{}{}",
                            if x["kind"] == "due" { "Due · " } else { "" },
                            st(&x["title"])
                        )
                    };
                    p.text(Box2(28, p.y, 298, 23), &title, 13, INK);
                    p.y += 24
                }
                p.sec(st(&v["todayLabel"]), "");
                if arr(&day["items"]).is_empty() {
                    p.wrap(
                        "Nothing on the clock today. Plan your day in the app’s Calendar.",
                        14,
                        DIM,
                        30,
                    )
                }
                let mut past = false;
                for i in arr(&day["items"]) {
                    if !past && num(&i["s"]) > num(&day["nowMin"]) {
                        past = true;
                        p.fill(Box2(14, p.y, 310, 2), ORANGE, 1);
                        p.y += 6
                    }
                    if yes(&i["now"]) {
                        p.fill(Box2(10, p.y, 320, 44), SAND, 10)
                    }
                    p.text(Box2(15, p.y, 105, 40), st(&i["range"]), 12, DIM);
                    p.fill(Box2(121, p.y + 5, 4, 31), color(&i["color"]), 2);
                    p.text(
                        Box2(134, p.y, 190, 23),
                        st(&i["title"]),
                        -14,
                        if yes(&i["past"]) { DIM } else { INK },
                    );
                    p.text(Box2(134, p.y + 21, 188, 18), st(&i["sub"]), 12, DIM);
                    p.y += 45
                }
            }
            "notes" => {
                p.field("jot", "Write a sticky note", 68);
                p.palette(st(&s["color"]));
                p.row(
                    &[("stick", "Stick on desktop"), ("blank", "New blank note")],
                    "stick",
                );
                p.sec("Sticky notes", "From your Journal");
                for n in arr(&v["notes"]) {
                    let id = st(&n["id"]);
                    let on = arr(&v["desk"]).contains(&n["id"]);
                    let b = Box2(12, p.y, 316, 64);
                    p.fill(b, shade(st(&n["color"])), 10);
                    p.hit(b, &format!("show:{id}"));
                    p.text(Box2(23, p.y + 3, 290, 27), st(&n["text"]), 14, INK);
                    for (i, (k, t)) in [
                        if on {
                            ("hide", "Hide")
                        } else {
                            ("show", "Show on desktop")
                        },
                        ("archive", "Settle"),
                    ]
                    .iter()
                    .enumerate()
                    {
                        let a = Box2(
                            20 + 194 * i as i32,
                            p.y + 29,
                            if i == 0 { 180 } else { 96 },
                            29,
                        );
                        p.text(a, t, -12, DARK);
                        p.hit(a, &format!("{k}:{id}"))
                    }
                    p.y += 71
                }
            }
            "settings" => self.settings_page(&mut p),
            "focus" | "setup" | "end" | "rate" | "break-over" => self.focus_page(&mut p),
            "checkup" => {
                if yes(&s["answered"]) {
                    p.wrap("Kept for your Journal under Check-ins.", 14, DIM, 32);
                    p.row(&[("close", "Okay")], "close")
                } else {
                    p.field("check", "I’m…", 37);
                    p.row(
                        &[
                            ("answer", &format!("Tell {}", LABELS[index])),
                            ("close", "Not now"),
                        ],
                        "answer",
                    )
                }
            }
            "block" => {
                let b = &s["block"];
                p.sec("Starting now", st(&b["range"]));
                p.wrap(st(&b["title"]), -15, INK, 30);
                if yes(&b["focus"]) && !active {
                    p.row(&[("block", "Focus on it"), ("close", "Not now")], "block")
                } else {
                    p.row(&[("close", "Okay"), ("focus", "See the timer")], "close")
                }
            }
            "studymon" => self.study_page(&mut p),
            _ => {}
        }
        let open = yes(&v["appOpen"]);
        let wait = num(&v["pending"]);
        p.fill(Box2(14, p.y, 312, 1), LINE, 0);
        p.y += 6;
        p.fill(
            Box2(14, p.y + 9, 7, 7),
            if open { GREEN } else { ORANGE },
            4,
        );
        p.text(
            Box2(28, p.y, if open { 292 } else { 246 }, 26),
            &if wait > 0 {
                format!("{wait} saved · waiting to sync")
            } else if open {
                "Catching Days is open · synced".to_owned()
            } else {
                "Catching Days is closed · changes wait here".to_owned()
            },
            12,
            DIM,
        );
        if !open {
            let b = Box2(273, p.y, 56, 26);
            p.mid(b, "Open", -12, GREEN);
            p.hit(b, "open-app")
        }
        p.y += 36;
        p
    }
    fn settings_page(&self, p: &mut Page) {
        p.sec("Your desktop toad", "");
        for (i, name) in NAMES.iter().enumerate() {
            let x = 12 + (i % 3) as i32 * 107;
            let y = p.y + (i / 3) as i32 * 96;
            let id = format!("toad:{name}");
            let b = Box2(x, y, 101, 90);
            let on = self.name() == *name;
            p.fill(
                b,
                if on {
                    DARK
                } else if self.hover == id {
                    LINE
                } else {
                    SAND
                },
                13,
            );
            p.image(Box2(x + 22, y, 57, 57), name);
            p.mid(
                Box2(x, y + 54, 101, 18),
                LABELS[i],
                -14,
                if on { PAPER } else { INK },
            );
            p.mid(
                Box2(x, y + 71, 101, 16),
                TITLES[i].trim_start_matches("Keeper of the "),
                11,
                if on { LINE } else { DIM },
            );
            p.hit(b, &id)
        }
        p.y += 288;
        p.sec("Size", "");
        p.row(
            &[
                ("size:s", "Small"),
                ("size:m", "Medium"),
                ("size:l", "Large"),
            ],
            &format!("size:{}", st(&self.init["size"])),
        );
        for (k, label, val, list) in [
            ("remind", "Reminders", "remind", "remindOpts"),
            ("checkup", "Check-ups", "checkEvery", "checkOpts"),
        ] {
            p.sec(
                label,
                if k == "remind" {
                    "8 AM – 10 PM"
                } else {
                    "While you’re here"
                },
            );
            let opts = arr(&self.init[list])
                .iter()
                .map(|n| {
                    (
                        format!("{k}:{n}"),
                        if num(n) == 0 {
                            "Off".into()
                        } else {
                            format!("{n}m")
                        },
                    )
                })
                .collect::<Vec<_>>();
            p.row(
                &opts
                    .iter()
                    .map(|(a, b)| (a.as_str(), b.as_str()))
                    .collect::<Vec<_>>(),
                &format!("{k}:{}", self.init[val]),
            )
        }
        p.row(
            &[(
                "login",
                if yes(&self.init["login"]) {
                    "✓  Start with Windows"
                } else {
                    "Start with Windows"
                },
            )],
            if yes(&self.init["login"]) {
                "login"
            } else {
                ""
            },
        );
        p.row(
            &[("open-app", "Open Catching Days"), ("quit", "Quit Toad")],
            "",
        )
    }
    fn tasks(&self, p: &mut Page) {
        let s = &self.s;
        let t = &self.v["tasks"];
        let due = st(&s["due"]);
        p.field("task", "Add a task…", 37);
        p.row(
            &[
                ("due:plan", "Plan today"),
                ("due:today", "Due today"),
                ("due:tomorrow", "Due tomorrow"),
            ],
            &format!("due:{due}"),
        );
        p.row(
            &[
                (
                    "calendar",
                    if due.len() == 10 {
                        due
                    } else {
                        "Pick a date…"
                    },
                ),
                ("due:none", "No date"),
                ("add", "Add  +"),
            ],
            "add",
        );
        if let Some(m) = pond::date(st(&s["month"])) {
            p.row(
                &[
                    ("prev", "‹"),
                    ("calendar", &m.format("%b %Y").to_string()),
                    ("nextmonth", "›"),
                ],
                "",
            );
            for (i, d) in ["M", "T", "W", "T", "F", "S", "S"].iter().enumerate() {
                p.mid(Box2(14 + 45 * i as i32, p.y, 40, 19), d, -12, DIM)
            }
            p.y += 21;
            let start = m.weekday().num_days_from_monday() as i32;
            for i in 0..31 {
                let Some(day) = m.with_day(i + 1) else { break };
                let slot = start + i as i32;
                p.btn(
                    Box2(14 + slot % 7 * 45, p.y, 40, 26),
                    &format!("due:{day}"),
                    &(i + 1).to_string(),
                    due == day.to_string(),
                );
                if slot % 7 == 6 {
                    p.y += 29
                }
            }
            p.y += 31
        }
        let classes = arr(&self.v["classes"]);
        if !classes.is_empty() {
            let mut opts = vec![("class:".to_owned(), "No class")];
            for c in classes {
                opts.push((format!("class:{}", st(&c["id"])), st(&c["name"])))
            }
            for chunk in opts.chunks(3) {
                p.row(
                    &chunk
                        .iter()
                        .map(|(id, t)| (id.as_str(), *t))
                        .collect::<Vec<_>>(),
                    &format!("class:{}", st(&s["cls"])),
                )
            }
        }
        let c = &self.v["counts"];
        p.sec(
            "Today",
            &format!("{} of {} released", c["done"], c["total"]),
        );
        if num(&c["total"]) > 0 {
            p.meter(num(&c["done"]) as f64 / num(&c["total"]) as f64)
        }
        if arr(&t["today"]).is_empty() {
            p.wrap(
                "Nothing due today. Pull a task onto today in the app and it shows up here.",
                14,
                DIM,
                30,
            )
        }
        for r in arr(&t["today"]) {
            self.task(p, r, false)
        }
        let late = arr(&t["reeds"]);
        if !late.is_empty() {
            p.sec("In the reeds", &format!("{} overdue", late.len()));
            for r in late
                .iter()
                .take(if yes(&s["late"]) { late.len() } else { 4 })
            {
                self.task(p, r, false)
            }
            if late.len() > 4 {
                p.row(
                    &[(
                        "late",
                        if yes(&s["late"]) {
                            "Show fewer"
                        } else {
                            "Show all overdue"
                        },
                    )],
                    "",
                )
            }
        }
        if !arr(&t["soon"]).is_empty() {
            p.row(
                &[(
                    "soon",
                    if yes(&s["soon"]) {
                        "Hide coming up"
                    } else {
                        "Coming up · next 3 days"
                    },
                )],
                "",
            );
            if yes(&s["soon"]) {
                for r in arr(&t["soon"]) {
                    self.task(p, r, false)
                }
            }
        }
    }
    fn task(&self, p: &mut Page, t: &V, pick: bool) {
        let id = format!("{}:{}", if pick { "pick" } else { "task" }, st(&t["id"]));
        let on = if pick {
            arr(&self.s["picked"]).contains(&t["id"])
        } else {
            yes(&t["done"])
        };
        let b = Box2(12, p.y, 316, 46);
        if self.hover == id {
            p.fill(b, SAND, 10)
        }
        if !yes(&t["ann"]) {
            p.fill(
                Box2(17, p.y + 11, 21, 21),
                if on { GREEN } else { LINE },
                11,
            );
            if on {
                p.mid(Box2(17, p.y + 10, 21, 21), "✓", -13, PAPER)
            } else {
                p.fill(Box2(19, p.y + 13, 17, 17), PAPER, 10)
            }
            p.hit(b, &id)
        }
        p.text(
            Box2(47, p.y, 278, 24),
            st(&t["title"]),
            -14,
            if on { DIM } else { INK },
        );
        let mut meta = vec![];
        if let Some(c) = t["cls"].as_str().filter(|c| !c.is_empty()) {
            meta.push(c.into())
        }
        let late = num(&t["late"]);
        if late > 0 {
            meta.push(format!("{late}d late"))
        } else if on {
            meta.push("released".into())
        } else {
            meta.push(st(&t["dueLabel"]).into())
        }
        if num(&t["est"]) > 0 {
            meta.push(format!("est {}m", t["est"]))
        }
        p.text(
            Box2(47, p.y + 22, 276, 18),
            &meta.join(" · "),
            12,
            if late > 0 { RED } else { DIM },
        );
        p.y += 47
    }
    fn note_page(&self, w: i32, h: i32) -> Page {
        let c = st(&self.s["color"]);
        let mut p = Page::new(w, &self.hover, shade(c));
        let on = yes(&self.s["top"]);
        for (x, id, t) in [
            (8, "palette", "●"),
            (38, "blank", "+"),
            (w - 95, "top", if on { "◆" } else { "◇" }),
            (w - 65, "settle", "✓"),
            (w - 35, "close", "×"),
        ] {
            let b = Box2(x, 6, 28, 27);
            if self.hover == id {
                p.fill(b, PAPER, 10)
            }
            p.mid(b, t, -17, INK);
            p.hit(b, id)
        }
        p.y = 38;
        if yes(&self.s["palette"]) {
            for (i, (k, col)) in COLORS.iter().enumerate() {
                let b = Box2(6 + (w - 12) * i as i32 / 6, p.y, 23, 23);
                p.fill(b, INK, 12);
                p.fill(Box2(b.0 + 1, b.1 + 1, 21, 21), *col, 11);
                p.hit(b, &format!("color:{k}"))
            }
            p.y += 26
        }
        let ht = (h - p.y - 31).max(34);
        p.inputs.push((
            Box2(11, p.y, w - 22, ht),
            "text".into(),
            String::new(),
            true,
        ));
        p.text(
            Box2(11, h - 28, w - 20, 23),
            if !self.words.is_empty() {
                &self.words
            } else if self.dirty {
                "Writing…"
            } else if yes(&self.s["draft"]) {
                "New note · write to keep it"
            } else if on {
                "Pinned · in Sticky notes"
            } else {
                "In Sticky notes"
            },
            12,
            INK,
        );
        p
    }
}
impl Ui {
    fn focus_page(&self, p: &mut Page) {
        let s = &self.s;
        let session = &self.v["session"];
        if session.is_null() {
            p.sec("Rhythm", "focus · break");
            self.rhythm(p, true);
            if yes(&s["custom"]) {
                p.row(
                    &[
                        ("f-", "− Focus"),
                        ("f+", "+ Focus"),
                        ("b-", "− Break"),
                        ("b+", "+ Break"),
                    ],
                    "",
                )
            }
            p.row(
                &[("begin", &format!("Start focusing · {} min", s["f"]))],
                "begin",
            );
            let goal = num(&self.v["settings"]["goal"]);
            if goal > 0 {
                p.sec("Today", &format!("{} / {} min", self.v["mins"], goal));
                p.meter(num(&self.v["mins"]) as f64 / goal as f64)
            }
            p.sec(
                "Bring tasks in",
                &format!("{} picked", arr(&s["picked"]).len()),
            );
            let tasks: Vec<_> = self
                .candidates()
                .into_iter()
                .filter(|t| !yes(&t["done"]) && !yes(&t["ann"]))
                .collect();
            for t in tasks
                .iter()
                .take(if yes(&s["more"]) { tasks.len() } else { 3 })
            {
                self.task(p, t, true)
            }
            if tasks.is_empty() {
                p.wrap("Nothing open. You can still just focus.", 14, DIM, 32)
            }
            if tasks.len() > 3 {
                p.row(
                    &[(
                        "more",
                        if yes(&s["more"]) {
                            "Show fewer"
                        } else {
                            "Show more tasks"
                        },
                    )],
                    "",
                )
            }
            return;
        }
        let br = session["phase"] == "break";
        let elapsed = pond::elapsed(session, now());
        let rem = num(&session["target"]) - elapsed;
        let n = arr(&session["cycles"]).len();
        let rating = session["phase"] == "rating";
        if matches!(self.mode.as_str(), "rate" | "end") {
            let end = self.mode == "end";
            let actual = if br {
                0
            } else if rating {
                num(&session["pending"]["actual"])
            } else {
                elapsed.max(0)
            };
            if !br {
                let earn = actual as f64 * session["ratio"].as_f64().unwrap_or(0.2);
                p.sec(
                    if end { "Last block" } else { "Cycle done" },
                    &format!(
                        "{} min → {:.0} min break",
                        (actual + 30000) / 60000,
                        earn / 60000.
                    ),
                );
                p.row(
                    &[
                        ("rate:1", "1"),
                        ("rate:2", "2"),
                        ("rate:3", "3"),
                        ("rate:4", "4"),
                        ("rate:5", "5"),
                    ],
                    &format!("rate:{}", s["rate"]),
                );
                p.mid(
                    Box2(10, p.y, 320, 21),
                    [
                        "How focused were you?",
                        "Scattered",
                        "Patchy",
                        "Okay",
                        "Locked in",
                        "Flow state",
                    ][num(&s["rate"]).clamp(0, 5) as usize],
                    13,
                    GREEN,
                );
                p.y += 27
            }
            if end {
                p.sec(
                    "Wrap up",
                    &format!(
                        "{n} cycles · {} min",
                        (pond::net(session) + actual + 30000) / 60000
                    ),
                );
                p.field(
                    "name",
                    session["name"].as_str().unwrap_or("Study session"),
                    38,
                );
                p.sec("Session journal", "Optional");
                p.field("journal", "", 68);
                p.row(
                    &[("finish", "Save session"), ("focus", "Back to timer")],
                    "finish",
                )
            } else {
                p.sec("Cycle note", "Optional");
                p.field("cycle", "", 64);
                p.row(
                    &[("break", "Start break"), ("focus", "Back")],
                    if num(&s["rate"]) > 0 { "break" } else { "" },
                )
            }
            return;
        }
        let phase = if rating {
            "Rate the block"
        } else if yes(&session["paused"]) {
            "Paused"
        } else if br && rem < 0 {
            "Break overrun"
        } else if br {
            "Break"
        } else if rem < 0 {
            "Overtime"
        } else {
            "Focus"
        };
        p.fill(Box2(12, p.y, 316, 112), DARK, 17);
        p.mid(
            Box2(17, p.y + 6, 306, 21),
            &phase.to_uppercase(),
            -12,
            0xcfe2dd,
        );
        p.mid(Box2(16, p.y + 25, 308, 55), &clock(rem), 42, PAPER);
        p.mid(
            Box2(18, p.y + 81, 304, 22),
            &format!(
                "Cycle {}  ·  {}",
                (n + usize::from(!br)).max(1),
                if br {
                    "Rest"
                } else {
                    session["name"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .unwrap_or("Focus session")
                }
            ),
            13,
            0xcfe2dd,
        );
        p.y += 115;
        p.meter(elapsed as f64 / num(&session["target"]).max(1) as f64);
        let mut opts = vec![];
        if !rating {
            opts.push(if yes(&session["paused"]) {
                ("resume", "Resume")
            } else {
                ("pause", "Pause")
            })
        }
        opts.push(if br {
            ("return", "Back to focus")
        } else {
            ("rate", if rating { "Rate it" } else { "Break now" })
        });
        opts.push(("end", "End"));
        p.row(&opts, if br { "return" } else { "rate" });
        for t in self.candidates() {
            if arr(&session["assignmentIds"]).contains(&t["id"]) {
                self.task(p, t, false)
            }
        }
    }
    fn rhythm(&self, p: &mut Page, custom: bool) {
        let f = num(&self.s["f"]);
        let b = num(&self.s["b"]);
        let mut active = "custom";
        if !yes(&self.s["custom"]) {
            active = match (f, b) {
                (15, 3) => "gentle",
                (25, 5) => "classic",
                (50, 10) => "deep",
                _ => "custom",
            }
        }
        let mut choices = vec![
            ("gentle", "Gentle · 15"),
            ("classic", "Classic · 25"),
            ("deep", "Deep · 50"),
        ];
        let extra = if active == "custom" {
            format!("{f} · {b}")
        } else {
            "Custom".to_owned()
        };
        if custom {
            choices.push(("custom", &extra))
        }
        p.row(&choices, active)
    }
    fn ritual(&self, p: &mut Page) {
        match self.mode.as_str() {
            "ask" => {
                if !yes(&self.init["ritual"]["fixed"]) {
                    self.rhythm(p, false)
                }
                p.mid(
                    Box2(10, p.y, 380, 22),
                    &format!("{} min focus  ·  {} min break", self.s["f"], self.s["b"]),
                    13,
                    DIM,
                );
                p.y += 30;
                p.row(&[("yes", "Yes, I’m in"), ("close", "Not yet")], "yes");
                p.row(&[("choose", "Pick tasks first")], "")
            }
            "count" => {
                let n = 3 - (now() - self.start - 1000).max(0) / 900;
                p.mid(Box2(12, p.y, 376, 70), &n.max(1).to_string(), 56, GREEN);
                p.y += 76
            }
            "bye" => p.row(&[("close", "Okay")], ""),
            _ => {}
        }
    }
    fn study_page(&self, p: &mut Page) {
        let s = &self.s;
        let state = &s["team"];
        let selected = &s["selected"];
        if self.mode == "studymon" {
            if yes(&state["spin"]) {
                p.row(&[("wheel", "Spin the wheel")], "wheel")
            }
            if let Some(m) = ["party", "box"]
                .iter()
                .flat_map(|k| arr(&state[*k]))
                .find(|m| m["uid"] == *selected)
            {
                let party = arr(&state["party"]).contains(m);
                p.sec(&label(m), &progress(m));
                if !yes(&m["egg"]) {
                    p.image(Box2(130, p.y, 80, 80), st(&m["img"]));
                    p.y += 80;
                    p.field("nick", st(&m["species"]), 37);
                    p.row(
                        &[
                            ("rename", "Save nickname"),
                            ("move", if party { "Move to box" } else { "Join team" }),
                        ],
                        "rename",
                    )
                } else {
                    p.row(
                        &[("move", if party { "Move to box" } else { "Join team" })],
                        "move",
                    )
                }
                if yes(&s["sure"]) {
                    p.row(
                        &[("release", "Release forever"), ("cancel", "Keep")],
                        "cancel",
                    )
                } else {
                    p.row(&[("sure", "Release…"), ("back", "Back to team")], "back")
                }
                return;
            }
            for (k, title) in [("party", "Your team"), ("box", "PC box")] {
                let list = arr(&state[k]);
                p.sec(title, &list.len().to_string());
                for (i, m) in list.iter().enumerate() {
                    let x = 12 + (i % 3) as i32 * 107;
                    let y = p.y + (i / 3) as i32 * 98;
                    let id = format!("member:{}", st(&m["uid"]));
                    let b = Box2(x, y, 101, 92);
                    p.fill(b, if self.hover == id { LINE } else { SAND }, 12);
                    p.hit(b, &id);
                    if !yes(&m["egg"]) {
                        p.image(Box2(x + 23, y, 54, 54), st(&m["img"]))
                    } else {
                        p.mid(Box2(x, y, 101, 54), "◒", 32, GREEN)
                    }
                    p.mid(Box2(x, y + 52, 101, 20), &label(m), -13, INK);
                    p.mid(Box2(x, y + 71, 101, 16), &progress(m), 11, DIM)
                }
                p.y += list.len().div_ceil(3) as i32 * 98
            }
            return;
        }
        match self.mode.as_str() {
            "intro" => p.row(&[("next", "Go on")], "next"),
            "offer" => p.row(
                &[("starters", "Yes, show me"), ("later", "Not now")],
                "starters",
            ),
            "starters" => {
                let list = arr(&s["starters"]);
                let page = num(&s["page"]) as usize;
                for (i, m) in list.iter().skip(page * 10).take(10).enumerate() {
                    let x = 12 + i as i32 % 5 * 76;
                    let y = p.y + (i / 5) as i32 * 82;
                    let b = Box2(x, y, 71, 77);
                    p.fill(
                        b,
                        if m["id"] == s["starter"]["id"] {
                            0xcfeedb
                        } else {
                            SAND
                        },
                        12,
                    );
                    p.image(Box2(x + 8, y, 55, 55), st(&m["img"]));
                    p.mid(Box2(x, y + 53, 71, 19), st(&m["name"]), -12, INK);
                    p.hit(b, &format!("starter:{}", m["id"]))
                }
                p.y += 166;
                p.row(
                    &[("older", "‹"), ("adopt", "Choose"), ("newer", "›")],
                    "adopt",
                )
            }
            "wheel" | "spinning" => {
                let r = &s["prize"];
                let moving = self.mode == "spinning";
                let angle = if moving {
                    (now() - self.start) as f64 / 80.
                } else {
                    0.
                };
                p.items.push(Item::Wheel(
                    Box2(120, p.y + 7, 160, 160),
                    s["slices"].clone(),
                    angle,
                ));
                p.mid(Box2(180, p.y - 5, 40, 24), "▼", -19, INK);
                p.fill(Box2(176, p.y + 63, 48, 48), PAPER, 24);
                p.mid(Box2(176, p.y + 63, 48, 48), "✦", 23, DARK);
                p.y += 176;
                for (i, (t, c)) in [
                    ("Rest", 0x98c4c2),
                    ("XP", GREEN),
                    ("Again", 0xb19adc),
                    ("Egg", 0xf5cc68),
                    ("Wild", ORANGE),
                ]
                .iter()
                .enumerate()
                {
                    let x = 21 + i as i32 * 73;
                    p.fill(Box2(x, p.y + 5, 10, 10), *c, 5);
                    p.text(Box2(x + 15, p.y, 53, 20), t, 12, DIM)
                }
                p.y += 28;
                if !moving {
                    p.row(
                        &[
                            (
                                "spin",
                                if r["k"] == "respin" {
                                    "Spin again"
                                } else {
                                    "Spin"
                                },
                            ),
                            ("close", "Later"),
                        ],
                        "spin",
                    )
                }
            }
            "moment" | "reward" | "chosen" => {
                let mon = &s["mon"];
                if mon["img"].is_string() {
                    p.image(Box2(152, p.y, 96, 96), st(&mon["img"]));
                    p.y += 96
                }
                p.wrap(st(&s["caption"]), -14, GREEN, 25);
                if self.mode == "moment" {
                    p.row(&[("advance", "Continue")], "advance")
                } else {
                    p.row(&[("team", "See my team"), ("close", "Done")], "team")
                }
            }
            "later" => p.row(&[("close", "Okay")], "close"),
            _ => p.row(&[("close", "Close")], ""),
        }
    }
}
