//! Use Windows' standalone script engine for the existing offline language rules.
//! A context only lives for one line. It has no native bindings or browser objects.
use super::*;
use windows_sys::Win32::System::LibraryLoader::*;
type Ptr = *mut std::ffi::c_void;
unsafe fn evaluate(src: &str) -> Option<V> {
    static DLL: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
    let lib = *DLL.get_or_init(|| {
        LoadLibraryExW(
            wide("Chakra.dll").as_ptr(),
            null_mut(),
            LOAD_LIBRARY_SEARCH_SYSTEM32,
        ) as usize
    }) as HMODULE;
    if lib.is_null() {
        return None;
    }
    macro_rules! api{($name:literal,$($a:ty),*)=>{std::mem::transmute::<unsafe extern "system" fn()->isize,unsafe extern "system" fn($($a),*)->i32>(GetProcAddress(lib,concat!($name,"\0").as_ptr())?)}}
    let create = api!("JsCreateRuntime", u32, Ptr, *mut Ptr);
    let dispose = api!("JsDisposeRuntime", Ptr);
    let context = api!("JsCreateContext", Ptr, *mut Ptr);
    let set = api!("JsSetCurrentContext", Ptr);
    let run = api!("JsRunScript", *const u16, usize, *const u16, *mut Ptr);
    let string = api!("JsStringToPointer", Ptr, *mut *const u16, *mut usize);
    let (mut rt, mut ctx, mut out, mut p, mut n) =
        (null_mut(), null_mut(), null_mut(), std::ptr::null(), 0);
    if create(1 | 8, null_mut(), &mut rt) != 0 {
        return None;
    }
    let result = if context(rt, &mut ctx) == 0
        && set(ctx) == 0
        && run(wide(src).as_ptr(), 0, wide("dialogue").as_ptr(), &mut out) == 0
        && string(out, &mut p, &mut n) == 0
        && !p.is_null()
    {
        serde_json::from_str(&String::from_utf16_lossy(std::slice::from_raw_parts(p, n))).ok()
    } else {
        None
    };
    set(null_mut());
    dispose(rt);
    result
}
pub fn dialogue(name: &str, q: &V) -> Option<V> {
    if !NAMES.contains(&name) {
        return None;
    }
    let mut script = String::from("var window=this;\n");
    script.push_str(include_str!("../../../pet-lines.js"));
    if matches!(st(&q["kind"]), "ask" | "answer") {
        script.push_str("\n;");
        script.push_str(include_str!("../../../checkin.js"));
        script.push_str("\n;");
        script.push_str(&fs::read_to_string(root().join(format!("checkin-lines/{name}.js"))).ok()?);
    }
    script.push_str("\n;");
    script.push_str(include_str!("voice.js"));
    // JSON.parse keeps arbitrary user text out of the script grammar.
    let literal = json!(q.to_string())
        .to_string()
        .replace('\u{2028}', "\\u2028")
        .replace('\u{2029}', "\\u2029");
    script.push_str(&format!("\nJSON.stringify(speak(JSON.parse({literal})))"));
    unsafe { evaluate(&script) }
}
pub fn guest(name: &str) -> V {
    if !NAMES.contains(&name) {
        return V::Null;
    }
    let s = fs::read_to_string(root().join("studymon/lines.js")).unwrap_or_default();
    unsafe {
        evaluate(&format!(
            "var window=this;\n{s}\n;JSON.stringify(SM_LINES.{name})"
        ))
        .unwrap_or_default()
    }
}
