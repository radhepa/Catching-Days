use super::*;
use resvg::{tiny_skia as sk, usvg};
pub const PAPER: u32 = 0xfbf8f2;
pub const SAND: u32 = 0xf1ebdf;
pub const INK: u32 = 0x1f2e2c;
pub const GREEN: u32 = 0x2f7a74;
pub const DARK: u32 = 0x0f3b41;
pub const DIM: u32 = 0x63716a;
pub const ORANGE: u32 = 0xec7a45;
pub const RED: u32 = 0xb0524a;
pub const LINE: u32 = 0xe4dccd;
pub const COLORS: [(&str, u32); 6] = [
    ("lilac", 0xddd0f2),
    ("mint", 0xcfeedb),
    ("sky", 0xd0e5f5),
    ("butter", 0xf7e9b5),
    ("peach", 0xf8d6c3),
    ("blush", 0xf4ccd8),
];
pub fn shade(key: &str) -> u32 {
    COLORS.iter().find(|x| x.0 == key).unwrap_or(&COLORS[1]).1
}
pub fn rgb(c: u32) -> u32 {
    c.swap_bytes() >> 8
}
pub fn px(x: i32, dpi: i32) -> i32 {
    (x * dpi + 48) / 96
}
pub fn font(size: i32, dpi: i32) -> HFONT {
    let name = if size >= 18 {
        "Georgia"
    } else if size < 0 {
        "Segoe UI Semibold"
    } else {
        "Segoe UI"
    };
    unsafe {
        CreateFontW(
            -px(size.abs(), dpi),
            0,
            0,
            0,
            if size < 0 { 600 } else { 400 },
            0,
            0,
            0,
            1,
            0,
            0,
            5,
            0,
            wide(name).as_ptr(),
        )
    }
}
#[derive(Clone, Copy)]
pub struct Box2(pub i32, pub i32, pub i32, pub i32);
impl Box2 {
    pub fn inside(&self, x: i32, y: i32) -> bool {
        x >= self.0 && y >= self.1 && x < self.0 + self.2 && y < self.1 + self.3
    }
    pub fn physical(&self, d: i32) -> RECT {
        RECT {
            left: px(self.0, d),
            top: px(self.1, d),
            right: px(self.0 + self.2, d),
            bottom: px(self.1 + self.3, d),
        }
    }
}
pub enum Item {
    Fill(Box2, u32, i32),
    Text(Box2, String, i32, u32, u32),
    Image(Box2, String),
    Wheel(Box2, V, f64),
}
pub struct Page {
    pub items: Vec<Item>,
    pub hits: Vec<(Box2, String)>,
    pub inputs: Vec<(Box2, String, String, bool)>,
    pub y: i32,
    pub w: i32,
    pub hover: String,
    pub base: u32,
}
impl Page {
    pub fn new(w: i32, hover: &str, base: u32) -> Self {
        Self {
            items: vec![],
            hits: vec![],
            inputs: vec![],
            y: 0,
            w,
            hover: hover.into(),
            base,
        }
    }
    pub fn fill(&mut self, b: Box2, c: u32, r: i32) {
        self.items.push(Item::Fill(b, c, r))
    }
    pub fn text(&mut self, b: Box2, t: &str, size: i32, c: u32) {
        self.items.push(Item::Text(
            b,
            t.into(),
            size,
            c,
            DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS,
        ))
    }
    pub fn mid(&mut self, b: Box2, t: &str, size: i32, c: u32) {
        self.items.push(Item::Text(
            b,
            t.into(),
            size,
            c,
            DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS,
        ))
    }
    pub fn wrap(&mut self, t: &str, size: i32, c: u32, min: i32) {
        let w = self.w - 32;
        let h = unsafe {
            let dc = GetDC(null_mut());
            let f = font(size, 96);
            let old = SelectObject(dc, f);
            let mut r: RECT = zeroed();
            r.right = w - 6;
            DrawTextW(
                dc,
                wide(t).as_ptr(),
                -1,
                &mut r,
                DT_WORDBREAK | DT_CALCRECT | DT_NOPREFIX | DT_EDITCONTROL,
            );
            SelectObject(dc, old);
            DeleteObject(f);
            ReleaseDC(null_mut(), dc);
            min.max(r.bottom + 6)
        };
        self.items.push(Item::Text(
            Box2(16, self.y, w, h),
            t.into(),
            size,
            c,
            DT_WORDBREAK | DT_EDITCONTROL | DT_END_ELLIPSIS,
        ));
        self.y += h;
    }
    pub fn image(&mut self, b: Box2, key: &str) {
        self.items.push(Item::Image(b, key.into()))
    }
    pub fn hit(&mut self, b: Box2, id: &str) {
        self.hits.push((b, id.into()))
    }
    pub fn btn(&mut self, b: Box2, id: &str, label: &str, on: bool) {
        let hot = self.hover == id;
        self.fill(
            b,
            if on {
                if hot {
                    GREEN
                } else {
                    DARK
                }
            } else if hot {
                LINE
            } else {
                SAND
            },
            11,
        );
        self.mid(
            Box2(b.0 + 2, b.1, b.2 - 4, b.3),
            label,
            if b.2 < 70 { -12 } else { -13 },
            if on { PAPER } else { INK },
        );
        self.hit(b, id)
    }
    pub fn row(&mut self, opts: &[(&str, &str)], on: &str) {
        let n = opts.len() as i32;
        if n == 0 {
            return;
        }
        for (i, (id, label)) in opts.iter().enumerate() {
            let a = i as i32 * (self.w - 20) / n;
            let b = (i as i32 + 1) * (self.w - 20) / n;
            self.btn(Box2(12 + a, self.y, b - a - 4, 33), id, label, *id == on)
        }
        self.y += 40
    }
    pub fn sec(&mut self, title: &str, meta: &str) {
        self.y += 4;
        self.text(Box2(15, self.y, self.w / 2, 28), title, -14, INK);
        self.items.push(Item::Text(
            Box2(self.w / 2 - 5, self.y, self.w / 2 - 10, 28),
            meta.into(),
            12,
            DIM,
            DT_RIGHT | DT_VCENTER | DT_SINGLELINE | DT_END_ELLIPSIS,
        ));
        self.y += 31
    }
    pub fn field(&mut self, key: &str, cue: &str, h: i32) {
        let b = Box2(12, self.y, self.w - 24, h);
        self.fill(b, LINE, 12);
        self.fill(Box2(13, self.y + 1, b.2 - 2, h - 2), 0xffffff, 11);
        self.inputs.push((
            Box2(22, self.y + 8, b.2 - 20, h - 15),
            key.into(),
            cue.into(),
            h > 40,
        ));
        self.y += h + 7;
    }
    pub fn meter(&mut self, r: f64) {
        self.fill(Box2(14, self.y, self.w - 28, 5), LINE, 3);
        self.fill(
            Box2(
                14,
                self.y,
                ((self.w - 28) as f64 * r.clamp(0., 1.)) as i32,
                5,
            ),
            GREEN,
            3,
        );
        self.y += 13
    }
    pub fn palette(&mut self, active: &str) {
        for (i, (key, c)) in COLORS.iter().enumerate() {
            let b = Box2(14 + i as i32 * 32, self.y, 25, 25);
            self.fill(b, *c, 13);
            if active == *key {
                self.mid(b, "✓", -13, DARK)
            }
            self.hit(b, &format!("color:{key}"))
        }
        self.y += 32
    }
}
pub struct Frame {
    pub capture: Option<String>,
    pub page: Page,
    pub dpi: i32,
    pub scroll: i32,
    pub offset: i32,
    pub profile: PathBuf,
    cache: HashMap<(String, i32), Vec<u8>>,
}
impl Frame {
    pub fn new(profile: &Path) -> Self {
        Self {
            capture: None,
            page: Page::new(340, "", PAPER),
            dpi: 96,
            scroll: 0,
            offset: 0,
            profile: profile.into(),
            cache: HashMap::new(),
        }
    }
    pub unsafe fn paint(&mut self, h: HWND) {
        let mut ps: PAINTSTRUCT = zeroed();
        let target = BeginPaint(h, &mut ps);
        let mut r: RECT = zeroed();
        GetClientRect(h, &mut r);
        let dc = CreateCompatibleDC(target);
        let bmp = CreateCompatibleBitmap(target, r.right, r.bottom);
        let original = SelectObject(dc, bmp);
        SetBkMode(dc, TRANSPARENT as i32);
        let bg = CreateSolidBrush(rgb(self.page.base));
        FillRect(dc, &r, bg);
        DeleteObject(bg);
        let d = self.dpi;
        SetViewportOrgEx(dc, px(self.offset, d), -px(self.scroll, d), null_mut());
        for item in &self.page.items {
            let b = match item {
                Item::Fill(b, ..) | Item::Text(b, ..) | Item::Image(b, ..) | Item::Wheel(b, ..) => {
                    b
                }
            };
            if b.1 + b.3 < self.scroll || px(b.1 - self.scroll, d) > r.bottom {
                continue;
            }
            let mut a = b.physical(d);
            match item {
                Item::Fill(_, c, radius) => {
                    let pen = SelectObject(dc, GetStockObject(NULL_PEN));
                    let brush = CreateSolidBrush(rgb(*c));
                    let old = SelectObject(dc, brush);
                    let k = px(radius * 2, d);
                    RoundRect(dc, a.left, a.top, a.right + 1, a.bottom + 1, k, k);
                    SelectObject(dc, old);
                    SelectObject(dc, pen);
                    DeleteObject(brush);
                }
                Item::Text(_, t, size, c, flags) => {
                    let f = font(*size, d);
                    let old = SelectObject(dc, f);
                    SetTextColor(dc, rgb(*c));
                    DrawTextW(dc, wide(t).as_ptr(), -1, &mut a, *flags | DT_NOPREFIX);
                    SelectObject(dc, old);
                    DeleteObject(f);
                }
                Item::Image(_, name) => {
                    let n = a.right - a.left;
                    if self.cache.len() > 52 {
                        self.cache.clear()
                    }
                    let data = self
                        .cache
                        .entry((name.clone(), n))
                        .or_insert_with(|| raster(name, n, &self.profile).unwrap_or_default());
                    if data.is_empty() {
                        continue;
                    }
                    let mut bi: BITMAPINFO = zeroed();
                    bi.bmiHeader.biSize = 40;
                    bi.bmiHeader.biWidth = n;
                    bi.bmiHeader.biHeight = -n;
                    bi.bmiHeader.biPlanes = 1;
                    bi.bmiHeader.biBitCount = 32;
                    let mut bits = null_mut();
                    let im = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
                    if !bits.is_null() {
                        std::ptr::copy_nonoverlapping(data.as_ptr(), bits.cast(), data.len());
                        let src = CreateCompatibleDC(dc);
                        let old = SelectObject(src, im);
                        AlphaBlend(
                            dc,
                            a.left,
                            a.top,
                            n,
                            n,
                            src,
                            0,
                            0,
                            n,
                            n,
                            BLENDFUNCTION {
                                BlendOp: 0,
                                BlendFlags: 0,
                                SourceConstantAlpha: 255,
                                AlphaFormat: 1,
                            },
                        );
                        SelectObject(src, old);
                        DeleteDC(src);
                    }
                    DeleteObject(im);
                }
                Item::Wheel(_, slices, angle) => {
                    let total: f64 = arr(slices).iter().filter_map(|v| v["w"].as_f64()).sum();
                    let mut theta = *angle;
                    let x = (a.left + a.right) / 2;
                    let y = (a.top + a.bottom) / 2;
                    let rad = (a.right - a.left) as f64 / 2.;
                    let point = |t: f64| (x + (t.cos() * rad) as i32, y + (t.sin() * rad) as i32);
                    for s in arr(slices) {
                        let next = theta
                            + std::f64::consts::TAU * s["w"].as_f64().unwrap_or(1.) / total.max(1.);
                        let c = match st(&s["k"]) {
                            "xp" => GREEN,
                            "egg" => 0xf5cc68,
                            "wild" => ORANGE,
                            "respin" => 0xb19adc,
                            _ => 0x98c4c2,
                        };
                        let brush = CreateSolidBrush(rgb(c));
                        let old = SelectObject(dc, brush);
                        let pen = SelectObject(dc, GetStockObject(WHITE_PEN));
                        let (x1, y1) = point(next);
                        let (x2, y2) = point(theta);
                        Pie(dc, a.left, a.top, a.right, a.bottom, x1, y1, x2, y2);
                        SelectObject(dc, old);
                        SelectObject(dc, pen);
                        DeleteObject(brush);
                        theta = next
                    }
                }
            }
        }
        SetViewportOrgEx(dc, 0, 0, null_mut());
        BitBlt(target, 0, 0, r.right, r.bottom, dc, 0, 0, SRCCOPY);
        SelectObject(dc, original);
        if let Some(name) = self.capture.take() {
            let mut bi: BITMAPINFO = zeroed();
            bi.bmiHeader.biSize = 40;
            bi.bmiHeader.biWidth = r.right;
            bi.bmiHeader.biHeight = -r.bottom;
            bi.bmiHeader.biPlanes = 1;
            bi.bmiHeader.biBitCount = 32;
            let mut buf = vec![0; (r.right * r.bottom * 4) as usize];
            if GetDIBits(
                dc,
                bmp,
                0,
                r.bottom as u32,
                buf.as_mut_ptr().cast(),
                &mut bi,
                DIB_RGB_COLORS,
            ) > 0
            {
                for b in buf.chunks_exact_mut(4) {
                    b.swap(0, 2);
                    b[3] = 255
                }
                if let Ok(out) = fs::File::create(self.profile.join(format!("{name}.png"))) {
                    let mut enc = png::Encoder::new(out, r.right as u32, r.bottom as u32);
                    enc.set_color(png::ColorType::Rgba);
                    if let Ok(mut w) = enc.write_header() {
                        let _ = w.write_image_data(&buf);
                    }
                }
            }
        }
        DeleteObject(bmp);
        DeleteDC(dc);
        EndPaint(h, &ps);
    }
}
pub(super) fn raster(key: &str, n: i32, profile: &Path) -> Option<Vec<u8>> {
    if !(1..=1024).contains(&n) {
        return None;
    }
    let n = n as u32;
    let mut p = sk::Pixmap::new(n, n)?;
    if let Some(file) = key.strip_prefix("/sprites/") {
        if file.contains(['/', '\\', ':']) || !file.ends_with(".png") {
            return None;
        }
        let mut dec = png::Decoder::new(std::io::BufReader::new(
            fs::File::open(profile.join("studymon-sprites").join(file)).ok()?,
        ));
        dec.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
        let mut reader = dec.read_info().ok()?;
        if reader.output_buffer_size() > 4194304 {
            return None;
        }
        let mut buf = vec![0; reader.output_buffer_size()];
        let info = reader.next_frame(&mut buf).ok()?;
        let channels = info.color_type.samples();
        if channels < 3 {
            return None;
        }
        for y in 0..n {
            for x in 0..n {
                let i =
                    ((y * info.height / n) * info.width + x * info.width / n) as usize * channels;
                let a = if channels == 4 { buf[i + 3] } else { 255 };
                p.pixels_mut()[(y * n + x) as usize] =
                    sk::ColorU8::from_rgba(buf[i], buf[i + 1], buf[i + 2], a).premultiply()
            }
        }
    } else {
        let (name, face) = key.split_once(':').unwrap_or((key, "neutral"));
        if !NAMES.contains(&name) {
            return None;
        }
        let art = read(&root().join(format!("native/flat/{name}.json")))?;
        let svg = art["faces"][face]["svg"]
            .as_str()
            .or_else(|| art["faces"]["neutral"]["svg"].as_str())?;
        let tree = usvg::Tree::from_str(svg, &usvg::Options::default()).ok()?;
        let size = n as f32;
        let k = size / tree.size().width();
        let portrait = face == "portrait";
        let factor = if !portrait {
            1.
        } else {
            match name {
                "hasu" => 1.62,
                "ame" | "tabi" => 1.29,
                "sumi" | "hotaru" => 1.48,
                _ => 1.21,
            }
        };
        let dx = (1. - factor) * size / 2.;
        let shift = if name == "hasu" { -0.075 } else { -0.05 };
        let dy = dx - shift * size;
        resvg::render(
            &tree,
            sk::Transform::from_row(k * factor, 0., 0., k * factor, dx, dy),
            &mut p.as_mut(),
        );
        if portrait {
            for (i, px) in p.pixels_mut().iter_mut().enumerate() {
                let x = (i % n as usize) as f32 + 0.5 - size / 2.;
                let y = (i / n as usize) as f32 + 0.5 - size / 2.;
                if x * x + y * y > size * size / 4. {
                    *px = sk::PremultipliedColorU8::TRANSPARENT;
                }
            }
        }
    }
    let mut data = p.take();
    for pixel in data.chunks_exact_mut(4) {
        pixel.swap(0, 2)
    }
    Some(data)
}
