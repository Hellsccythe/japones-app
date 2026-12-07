//! A fake AnkiConnect for tests: records each request and answers with
//! whatever `reply` returns for it.

use std::sync::{Arc, Mutex};

use serde_json::Value;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};

use crate::AnkiConnect;

pub type Requests = Arc<Mutex<Vec<Value>>>;

pub async fn fake(reply: impl Fn(&Value) -> Value + Send + 'static) -> (AnkiConnect, Requests) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    let seen: Requests = Arc::default();
    let log = seen.clone();
    tokio::spawn(async move {
        while let Ok((sock, _)) = listener.accept().await {
            let mut sock = BufReader::new(sock);
            let mut length = 0;
            loop {
                let mut line = String::new();
                if sock.read_line(&mut line).await.unwrap_or(0) == 0 || line.trim().is_empty() {
                    break;
                }
                if let Some(v) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                    length = v.trim().parse().unwrap();
                }
            }
            let mut body = vec![0; length];
            if sock.read_exact(&mut body).await.is_err() {
                continue;
            }
            let request: Value = serde_json::from_slice(&body).unwrap();
            let answer = reply(&request).to_string();
            log.lock().unwrap().push(request);
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{answer}",
                answer.len()
            );
            let _ = sock.get_mut().write_all(response.as_bytes()).await;
        }
    });
    (AnkiConnect::new(Some(url)), seen)
}
