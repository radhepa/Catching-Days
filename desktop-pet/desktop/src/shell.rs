use super::*;
use windows_sys::Win32::System::Registry::*;
pub fn work(x: i32, y: i32) -> (RECT, f64) {
    unsafe {
        let monitor = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
        let mut mi: MONITORINFO = zeroed();
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        GetMonitorInfoW(monitor, &mut mi);
        let (mut a, mut b) = (96, 96);
        GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut a, &mut b);
        (mi.rcWork, a.max(96) as f64 / 96.)
    }
}
pub fn idle() -> i64 {
    unsafe {
        let mut l = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        GetLastInputInfo(&mut l);
        GetTickCount().wrapping_sub(l.dwTime) as i64
    }
}
pub fn tray(h: HWND, name: &str, remove: bool) {
    unsafe {
        let mut item: NOTIFYICONDATAW = zeroed();
        item.cbSize = std::mem::size_of_val(&item) as u32;
        item.hWnd = h;
        item.uID = 1;
        if remove {
            Shell_NotifyIconW(NIM_DELETE, &item);
            return;
        }
        item.uFlags = NIF_ICON | NIF_TIP | NIF_MESSAGE;
        item.uCallbackMessage = TRAY;
        let tip = wide("Catching Days Toad");
        item.szTip[..tip.len()].copy_from_slice(&tip);
        let image = fs::read(root().join(format!("native/models/{name}.bgra"))).unwrap_or_default();
        let icon = if image.len() == 48 * 48 * 4 {
            CreateIcon(
                null_mut(),
                48,
                48,
                1,
                32,
                [0u8; 384].as_ptr(),
                image.as_ptr(),
            )
        } else {
            null_mut()
        };
        item.hIcon = if icon.is_null() {
            LoadIconW(null_mut(), IDI_APPLICATION)
        } else {
            icon
        };
        if Shell_NotifyIconW(NIM_MODIFY, &item) == 0 {
            Shell_NotifyIconW(NIM_ADD, &item);
        }
        if !icon.is_null() {
            DestroyIcon(icon);
        }
    }
}
pub fn keys(h: HWND) {
    static REGISTERED: AtomicU64 = AtomicU64::new(0);
    for (id, key) in [(1, VK_OEM_5), (2, VK_OEM_6)] {
        if REGISTERED.load(Ordering::Relaxed) & (1 << id) == 0
            && unsafe { RegisterHotKey(h, id, MOD_CONTROL | MOD_NOREPEAT, key as u32) } != 0
        {
            REGISTERED.fetch_or(1 << id, Ordering::Relaxed);
        }
    }
}
pub fn menu(h: HWND, s: &V, v: &V) -> u32 {
    unsafe {
        let m = CreatePopupMenu();
        let add = |menu: HMENU, id: usize, text: &str, check: bool| {
            AppendMenuW(
                menu,
                if check { MF_CHECKED } else { MF_STRING },
                id,
                wide(text).as_ptr(),
            );
        };
        let sub = |label: &str| {
            let p = CreatePopupMenu();
            AppendMenuW(m, MF_POPUP, p as usize, wide(label).as_ptr());
            p
        };
        let sep = || {
            AppendMenuW(m, MF_SEPARATOR, 0, null_mut());
        };
        for (i, l) in [
            "Talk",
            "Today’s tasks",
            "My day",
            "Focus",
            "New task…",
            "New sticky note",
            "Sticky notes",
            "Bring notes to front",
        ]
        .iter()
        .enumerate()
        {
            if i == 4 {
                sep()
            }
            add(m, i + 1, l, false)
        }
        sep();
        add(m, 9, "Quiet until tomorrow", s["quietDay"] == v["today"]);
        add(m, 10, "Check in now", false);
        for (name, k, opts, start) in [
            ("Check-ups", "checkEvery", &CHECK[..], 100),
            ("Reminders", "remind", &REMIND[..], 200),
        ] {
            let p = sub(name);
            for &n in opts {
                add(
                    p,
                    start + n as usize,
                    &if n == 0 {
                        "Off".into()
                    } else {
                        format!("Every {n} minutes")
                    },
                    num(&s[k]) == n,
                )
            }
        }
        sep();
        add(m, 11, "3D Toads", s["toads3D"] != false);
        let p = sub("Choose a toad");
        for (i, n) in LABELS.iter().enumerate() {
            add(p, 20 + i, n, s["toad"] == NAMES[i])
        }
        let p = sub("Size");
        for (i, n) in ["Small", "Medium", "Large"].iter().enumerate() {
            add(p, 30 + i, n, s["size"] == ["s", "m", "l"][i])
        }
        add(m, 12, "Bring the toad back", false);
        sep();
        add(m, 13, "Open Catching Days", false);
        add(m, 14, "Start with Windows", yes(&s["startAtLogin"]));
        add(m, 15, "Quit the toad", false);
        let pt = cursor();
        SetForegroundWindow(h);
        let id = TrackPopupMenu(
            m,
            TPM_RETURNCMD | TPM_RIGHTBUTTON,
            pt.x,
            pt.y,
            0,
            h,
            null_mut(),
        );
        DestroyMenu(m);
        PostMessageW(h, WM_NULL, 0, 0);
        id as u32
    }
}
fn roaming() -> PathBuf {
    std::env::var_os("APPDATA").unwrap_or_default().into()
}
pub fn launch_info() {
    let dir = roaming().join("catching-days-desktop-toad");
    let _ = fs::create_dir_all(&dir);
    let _ = write(
        &dir.join("launch.json"),
        &json!({"exe":std::env::current_exe().unwrap(),"args":[]}),
    );
}
pub fn music() {
    if let Some(l) = read(&roaming().join("Music Buddies/launch.json")) {
        let exe = Path::new(st(&l["exe"]));
        if exe.is_absolute() && exe.is_file() {
            let _ = Command::new(exe)
                .args(arr(&l["args"]).iter().filter_map(V::as_str))
                .creation_flags(CREATE_NO_WINDOW)
                .spawn();
        }
    }
}
pub fn startup(on: bool) -> bool {
    unsafe {
        let mut h = null_mut();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            wide(r"Software\Microsoft\Windows\CurrentVersion\Run").as_ptr(),
            0,
            KEY_SET_VALUE,
            &mut h,
        ) != 0
        {
            return false;
        }
        let key = wide("days.catching.desktop-toad");
        let res = if on {
            let cmd = wide(&format!(
                "\"{}\"",
                std::env::current_exe().unwrap().display()
            ));
            RegSetValueExW(
                h,
                key.as_ptr(),
                0,
                REG_SZ,
                cmd.as_ptr().cast(),
                (cmd.len() * 2) as u32,
            )
        } else {
            RegDeleteValueW(h, key.as_ptr())
        };
        RegCloseKey(h);
        res == 0 || (!on && res == 2)
    }
}
pub fn open(dir: &Path, s: &V) {
    let port = int(&s["port"], 8765) as u16;
    let page = if st(&s["page"]).ends_with(".html") && dir.join(st(&s["page"])).is_file() {
        st(&s["page"])
    } else {
        "catching-days.html"
    };
    let mut target = dir.join(page).to_string_lossy().to_string();
    let bat = dir.join("Start Catching Days.bat");
    if std::net::TcpStream::connect_timeout(
        &([127, 0, 0, 1], port).into(),
        Duration::from_millis(200),
    )
    .is_ok()
    {
        let mut u = url::Url::parse(&format!("http://127.0.0.1:{port}/")).unwrap();
        u.set_path(page);
        target = u.to_string()
    } else if bat.exists() {
        target = bat.to_string_lossy().to_string()
    }
    unsafe {
        ShellExecuteW(
            null_mut(),
            wide("open").as_ptr(),
            wide(&target).as_ptr(),
            null_mut(),
            wide(&dir.to_string_lossy()).as_ptr(),
            SW_SHOWNORMAL,
        );
    }
}

pub fn choose_folder() -> Option<PathBuf> {
    use windows_sys::Win32::System::Com::*;
    unsafe {
        let com = CoInitializeEx(null_mut(), COINIT_APARTMENTTHREADED as u32);
        let title = wide("Choose the Catching Days folder containing focus-data.json");
        let mut info: BROWSEINFOW = zeroed();
        info.lpszTitle = title.as_ptr();
        info.ulFlags = BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE;
        let pid = SHBrowseForFolderW(&info);
        let mut buf = [0u16; 260];
        let ok = !pid.is_null() && SHGetPathFromIDListW(pid, buf.as_mut_ptr()) != 0;
        CoTaskMemFree(pid.cast());
        if com >= 0 {
            CoUninitialize();
        }
        if !ok {
            return None;
        }
        Some(PathBuf::from(String::from_utf16_lossy(
            &buf[..buf.iter().position(|&c| c == 0)?],
        )))
    }
}
