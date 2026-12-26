//! Small orthographic depth renderer for the plug-in's packed meshes.
//! Coordinates, lighting and animation pivots match plugins/3d-toads/hasu.js.
use super::{sk, HashMap, Value};
use std::f32::consts::PI;
type V = [f32; 3];
type Point = [f32; 4];
type Palette = [u32; 256];
#[derive(Clone, Copy, PartialEq)]
enum Group {
    Body,
    Perch,
    Flag,
    Gaze,
    Left,
    Right,
    Throat,
    Parasol,
    Glint,
    Swing,
    Float,
    Rock,
    Grip,
}
use Group::*;
struct Mesh {
    g: Group,
    xyz: Vec<V>,
    normals: Vec<V>,
    indices: Vec<u16>,
    palette: usize,
}
struct Pose {
    parts: Vec<usize>,
    lids: [f32; 2],
    gaze: Option<[f32; 2]>,
    puff: f32,
    pose: String,
}
// Reuse only a neutral idle cycle. The key includes the final screen transform
// so a resize, edge peek or DPI change cannot bring back an old placement.
// Run lengths include the transparent hit area. No lossy color conversion.
#[derive(Default)]
struct IdleCache {
    key: Option<(sk::Transform, u32, u32, u32)>,
    slots: HashMap<u8, (Box<[sk::PremultipliedColorU8]>, Box<[u16]>)>,
    bytes: usize,
}
impl IdleCache {
    fn restore(&mut self, i: u8, pix: &mut sk::Pixmap, base: sk::Transform, size: f32) -> bool {
        let key = Some((base, pix.width(), pix.height(), size.to_bits()));
        if self.key != key {
            *self = Self {
                key,
                ..Default::default()
            };
        }
        let Some((colors, runs)) = self.slots.get(&i) else {
            return false;
        };
        let dst = pix.pixels_mut();
        let mut pos = 0;
        for (&c, &len) in colors.iter().zip(runs.iter()) {
            let end = pos + len as usize;
            dst[pos..end].fill(c);
            pos = end;
        }
        true
    }
    fn save(&mut self, i: u8, pix: &sk::Pixmap) {
        let mut colors = Vec::new();
        let mut runs = Vec::new();
        let mut last = pix.pixels()[0];
        let mut count = 0u16;
        for &c in pix.pixels() {
            if c != last || count == u16::MAX {
                colors.push(last);
                runs.push(count);
                last = c;
                count = 0;
            }
            count += 1;
        }
        colors.push(last);
        runs.push(count);
        let cost = colors.len() * 6;
        if cost + self.bytes <= 4 * 1024 * 1024 {
            self.bytes += cost;
            self.slots
                .insert(i, (colors.into_boxed_slice(), runs.into_boxed_slice()));
        }
    }
}
// Quantize to 30 ordinary frames per cycle plus a quick eyelid close and open.
pub fn phase(t: f32) -> (u8, f32) {
    let v = t % 5.22;
    if (4.62..4.98).contains(&v) {
        let i = ((v - 4.62) / 0.045).round() as u8;
        (30 + i, 4.62 + 0.045 * i as f32)
    } else {
        let i = ((v / 0.174).round() as u8) % 30;
        (i, i as f32 * 0.174)
    }
}
pub struct Model {
    idle: IdleCache,
    poses: HashMap<String, Pose>,
    meshes: Vec<Mesh>,
    shore: Vec<usize>,
    boat: Vec<usize>,
    sx: f32,
    sy: f32,
    palettes: Vec<Palette>,
    points: Vec<Point>,
    depth: Vec<f32>,
    image: sk::Pixmap,
}
pub struct Frame<'a> {
    pub face: &'a str,
    pub t: f32,
    pub look: [f32; 2],
    pub hover: bool,
    pub hop: f32,
    pub talk: bool,
    pub boat: bool,
    pub progress: f32,
    pub paused: bool,
    pub cache: bool,
}
fn palette(c: u32) -> Palette {
    std::array::from_fn(|i| {
        let x = i as f32 / 255.;
        let h = if x < 0.26 {
            0.56
        } else if x < 0.45 {
            0.74
        } else if x < 0.66 {
            0.89
        } else if x < 0.91 {
            0.98
        } else {
            1.06
        };
        let v = h * 0.84 + x * 0.26;
        let shine = (x - 0.94).max(0.) * 660.;
        let channel = |shift: u32, gloss: f32, rim: f32| {
            (((c >> shift) & 255) as f32 * v + shine * gloss + rim * (1. - x)) as u8
        };
        u32::from_le_bytes([
            channel(16, 1., 9.),
            channel(8, 0.98, 0.),
            channel(0, 0.8, 16.),
            255,
        ])
    })
}
fn number(v: &Value) -> Option<f32> {
    v.as_f64().map(|x| x as f32)
}
fn indices(v: &Value, n: usize) -> Option<Vec<usize>> {
    v.as_array()?
        .iter()
        .map(|i| ((i.as_u64()? as usize) < n).then_some(i.as_u64()? as usize))
        .collect()
}
fn vectors(bytes: &mut &[u8], n: usize) -> Option<Vec<V>> {
    let (head, rest) = bytes.split_at_checked(n * 12)?;
    *bytes = rest;
    head.chunks_exact(12)
        .map(|b| {
            let get = |i| f32::from_le_bytes(b[i..i + 4].try_into().unwrap());
            let p = [get(0), get(4), get(8)];
            p.iter()
                .all(|v| v.is_finite() && v.abs() < 1000.)
                .then_some(p)
        })
        .collect()
}
impl Model {
    pub fn load(path: &str) -> Option<Self> {
        let data = std::fs::read(path).ok()?;
        let split = data.iter().position(|&b| b == b'\n')?;
        let m: Value = serde_json::from_slice(&data[..split]).ok()?;
        if m["version"] != 1 {
            return None;
        }
        let mut buf = &data[split + 1..];
        let mut meshes = vec![];
        let mut colors = HashMap::new();
        let mut palettes = vec![];
        let mut largest = 0;
        for a in m["meshes"].as_array()? {
            let g = match a[0].as_str()? {
                "body" => Body,
                "perch" => Perch,
                "flag" => Flag,
                "gaze" => Gaze,
                "lidL" => Left,
                "lidR" => Right,
                "throat" => Throat,
                "parasol" => Parasol,
                "glint" => Glint,
                "swing" => Swing,
                "float" => Float,
                "rock" => Rock,
                "grip" => Grip,
                _ => return None,
            };
            let col = a[1].as_u64()? as u32;
            let pal = *colors.entry(col).or_insert_with(|| {
                palettes.push(palette(col));
                palettes.len() - 1
            });
            let n = usize::try_from(a[2].as_u64()?).ok()?;
            let count = usize::try_from(a[3].as_u64()?).ok()?;
            if n > 65535 || count > 200000 || count % 3 != 0 {
                return None;
            }
            largest = largest.max(n);
            let xyz = vectors(&mut buf, n)?;
            let normals = if a[4].as_bool()? {
                vectors(&mut buf, n)?
            } else {
                vec![]
            };
            let (head, rest) = buf.split_at_checked(count * 2)?;
            buf = rest;
            let indices: Vec<_> = head
                .chunks_exact(2)
                .map(|p| u16::from_le_bytes([p[0], p[1]]))
                .collect();
            if indices.iter().any(|&i| i as usize >= n) {
                return None;
            }
            meshes.push(Mesh {
                g,
                xyz,
                normals,
                indices,
                palette: pal,
            });
        }
        let mut poses = HashMap::new();
        for (key, f) in m["poses"].as_object()? {
            let lid = |i: usize| {
                number(&f["lids"][i])
                    .map(|v| 0.16 + (1. - v) * 1.16)
                    .unwrap_or(-2.)
            };
            let gaze = number(&f["gaze"][0]).map(|x| [x, number(&f["gaze"][1]).unwrap_or(0.)]);
            poses.insert(
                key.clone(),
                Pose {
                    parts: indices(&f["parts"], meshes.len())?,
                    lids: [lid(0), lid(1)],
                    gaze,
                    puff: number(&f["puff"]).unwrap_or(1.),
                    pose: f["pose"].as_str().unwrap_or("").into(),
                },
            );
        }
        if !poses.contains_key("neutral") || !buf.is_empty() {
            return None;
        }
        Some(Model {
            shore: indices(&m["shore"], meshes.len())?,
            boat: indices(&m["boat"], meshes.len())?,
            sx: number(&m["scale"][0])?,
            sy: number(&m["scale"][1])?,
            poses,
            idle: IdleCache::default(),
            meshes,
            palettes,
            points: vec![[0.; 4]; largest],
            depth: vec![],
            image: sk::Pixmap::new(1, 1)?,
        })
    }
    pub fn eye(&self) -> [f32; 2] {
        let center = 0.5 - (56. * self.sy - 47. - 3.) / 144.;
        [center - 0.08, center + 0.08]
    }
    pub fn draw(
        &mut self,
        target: &mut sk::Pixmap,
        base: sk::Transform,
        size: f32,
        dpi: f32,
        f: Frame,
    ) {
        let Frame {
            face,
            t,
            look,
            hover,
            hop,
            talk,
            boat,
            progress,
            paused,
            cache,
        } = f;
        let (slot, frame_time) = phase(t);
        if cache && self.idle.restore(slot, target, base, size) {
            return;
        }
        let t = if cache { frame_time } else { t };
        let cycle = t * std::f32::consts::TAU / 5.22;
        let pose = self.poses.get(face).unwrap_or(&self.poses["neutral"]);
        // Two samples per axis at normal desktop sizes. Reuse the same buffers until a resize.
        let n = (size * dpi.max(2.)).round().clamp(128., 480.) as usize;
        if self.image.width() != n as u32 {
            self.image = sk::Pixmap::new(n as u32, n as u32).unwrap();
            self.depth.resize(n * n, 0.);
        }
        self.depth.fill(-1e5);
        // Pixmap owns an aligned Vec<PremultipliedColorU8>. Only transparent or opaque
        // little-endian RGBA is stored here, with exclusive access until compositing.
        let (_, pixels, _) = unsafe { self.image.data_mut().align_to_mut::<u32>() };
        if pixels.len() != n * n {
            return;
        }
        pixels.fill(0);
        let wave = if boat { (t * 2.6).sin() } else { 0. };
        let s = n as f32 / if boat { 178. } else { 144. };
        let half = n as f32 * 0.5;
        let (sy, cy) =
            (-0.14 + 0.065 * cycle.sin() + if hover { 0.12 + look[0] * 0.19 } else { 0. })
                .sin_cos();
        let [gx, gy] = pose.gaze.unwrap_or_else(|| {
            if hover {
                [look[0] * 2.4, look[1] * 1.6]
            } else {
                [1.45 * cycle.sin(), 0.45 * cycle.cos()]
            }
        });
        let (st, ct) = (wave * 0.035 + if pose.pose == "tilt" { 0.1 } else { 0. }).sin_cos();
        let jumping = hop > 0. && hop < 1.;
        let lift = if jumping {
            ((hop - 0.12) * PI * 1.55).sin().max(0.) * 10.
        } else {
            0.
        };
        let squeeze = if jumping {
            -0.1 * (-(hop - 0.1).powi(2) * 300.).exp()
                - 0.08 * (-(hop - 0.775).powi(2) * 250.).exp()
        } else {
            0.
        };
        let blink = (1. - ((t % 5.22) - 4.8).abs() * 6.).max(0.);
        let ys = self.sy * (1. + squeeze + 0.012 * cycle.sin());
        let xs = self.sx * (1. - squeeze * 0.5);
        let dy = lift
            + if pose.pose == "chuckle" {
                2. * (t * 9.).sin().abs()
            } else {
                0.
            };
        let stretch = match pose.pose.as_str() {
            "slump" => 0.94,
            "nod" => 1. + 0.02 * (t * 4.).sin(),
            _ => 1.,
        };
        let puff = if talk {
            0.22 * (t * 18.).sin()
        } else {
            0.06 * (cycle * 2.).sin()
        } + lift * 0.025;
        let perch = if boat { &self.boat } else { &self.shore };
        for &id in perch.iter().chain(&pose.parts) {
            let mesh = &self.meshes[id];
            let g = mesh.g;
            let moving = g != Perch && g != Flag;
            let smooth = !mesh.normals.is_empty();
            let angle = match g {
                Left | Right => (pose.lids[(g == Right) as usize] + if hover { 0.36 } else { 0. }
                    - 1.64 * blink)
                    .max(-1.54),
                Parasol | Glint => 0.032 * cycle.sin(),
                _ => 0.,
            };
            let (sa, ca) = angle.sin_cos();
            for (i, &[mut x, mut y, mut z]) in mesh.xyz.iter().enumerate() {
                let mut light = 0.;
                if smooth {
                    let [a, b, c] = mesh.normals[i];
                    let u = a * cy + c * sy;
                    let w = c * cy - a * sy;
                    let rim = if w < 0.24 && b > -0.38 && u < 0.28 {
                        50.
                    } else {
                        0.
                    };
                    let shade = if g != Body {
                        0.
                    } else if y < 8. {
                        25. * (1. - y / 8.)
                    } else if y < 32. && x.abs() < 26. && z < 28. {
                        (21. - (y - 23.).abs() * 2.).max(0.)
                    } else if y > 48. && z < 22. {
                        (15. - (x + 9.).abs() * 0.36).max(0.)
                    } else {
                        0.
                    };
                    light = (109. + 140. * (-0.42 * u + 0.76 * b + 0.48 * w) + rim - shade)
                        .clamp(0., 255.);
                }
                match g {
                    Left | Right => {
                        let (a, b) = (y - 56., z - 20.);
                        y = 56. + a * ca + b * sa;
                        z = 20. + b * ca - a * sa
                    }
                    Gaze => {
                        x += gx;
                        y -= gy
                    }
                    Throat => {
                        y = 27. + (y - 27.) * (1. + puff) * pose.puff;
                        z += puff * 6.
                    }
                    Parasol | Glint => {
                        let (a, b) = (x + 40., y - 5.);
                        x = -40. + a * ca - b * sa;
                        y = 5. + b * ca + a * sa;
                        if g == Glint {
                            z += (cycle * 2.).sin() * 0.9
                        }
                    }
                    Flag => z += (t * 5. + x * 0.2).sin() * 2.,
                    Swing => {
                        let a = 0.055 * (cycle * 2.).sin();
                        y += a * (x + 34.);
                        x -= a * (y - 12.)
                    }
                    Float => {
                        y += 1.8 * (cycle * 2. + x).sin();
                        x += (cycle * 2. + y).sin()
                    }
                    Rock => y += (cycle * 2.).sin() * x * 0.065,
                    _ => {}
                }
                if moving {
                    x *= xs;
                    y = (y * ys + dy) * stretch
                }
                let (u, v, w) = (
                    x * cy + z * sy,
                    y - if boat { 39. } else { 47. },
                    z * cy - x * sy,
                );
                self.points[i] = [
                    half + s * (u * ct - v * st - if boat { 3. } else { 0. }),
                    half - s * ((v * ct + u * st) * 0.99 - w * 0.14 + wave * 1.55),
                    s * (w * 0.99 + v * 0.14),
                    light,
                ];
            }
            for tri in mesh.indices.chunks_exact(3) {
                triangle(
                    n,
                    &mut self.depth,
                    pixels,
                    &self.palettes[mesh.palette],
                    smooth,
                    self.points[tri[0] as usize],
                    self.points[tri[1] as usize],
                    self.points[tri[2] as usize],
                );
            }
        }
        let edge = ((s * 1.62).round() as usize).max(1);
        let row = edge * n;
        let depth = &self.depth;
        for i in row + edge..n * n - row - edge {
            let z = depth[i];
            let near = depth[i - edge]
                .max(depth[i + edge])
                .max(depth[i - row])
                .max(depth[i + row]);
            if near - z > 10. * s {
                pixels[i] = 0xff19141c
            } else if near - z > 8. * s {
                pixels[i] = 0xff382539
            }
        }
        if boat {
            water(&mut self.image, t, paused, progress)
        }
        let scale = size / n as f32;
        target.draw_pixmap(
            0,
            0,
            self.image.as_ref(),
            &sk::PixmapPaint {
                quality: sk::FilterQuality::Bilinear,
                ..Default::default()
            },
            base.pre_scale(scale, scale),
            None,
        );
        if cache {
            self.idle.save(slot, target);
        }
    }
}
fn triangle(
    n: usize,
    depth: &mut [f32],
    pix: &mut [u32],
    pal: &Palette,
    smooth: bool,
    [x, y, z, l]: Point,
    p: Point,
    q: Point,
) {
    let (a, b, c, d, e, f) = (p[0] - x, p[1] - y, p[2] - z, q[0] - x, q[1] - y, q[2] - z);
    let det = a * e - b * d;
    // The parametric ellipsoids are wound clockwise in screen space on their visible side.
    if det.abs() < 0.002 || (smooth && det < 0.) {
        return;
    }
    let x0 = x.min(p[0]).min(q[0]).ceil().max(0.);
    let x1 = x.max(p[0]).max(q[0]).floor().min(n as f32 - 1.);
    let y0 = y.min(p[1]).min(q[1]).ceil().max(0.);
    let y1 = y.max(p[1]).max(q[1]).floor().min(n as f32 - 1.);
    if x0 > x1 || y0 > y1 {
        return;
    }
    let (l0, l1, l2) = if smooth {
        (l, p[3] - l, q[3] - l)
    } else {
        let nx = (b * f - c * e) / det;
        let ny = (c * d - a * f) / det;
        (
            110. + 136. * (-0.44 * nx - 0.72 * ny + 0.54) / (nx * nx + ny * ny + 1.).sqrt(),
            0.,
            0.,
        )
    };
    let du = e / det;
    let dw = -b / det;
    for yy in y0 as usize..=y1 as usize {
        let mut u = ((x0 - x) * e - (yy as f32 - y) * d) / det;
        let mut w = ((yy as f32 - y) * a - (x0 - x) * b) / det;
        for idx in n * yy + x0 as usize..=n * yy + x1 as usize {
            if u >= -0.0001 && w >= -0.0001 && u + w <= 1.0001 {
                let zz = z + c * u + f * w;
                if zz > depth[idx] {
                    depth[idx] = zz;
                    pix[idx] = pal[(l0 + u * l1 + w * l2) as u8 as usize]
                }
            }
            u += du;
            w += dw;
        }
    }
}
fn water(img: &mut sk::Pixmap, t: f32, paused: bool, progress: f32) {
    let n = img.width() as f32;
    let mut paint = sk::Paint::default();
    let mut stroke = sk::Stroke {
        line_cap: sk::LineCap::Round,
        width: n * 0.011,
        ..Default::default()
    };
    for i in 0..4 {
        let a = if paused {
            0.
        } else {
            (t * 0.63 + i as f32 * 0.25).fract()
        };
        let y = n * (0.858 + 0.02 * i as f32);
        let mut path = sk::PathBuilder::new();
        for j in 0..=24 {
            let (v, u) = (PI * j as f32 / 24.).sin_cos();
            let x = n * (0.49 + (0.30 + 0.14 * a) * u);
            if j == 0 {
                path.move_to(x, y)
            } else {
                path.line_to(x, y + n * (0.028 + 0.024 * a) * v)
            }
        }
        paint.set_color_rgba8(
            190,
            247,
            236,
            if paused { 82 } else { (199. * (1. - a)) as u8 },
        );
        img.stroke_path(
            &path.finish().unwrap(),
            &paint,
            &stroke,
            sk::Transform::identity(),
            None,
        );
    }
    stroke.width = n * 0.018;
    for (p, c) in [(1., [24, 72, 77]), (progress, [255, 207, 119])] {
        let mut path = sk::PathBuilder::new();
        path.move_to(n * 0.22, n * 0.935);
        path.line_to(n * (0.22 + 0.56 * p), n * 0.935);
        paint.set_color_rgba8(c[0], c[1], c[2], 255);
        if let Some(line) = path.finish() {
            img.stroke_path(&line, &paint, &stroke, sk::Transform::identity(), None)
        }
    }
}
