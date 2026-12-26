//! Local-only notification stream for desktop-pet-link.js. The app owns its save.
use super::*;
use std::{
    io::Read,
    net::{TcpListener, TcpStream},
    sync::{Arc, Mutex},
    time::Duration,
};
#[derive(Default)]
struct Client {
    id: String,
    v: i64,
    visible: bool,
    run: bool,
    socket: Option<TcpStream>,
}
#[derive(Default)]
struct State {
    clients: Vec<Client>,
    ops: String,
    toad: String,
}
#[derive(Default, Clone)]
pub struct Link {
    state: Arc<Mutex<State>>,
    pub port: u16,
}
fn allowed(s: &str) -> bool {
    if s.is_empty() {
        return true;
    }
    let Ok(u) = url::Url::parse(s) else {
        return false;
    };
    matches!(u.scheme(), "http" | "https")
        && matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
        && u.origin().ascii_serialization() == s
}
impl Link {
    pub fn start(tx: Tx) -> Self {
        let mut link = Self::default();
        let Some(l) = (8771..=8790).find_map(|p| TcpListener::bind(("127.0.0.1", p)).ok()) else {
            return link;
        };
        link.port = l.local_addr().unwrap().port();
        let shared = link.clone();
        std::thread::spawn(move || {
            for mut socket in l.incoming().flatten() {
                let _ = socket.set_read_timeout(Some(Duration::from_secs(2)));
                let _ = socket.set_write_timeout(Some(Duration::from_millis(100)));
                if shared.handle(&mut socket).unwrap_or(false) {
                    tx.post("link", json!({}));
                }
            }
        });
        link
    }
    fn handle(&self, s: &mut TcpStream) -> std::io::Result<bool> {
        let mut r = std::io::BufReader::new(s.try_clone()?.take(16384));
        let mut line = String::new();
        r.read_line(&mut line)?;
        let mut it = line.split_whitespace();
        let method = it.next().unwrap_or("");
        let Ok(u) = url::Url::parse(&format!("http://127.0.0.1{}", it.next().unwrap_or(""))) else {
            return Ok(false);
        };
        let mut origin = String::new();
        let mut len = 0;
        loop {
            let mut h = String::new();
            if r.read_line(&mut h)? == 0 {
                return Ok(false);
            }
            if h.trim().is_empty() {
                break;
            }
            if let Some((k, v)) = h.split_once(':') {
                match k.to_ascii_lowercase().as_str() {
                    "origin" => origin = v.trim().to_string(),
                    "content-length" => len = v.trim().parse().unwrap_or(0),
                    "host" => {
                        if !matches!(v.trim().split(':').next(), Some("127.0.0.1" | "localhost")) {
                            return Ok(false);
                        }
                    }
                    _ => {}
                }
            }
        }
        if !allowed(&origin) || len > 4096 {
            write!(s, "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")?;
            return Ok(false);
        }
        let cors = if origin.is_empty() {
            String::new()
        } else {
            format!("Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n")
        };
        let q = |k: &str| {
            u.query_pairs()
                .find(|(key, _)| key == k)
                .map(|(_, v)| v.to_string())
                .unwrap_or_default()
        };
        let id = q("id");
        match (method,u.path()){
 ("GET","/events")=>{
 let mut state=self.state.lock().unwrap();
 if state.clients.len()>=24{return Ok(false)}
 write!(s,"HTTP/1.1 200 OK\r\n{cors}Cache-Control: no-store\r\nContent-Type: text/event-stream\r\nConnection: keep-alive\r\n\r\nretry: 15000\n\n{}",state.ops)?;
 state.clients.push(Client{id,v:q("v").parse().unwrap_or(1),socket:Some(s.try_clone()?),..Default::default()});return Ok(true)
 },
 ("POST","/presence")=>{
 let mut body=vec![0;len];r.read_exact(&mut body)?;
 if let Ok(v)=serde_json::from_slice::<V>(&body){for c in &mut self.state.lock().unwrap().clients{if !id.is_empty()&&c.id==id{c.visible=yes(&v["visible"]);c.run=v["cur"]=="run";}}}
 write!(s,"HTTP/1.1 204 No Content\r\n{cors}\r\n")?;return Ok(true)
 },
 ("OPTIONS",_)=>write!(s,"HTTP/1.1 204 No Content\r\n{cors}Access-Control-Allow-Methods: GET, POST\r\nAccess-Control-Allow-Headers: Content-Type\r\n\r\n")?,
 (_,"/ping")=>write!(s,"HTTP/1.1 200 OK\r\n{cors}Content-Type: application/json\r\nConnection: close\r\n\r\n{}",json!({"ok":true,"blocks":true,"toad":self.state.lock().unwrap().toad}))?,
 _=>write!(s,"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")?}
        Ok(false)
    }
    pub fn publish(&self, ops: &[V], toad: &str) {
        let mut g = self.state.lock().unwrap();
        g.toad = toad.into();
        let data = format!("event: ops\ndata: {}\n\n", json!({"ops":ops}));
        if data != g.ops {
            g.clients.retain_mut(|c| {
                c.socket
                    .as_mut()
                    .unwrap()
                    .write_all(data.as_bytes())
                    .is_ok()
            });
            g.ops = data
        }
    }
    pub fn ping(&self) -> bool {
        let mut g = self.state.lock().unwrap();
        let n = g.clients.len();
        g.clients.retain_mut(|c| {
            c.socket
                .as_mut()
                .unwrap()
                .write_all(b": still here\n\n")
                .is_ok()
        });
        n != g.clients.len()
    }
    pub fn status(&self) -> (i64, bool, bool, bool) {
        let g = self.state.lock().unwrap();
        (
            g.clients.iter().map(|c| c.v).min().unwrap_or(99),
            !g.clients.is_empty(),
            g.clients.iter().any(|c| c.visible),
            g.clients.iter().any(|c| c.visible && c.run),
        )
    }
}
#[test]
fn cors() {
    assert!(allowed("http://localhost:8765"));
    assert!(!allowed("http://localhost.bad"));
    assert!(!allowed("https://127.0.0.1@example.com"));
}
