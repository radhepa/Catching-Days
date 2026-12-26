//! A small, alpha-composited sprite below the focus and StudyMon cards.
//! Only the sprite moves. No full-monitor RGBA buffers are allocated.
use super::*;
#[derive(Default)]
pub(super) struct Actor {
    window: isize,
    image: String,
    pixels: Vec<u8>,
    size: i32,
    arrival: i64,
}
impl Drop for Actor {
    fn drop(&mut self) {
        if self.window != 0 {
            unsafe {
                DestroyWindow(self.window as HWND);
            }
        }
    }
}
impl Ui {
    pub(super) unsafe fn position_stage(&mut self, page: &mut Page, d: i32) {
        let [left, top, sw, sh] = self.bounds;
        let width = px(page.w, d).min(sw);
        // The last image is the speaking toad. Keep it as an embedded fallback
        // on screens where there isn't enough room for a separate sprite.
        let Some(Item::Image(b, key)) = page.items.last() else {
            return;
        };
        let total = px(page.y, d).min(sh - 10);
        let n = px(b.2, d);
        let separate = px(page.y, d) < sh - 10;
        let mut height = total;
        let x = left + (sw - width) / 2;
        let mut y = top + (sh - total) / 2;
        if separate {
            if self.actor.window == 0 {
                self.actor.window = CreateWindowExW(
                    WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT,
                    wide("STATIC").as_ptr(),
                    null_mut(),
                    WS_POPUP,
                    0,
                    0,
                    n,
                    n,
                    null_mut(),
                    null_mut(),
                    GetModuleHandleW(null_mut()),
                    null_mut(),
                ) as isize;
            }
            let a = &mut self.actor;
            let actor = a.window as HWND;
            if !actor.is_null() {
                if a.image != *key || a.size != n {
                    a.image = key.clone();
                    a.size = n;
                    a.pixels = paint::raster(key, n, &self.profile).unwrap_or_default();
                }
                if !a.pixels.is_empty() {
                    let t = now();
                    let ritual = &self.init["ritual"];
                    let focus = self.kind == "stage";
                    let motion = self.v["settings"]["pondMotion"] != false;
                    if a.arrival == 0 && self.mode == "ask" && motion {
                        a.arrival = t
                    }
                    let returning = self.mode == "leaving" || self.mode == "back";
                    let card = page.y - b.2 - 3;
                    page.y = card;
                    page.items.pop();
                    page.hits.retain(|(_, id)| id != "hop");
                    height = px(card, d);
                    let total = height + n + px(7, d);
                    y = top + (sh - total) / 2;
                    let mut tx = left + (sw - n) / 2;
                    let mut ty = y + height + px(7, d);
                    if self.start > 0 && motion {
                        ty -= px(
                            (11. * (((t - self.start) as f64 / 1000.) * 4.).sin().abs()) as i32,
                            d,
                        )
                    }
                    if focus && motion && (returning || a.arrival > 0) {
                        let dest = if self.mode == "leaving" {
                            &ritual["to"]
                        } else {
                            &ritual["from"]
                        };
                        let dx = left
                            + px(num(&dest["x"]) as i32, d)
                            + (px(num(&dest["s"]) as i32, d) - n) / 2;
                        let dy =
                            top + px(num(&dest["y"]) as i32, d) + px(num(&dest["s"]) as i32, d) - n;
                        let frac = if returning {
                            (t - self.start) as f64
                                / if self.mode == "leaving" { 1150. } else { 530. }
                        } else {
                            1. - (t - a.arrival) as f64 / 640.
                        };
                        let u = frac.clamp(0., 1.);
                        let smooth = u * u * (3. - 2. * u);
                        tx += ((dx - tx) as f64 * smooth) as i32;
                        ty += ((dy - ty) as f64 * smooth - 55. * (std::f64::consts::PI * u).sin())
                            as i32;
                        if self.mode == "leaving" {
                            ty += (42. * (u * 18.).sin() * (1. - u)) as i32
                        }
                        if !returning && u == 0. {
                            a.arrival = -1;
                        }
                    }
                    let dc = CreateCompatibleDC(null_mut());
                    let mut bi: BITMAPINFO = zeroed();
                    bi.bmiHeader.biSize = 40;
                    bi.bmiHeader.biWidth = n;
                    bi.bmiHeader.biHeight = -n;
                    bi.bmiHeader.biPlanes = 1;
                    bi.bmiHeader.biBitCount = 32;
                    let mut bits = null_mut();
                    let bm = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
                    if !bits.is_null() {
                        std::ptr::copy_nonoverlapping(
                            a.pixels.as_ptr(),
                            bits.cast(),
                            a.pixels.len(),
                        );
                        let old = SelectObject(dc, bm);
                        let blend = BLENDFUNCTION {
                            BlendOp: 0,
                            BlendFlags: 0,
                            SourceConstantAlpha: if self.test { 0 } else { 255 },
                            AlphaFormat: 1,
                        };
                        UpdateLayeredWindow(
                            actor,
                            null_mut(),
                            &POINT { x: tx, y: ty },
                            &SIZE { cx: n, cy: n },
                            dc,
                            &POINT { x: 0, y: 0 },
                            0,
                            &blend,
                            ULW_ALPHA,
                        );
                        SelectObject(dc, old);
                        SetWindowPos(
                            actor,
                            HWND_TOPMOST,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOACTIVATE | SWP_NOSIZE | SWP_NOMOVE | SWP_SHOWWINDOW,
                        );
                    }
                    DeleteObject(bm);
                    DeleteDC(dc);
                    if returning {
                        ShowWindow(self.h, SW_HIDE);
                        if !self.dim.is_null() {
                            ShowWindow(self.dim, SW_HIDE);
                        }
                    }
                }
            }
        } else if self.actor.window != 0 {
            ShowWindow(self.actor.window as HWND, SW_HIDE);
        }
        let mut r = zeroed();
        GetWindowRect(self.h, &mut r);
        if r.bottom - r.top != height || r.right - r.left != width || r.left != x || r.top != y {
            SetWindowPos(self.h, HWND_TOPMOST, x, y, width, height, SWP_NOACTIVATE);
        }
    }
    pub(super) fn entering(&self) -> bool {
        self.actor.arrival > 0
    }
}
