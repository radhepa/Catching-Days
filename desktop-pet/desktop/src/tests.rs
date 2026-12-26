use super::*;
#[test]
fn pending_overlays_are_idempotent() {
    let db = json!({"assignments":[],"settings":{"tz":"America/New_York"}});
    let ops = json!([{"k":"add","title":"Lab","aid":"a","due":"2026-10-10"},{"k":"task","aid":"a","on":true},{"k":"note","nid":"n","act":"add","text":"one","color":"mint"},{"k":"note","nid":"n","act":"edit","text":"two"}]);
    let v = pond::build(&db, arr(&ops), 1791648000000);
    assert_eq!(v["notes"][0]["text"], "two");
    assert_eq!(v["counts"]["done"], 1);
    assert_eq!(db["assignments"], json!([]))
}
#[test]
fn session_clock() {
    let mut s = V::Null;
    for (t, a) in [
        (1000, "start"),
        (61000, "pause"),
        (91000, "resume"),
        (151000, "rate"),
    ] {
        pond::step(&mut s, &json!({"t":t,"sid":"x","act":a,"f":25,"b":5,"r":4}));
    }
    assert_eq!(s["phase"], "break");
    assert_eq!(s["target"], 24000);
    pond::step(&mut s, &json!({"t":180000,"sid":"x","act":"break-end"}));
    assert_eq!(pond::net(&s), 115000);
    assert_eq!(s["phase"], "focus");
}
#[test]
fn planner_clock() {
    let d = json!({"assignments":[],"settings":{"tz":"America/New_York"}});
    for (t, h) in [(1772953140000_i64, 1), (1772953200000, 3)] {
        let v = pond::build(&d, &[], t);
        assert_eq!(v["hr"], h)
    }
}
#[test]
fn stale_actions_do_not_replace_active_session() {
    let mut s = json!({"id":"1","phase":"focus","cycles":[]});
    pond::step(&mut s, &json!({"sid":"other","act":"finish"}));
    assert_eq!(s["id"], "1");
}
#[test]
fn reminder_rotation() {
    let v = json!({"today":"2026-10-10","hr":15,"tasks":{"today":[{"id":"1","title":"a"},{"id":"2","title":"b"}]}});
    let r = app::reminder(&v, &json!({"task|1":100000000}), 100000010).unwrap();
    assert_eq!(r["id"], "2");
}
