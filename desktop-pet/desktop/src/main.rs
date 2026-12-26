#![windows_subsystem = "windows"]
#![recursion_limit = "384"]
mod app;
mod link;
mod pond;
mod shell;
mod study;
mod surface;
#[cfg(test)]
mod tests;
use serde_json::{json, Value as V};
use std::{
    collections::HashMap,
    fs,
    io::{BufRead, Write},
    mem::zeroed,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{ChildStdin, Command, Stdio},
    ptr::null_mut,
    sync::atomic::{AtomicU64, Ordering},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use windows_sys::Win32::{
    Foundation::*,
    Graphics::Gdi::*,
    System::{
        LibraryLoader::GetModuleHandleW, RemoteDesktop::*, SystemInformation::GetTickCount,
        Threading::*,
    },
    UI::{HiDpi::*, Input::KeyboardAndMouse::*, Shell::*, WindowsAndMessaging::*},
};
const NAMES: [&str; 9] = [
    "hasu", "ame", "sumi", "tabi", "hotaru", "neri", "oto", "kuri", "mame",
];
const LABELS: [&str; 9] = [
    "Hasu", "Ame", "Sumi", "Tabi", "Hotaru", "Neri", "Oto", "Kuri", "Mame",
];
const CHECK: [i64; 7] = [0, 15, 30, 45, 60, 90, 120];
const REMIND: [i64; 5] = [0, 30, 45, 60, 120];
const MSG_APP: u32 = WM_APP + 120;
const TRAY: u32 = WM_APP + 121;
const WAKE: u32 = WM_APP + 122;
fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}
fn st(v: &V) -> &str {
    v.as_str().unwrap_or_default()
}
fn yes(v: &V) -> bool {
    v.as_bool().unwrap_or(false)
}
fn num(v: &V) -> i64 {
    v.as_i64()
        .unwrap_or_else(|| v.as_f64().unwrap_or(0.) as i64)
}
fn int(v: &V, d: i64) -> i64 {
    let x = num(v);
    if x == 0 {
        d
    } else {
        x
    }
}
fn arr(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(Some(0)).collect()
}
fn arg(k: &str) -> Option<String> {
    std::env::args().find_map(|x| x.strip_prefix(&format!("{k}=")).map(str::to_owned))
}
fn root() -> PathBuf {
    arg("--root").map(PathBuf::from).unwrap_or_else(|| {
        std::env::current_exe()
            .unwrap()
            .parent()
            .unwrap()
            .to_owned()
    })
}
fn uid() -> String {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    format!(
        "{:x}{:04x}{:04x}",
        now(),
        std::process::id() & 65535,
        SEQ.fetch_add(1, Ordering::Relaxed) & 65535
    )
}
fn read(p: &Path) -> Option<V> {
    let b = fs::read(p).ok()?;
    serde_json::from_slice(b.strip_prefix(&[239, 187, 191]).unwrap_or(&b)).ok()
}
fn write(p: &Path, data: &V) -> std::io::Result<()> {
    let tmp = p.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(&tmp, serde_json::to_vec(data)?)?;
    for _ in 0..5 {
        if fs::rename(&tmp, p).is_ok() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(18))
    }
    fs::rename(tmp, p)
}
fn log(profile: &Path, msg: &str) {
    if let Ok(mut f) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(profile.join("desktop.log"))
    {
        let _ = writeln!(f, "{} {msg}", now());
    }
}
fn cursor() -> POINT {
    unsafe {
        let mut p = zeroed();
        GetCursorPos(&mut p);
        p
    }
}
unsafe fn window(name: &str, proc: WNDPROC, style: u32, extra: u32) -> HWND {
    let class = wide(name);
    let h = GetModuleHandleW(null_mut());
    RegisterClassW(&WNDCLASSW {
        lpfnWndProc: proc,
        hInstance: h,
        lpszClassName: class.as_ptr(),
        hCursor: LoadCursorW(null_mut(), IDC_ARROW),
        ..zeroed()
    });
    CreateWindowExW(
        extra,
        class.as_ptr(),
        class.as_ptr(),
        style,
        0,
        0,
        400,
        300,
        null_mut(),
        null_mut(),
        h,
        null_mut(),
    )
}
#[derive(Clone, Copy)]
struct Tx(isize);
static QUEUE: std::sync::Mutex<std::collections::VecDeque<(String, V)>> =
    std::sync::Mutex::new(std::collections::VecDeque::new());
impl Tx {
    fn post(self, src: &str, m: V) {
        QUEUE.lock().unwrap().push_back((src.to_owned(), m));
        unsafe {
            PostMessageW(self.0 as HWND, MSG_APP, 0, 0);
        }
    }
}
struct Pipe {
    input: ChildStdin,
    token: String,
}
impl Pipe {
    fn spawn(mut c: Command, tx: Tx, key: &str) -> std::io::Result<Self> {
        let mut child = c
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        let token = uid();
        let source = format!("{}:{}", token, key);
        let input = child.stdin.take().unwrap();
        let out = child.stdout.take().unwrap();
        let _ = unsafe { AllowSetForegroundWindow(child.id()) };
        std::thread::spawn(move || {
            for l in std::io::BufReader::new(out).lines().map_while(Result::ok) {
                if let Ok(v) = serde_json::from_str(&l) {
                    tx.post(&source, v)
                }
            }
            let status = child.wait().ok().and_then(|x| x.code());
            tx.post(&source, json!({"ch":"exit","code":status}));
        });
        Ok(Self { input, token })
    }
    fn send(&mut self, v: V) {
        let _ = writeln!(self.input, "{v}");
    }
}
impl Drop for Pipe {
    fn drop(&mut self) {
        self.send(json!({"cmd":"quit","t":"quit"}));
    }
}
unsafe extern "system" fn host_proc(hwnd: HWND, msg: u32, w: usize, l: isize) -> isize {
    // Sent notifications bypass GetMessage. Queue them for the controller.
    if msg == WM_DISPLAYCHANGE
        || msg == WM_WTSSESSION_CHANGE
        || (msg >= 0xc000 && msg == RegisterWindowMessageW(wide("TaskbarCreated").as_ptr()))
    {
        PostMessageW(hwnd, msg, w, l);
        return 0;
    }
    if msg == WM_CLOSE || (msg == WM_ENDSESSION && w != 0) {
        PostQuitMessage(0);
        return 0;
    }
    DefWindowProcW(hwnd, msg, w, l)
}
fn main() {
    let profile = arg("--profile")
        .map(PathBuf::from)
        .unwrap_or_else(|| root().join("profile"));
    let _ = fs::create_dir_all(&profile);
    let pf = profile.clone();
    std::panic::set_hook(Box::new(move |info| log(&pf, &info.to_string())));
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
    if let Some(kind) = arg("--surface") {
        if let Err(e) = unsafe { surface::run(&kind, &profile) } {
            log(&profile, &format!("{kind}: {e}"));
            std::process::exit(1)
        }
        return;
    }
    if let Some(p) = arg("--fixture") {
        let v = read(Path::new(&p)).unwrap();
        let out = arr(&v)
            .iter()
            .map(|d| pond::build(&d["db"], arr(&d["ops"]), num(&d["now"])))
            .collect::<Vec<_>>();
        println!("{}", json!(out));
        return;
    }
    if let Err(e) = unsafe { run(&profile) } {
        log(&profile, &e);
        if arg("--test-ui").is_none() {
            unsafe {
                MessageBoxW(
                    null_mut(),
                    wide(&e).as_ptr(),
                    wide("Catching Days Toad").as_ptr(),
                    MB_OK | MB_ICONERROR,
                );
            }
        }
        std::process::exit(1)
    }
}
unsafe fn run(profile: &Path) -> Result<(), String> {
    let test = arg("--test-ui").is_some();
    let name = if test {
        format!("CatchingDaysTest{}", std::process::id())
    } else {
        "CatchingDaysToadRust".into()
    };
    let _lock = CreateMutexW(null_mut(), 0, wide(&format!("Local\\{name}")).as_ptr());
    if GetLastError() == ERROR_ALREADY_EXISTS {
        let h = FindWindowW(wide(&name).as_ptr(), null_mut());
        if !h.is_null() {
            PostMessageW(h, WAKE, 0, 0);
        }
        return Ok(());
    }
    let h = window(&name, Some(host_proc), WS_POPUP, WS_EX_TOOLWINDOW);
    if h.is_null() {
        return Err("Could not create the Toad controller".into());
    }
    let mut a = app::App::new(Tx(h as isize), profile, test)?;
    let taskbar = RegisterWindowMessageW(wide("TaskbarCreated").as_ptr());
    if !test {
        shell::keys(h);
        WTSRegisterSessionNotification(h, 0);
        shell::launch_info();
        if yes(&a.settings["startAtLogin"]) {
            shell::startup(true);
        }
    }
    SetTimer(h, 1, 1000, None);
    let mut msg: MSG = zeroed();
    while !a.quit && GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
        if msg.hwnd == h {
            match msg.message {
                MSG_APP => {
                    let event = QUEUE.lock().unwrap().pop_front();
                    if let Some((src, v)) = event {
                        a.receive(&src, v);
                    }
                }
                TRAY => match msg.lParam as u32 {
                    WM_LBUTTONUP => a.action(1),
                    WM_RBUTTONUP | WM_CONTEXTMENU => {
                        let i = shell::menu(h, &a.settings, &a.view);
                        a.action(i)
                    }
                    _ => {}
                },
                WAKE => a.action(1),
                WM_HOTKEY => {
                    if msg.wParam == 1 {
                        a.action(1)
                    } else {
                        shell::music()
                    }
                }
                WM_TIMER => {
                    if msg.wParam == 2 {
                        a.drag_tick()
                    } else {
                        a.tick()
                    }
                }
                WM_WTSSESSION_CHANGE => {
                    match msg.wParam {
                        7 => a.locked = true,
                        8 => a.locked = false,
                        _ => {}
                    }
                    a.tick()
                }
                WM_DISPLAYCHANGE => a.restore(),
                x if x == taskbar && !test => {
                    shell::tray(h, st(&a.settings["toad"]), false);
                }
                _ => {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        } else {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
    a.shutdown();
    if !test {
        shell::tray(h, "", true);
        WTSUnRegisterSessionNotification(h);
    }
    DestroyWindow(h);
    Ok(())
}
