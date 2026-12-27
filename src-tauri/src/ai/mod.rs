use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::error::{AppError, AppResult};
use crate::security::validate_loopback_url;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaModelInfo {
    pub name: String,
    pub size_bytes: i64,
    pub modified_at: String,
    pub family: String,
    pub parameter_size: String,
    pub quantization: String,
    pub role: String,
    pub is_embedding: bool,
    pub is_vision: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OllamaStatus {
    pub available: bool,
    pub url: String,
    pub models: Vec<OllamaModelInfo>,
    pub excluded_cloud_models: Vec<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct StreamChunkPayload {
    pub request_id: String,
    pub conversation_id: String,
    pub token: String,
    pub done: bool,
    pub error: Option<String>,
}

fn infer_role_and_caps(name: &str, family: &str) -> (String, bool, bool) {
    let lower = name.to_lowercase();
    let fam = family.to_lowercase();
    let is_embed = lower.contains("embed") || lower.contains("bge") || lower.contains("nomic");
    let is_vision = lower.contains("vision") || lower.contains("vl") || lower.contains("minicpm-v") || fam.contains("clip");
    let role = if is_embed {
        "embeddings"
    } else if is_vision {
        "vision"
    } else if lower.contains("coder") || lower.contains("code") {
        "coding"
    } else if lower.contains("qwen3") {
        "primary"
    } else if lower.contains("1b") || lower.contains("2b") {
        "lightweight"
    } else {
        "general"
    };
    (role.to_string(), is_embed, is_vision)
}

pub fn is_cloud_model(name: &str) -> bool {
    let l = name.to_lowercase();
    l.ends_with("-cloud") || l.ends_with(":cloud") || l.contains("cloud") && !l.contains("cloudflare")
}

pub async fn check_ollama_status(raw_url: &str) -> OllamaStatus {
    let validated = match validate_loopback_url(raw_url) {
        Ok(u) => u,
        Err(e) => {
            return OllamaStatus {
                available: false,
                url: raw_url.to_string(),
                models: vec![],
                excluded_cloud_models: vec![],
                error: Some(e.to_string()),
            };
        }
    };

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(4))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return OllamaStatus {
                available: false,
                url: validated,
                models: vec![],
                excluded_cloud_models: vec![],
                error: Some(e.to_string()),
            };
        }
    };

    let resp = match client.get(format!("{validated}/api/tags")).send().await {
        Ok(r) => r,
        Err(e) => {
            return OllamaStatus {
                available: false,
                url: validated,
                models: vec![],
                excluded_cloud_models: vec![],
                error: Some(format!("Ollama not reachable on loopback ({e}). Make sure Ollama is running locally.")),
            };
        }
    };

    if !resp.status().is_success() {
        return OllamaStatus {
            available: false,
            url: validated,
            models: vec![],
            excluded_cloud_models: vec![],
            error: Some(format!("Ollama returned HTTP {}", resp.status())),
        };
    }

    let json: serde_json::Value = match resp.json().await {
        Ok(v) => v,
        Err(e) => {
            return OllamaStatus {
                available: false,
                url: validated,
                models: vec![],
                excluded_cloud_models: vec![],
                error: Some(format!("Invalid Ollama response: {e}")),
            };
        }
    };

    let mut models = Vec::new();
    let mut excluded = Vec::new();
    if let Some(arr) = json.get("models").and_then(|v| v.as_array()) {
        for m in arr {
            let name = m.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if name.is_empty() {
                continue;
            }
            if is_cloud_model(&name) {
                excluded.push(name);
                continue;
            }
            let size_bytes = m.get("size").and_then(|v| v.as_i64()).unwrap_or(0);
            let modified_at = m.get("modified_at").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let details = m.get("details");
            let family = details
                .and_then(|d| d.get("family"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let parameter_size = details
                .and_then(|d| d.get("parameter_size"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let quantization = details
                .and_then(|d| d.get("quantization_level"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let (role, is_embedding, is_vision) = infer_role_and_caps(&name, &family);
            models.push(OllamaModelInfo {
                name,
                size_bytes,
                modified_at,
                family,
                parameter_size,
                quantization,
                role,
                is_embedding,
                is_vision,
            });
        }
    }

    OllamaStatus {
        available: true,
        url: validated,
        models,
        excluded_cloud_models: excluded,
        error: None,
    }
}

pub async fn stream_chat(
    app: &AppHandle,
    raw_url: &str,
    model: &str,
    messages: Vec<ChatMessage>,
    request_id: &str,
    conversation_id: &str,
    temperature: f32,
) -> AppResult<String> {
    if is_cloud_model(model) {
        return Err(AppError::Security("Cloud models are disabled in LIFE OS local-only mode".into()));
    }
    let validated = validate_loopback_url(raw_url)?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(6))
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|e| AppError::Ai(e.to_string()))?;

    let body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "options": {
            "temperature": temperature
        }
    });

    let resp = client
        .post(format!("{validated}/api/chat"))
        .json(&body)
        .send()
        .await
        .map_err(|e| AppError::Ai(format!("Failed to connect to Ollama: {e}")))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(AppError::Ai(format!("Ollama chat error: {txt}")));
    }

    let mut full = String::new();
    let mut buffer = String::new();
    let mut stream = resp.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
        let bytes = chunk_res.map_err(|e| AppError::Ai(format!("Stream error: {e}")))?;
        buffer.push_str(&String::from_utf8_lossy(&bytes));
        while let Some(nl) = buffer.find('\n') {
            let line = buffer[..nl].trim().to_string();
            buffer = buffer[nl + 1..].to_string();
            if line.is_empty() {
                continue;
            }
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&line) {
                if let Some(err_str) = val.get("error").and_then(|v| v.as_str()) {
                    let _ = app.emit(
                        "ai-stream-chunk",
                        StreamChunkPayload {
                            request_id: request_id.to_string(),
                            conversation_id: conversation_id.to_string(),
                            token: String::new(),
                            done: true,
                            error: Some(err_str.to_string()),
                        },
                    );
                    return Err(AppError::Ai(err_str.to_string()));
                }
                let token = val
                    .get("message")
                    .and_then(|m| m.get("content"))
                    .and_then(|c| c.as_str())
                    .unwrap_or("")
                    .to_string();
                let done = val.get("done").and_then(|v| v.as_bool()).unwrap_or(false);
                if !token.is_empty() {
                    full.push_str(&token);
                }
                let _ = app.emit(
                    "ai-stream-chunk",
                    StreamChunkPayload {
                        request_id: request_id.to_string(),
                        conversation_id: conversation_id.to_string(),
                        token,
                        done,
                        error: None,
                    },
                );
            }
        }
    }

    Ok(full)
}

pub async fn generate_embedding(raw_url: &str, model: &str, text: &str) -> AppResult<Vec<f32>> {
    if is_cloud_model(model) {
        return Err(AppError::Security("Cloud embedding models are disabled".into()));
    }
    let validated = validate_loopback_url(raw_url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| AppError::Ai(e.to_string()))?;

    let body = serde_json::json!({
        "model": model,
        "prompt": text
    });

    let resp = client
        .post(format!("{validated}/api/embeddings"))
        .json(&body)
        .send()
        .await
        .map_err(|e| AppError::Ai(format!("Embedding request failed: {e}")))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(AppError::Ai(format!("Ollama embedding error: {txt}")));
    }

    let val: serde_json::Value = resp.json().await.map_err(|e| AppError::Ai(e.to_string()))?;
    let arr = val
        .get("embedding")
        .and_then(|v| v.as_array())
        .ok_or_else(|| AppError::Ai("Ollama returned no embedding vector".into()))?;
    let mut vec = Vec::with_capacity(arr.len());
    for v in arr {
        vec.push(v.as_f64().unwrap_or(0.0) as f32);
    }
    Ok(vec)
}

pub fn chunk_text(text: &str, max_chars: usize, overlap: usize) -> Vec<String> {
    let cleaned = text.trim();
    if cleaned.is_empty() {
        return vec![];
    }
    if cleaned.chars().count() <= max_chars {
        return vec![cleaned.to_string()];
    }
    let chars: Vec<char> = cleaned.chars().collect();
    let mut chunks = Vec::new();
    let step = max_chars.saturating_sub(overlap).max(1);
    let mut start = 0;
    while start < chars.len() {
        let end = (start + max_chars).min(chars.len());
        let slice: String = chars[start..end].iter().collect();
        chunks.push(slice.trim().to_string());
        if end == chars.len() {
            break;
        }
        start += step;
    }
    chunks
}

pub fn encode_vec(vec: &[f32]) -> Vec<u8> {
    let mut out = Vec::with_capacity(vec.len() * 4);
    for f in vec {
        out.extend_from_slice(&f.to_le_bytes());
    }
    out
}

pub fn decode_vec(bytes: &[u8]) -> Vec<f32> {
    let mut out = Vec::with_capacity(bytes.len() / 4);
    for chunk in bytes.chunks_exact(4) {
        out.push(f32::from_le_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
    }
    out
}

pub fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let (mut dot, mut na, mut nb) = (0.0f32, 0.0f32, 0.0f32);
    for (x, y) in a.iter().zip(b.iter()) {
        dot += x * y;
        na += x * x;
        nb += y * y;
    }
    let denom = na.sqrt() * nb.sqrt();
    if denom == 0.0 {
        0.0
    } else {
        dot / denom
    }
}

pub fn hash_content(text: &str) -> String {
    let mut h = Sha256::new();
    h.update(text.as_bytes());
    hex::encode(h.finalize())
}

// ---------------- OPTIONAL USER-SUPPLIED API KEY PROVIDERS ----------------

#[derive(Debug, Clone)]
pub struct DecryptedApiKey {
    pub id: String,
    pub provider: String,
    pub label: String,
    pub api_key: String,
    pub base_url: String,
    pub model_name: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, Serialize)]
pub struct CloudCallResult {
    pub content: String,
    pub key_id: String,
    pub key_label: String,
    pub provider: String,
    pub model: String,
    pub rotated_from: Vec<String>,
}

pub fn mask_api_key(key: &str) -> String {
    let trimmed = key.trim();
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "••••".to_string();
    }
    let start: String = chars[..4].iter().collect();
    let end: String = chars[chars.len() - 4..].iter().collect();
    format!("{start}••••{end}")
}

pub fn default_base_url(provider: &str) -> &'static str {
    match provider.to_lowercase().as_str() {
        "gemini" => "https://generativelanguage.googleapis.com/v1beta",
        "openrouter" => "https://openrouter.ai/api/v1",
        "groq" => "https://api.groq.com/openai/v1",
        "openai" => "https://api.openai.com/v1",
        _ => "",
    }
}

pub fn default_model_for_provider(provider: &str) -> &'static str {
    match provider.to_lowercase().as_str() {
        "gemini" => "gemini-2.5-flash",
        "openrouter" => "meta-llama/llama-3.3-70b-instruct:free",
        "groq" => "openai/gpt-oss-20b",
        "openai" => "gpt-4o-mini",
        _ => "",
    }
}

fn model_rank(id: &str) -> (u8, String) {
    let l = id.to_lowercase();
    let score = if l.contains("gemini-2.5-flash") || l.contains("gemini-2.5-pro") || l.contains("gpt-oss-120b") || l.contains("gpt-4o-mini") || l.contains("llama-4") || l.contains("llama-3.3") {
        0
    } else if l.contains("gpt-oss-20b") || l.contains("qwen") || l.contains("llama-3.1") || l.contains("gemini-2.0-flash") || l.contains("deepseek") || l.contains("mistral") {
        1
    } else if l.contains("allam") || l.contains("compound") || l.contains("safeguard") || l.contains("orpheus") {
        9
    } else {
        5
    };
    (score, l)
}

pub async fn fetch_provider_models(
    provider: &str,
    base_url: &str,
    api_key: &str,
) -> AppResult<Vec<String>> {
    let base = base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(AppError::Validation("Base URL is required to fetch models".into()));
    }
    if api_key.trim().is_empty() {
        return Err(AppError::Validation("API key is required to fetch models".into()));
    }
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| AppError::Ai(e.to_string()))?;

    if provider.eq_ignore_ascii_case("gemini") {
        let url = format!("{base}/models");
        let resp = client
            .get(&url)
            .header("x-goog-api-key", api_key.trim())
            .send()
            .await
            .map_err(|e| AppError::Ai(format!("Failed to fetch Gemini models: {e}")))?;
        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if status < 200 || status >= 300 {
            return Err(AppError::Ai(format!("HTTP {status}: {}", text.chars().take(240).collect::<String>())));
        }
        let val: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| AppError::Ai(format!("Invalid Gemini models JSON: {e}")))?;
        let mut models = Vec::new();
        if let Some(arr) = val.get("models").and_then(|v| v.as_array()) {
            for m in arr {
                let supports_gen = m
                    .get("supportedGenerationMethods")
                    .and_then(|v| v.as_array())
                    .map(|methods| methods.iter().any(|x| x.as_str() == Some("generateContent")))
                    .unwrap_or(true);
                if !supports_gen {
                    continue;
                }
                if let Some(name) = m.get("name").and_then(|v| v.as_str()) {
                    let clean = name.strip_prefix("models/").unwrap_or(name).to_string();
                    models.push(clean);
                }
            }
        }
        models.sort_by_key(|m| model_rank(m));
        Ok(models)
    } else {
        let url = if base.ends_with("/models") {
            base.to_string()
        } else {
            format!("{base}/models")
        };
        let resp = client
            .get(&url)
            .bearer_auth(api_key.trim())
            .send()
            .await
            .map_err(|e| AppError::Ai(format!("Failed to fetch models: {e}")))?;
        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if status < 200 || status >= 300 {
            return Err(AppError::Ai(format!("HTTP {status}: {}", text.chars().take(240).collect::<String>())));
        }
        let val: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| AppError::Ai(format!("Invalid models JSON: {e}")))?;
        let mut models = Vec::new();
        if let Some(arr) = val.get("data").and_then(|v| v.as_array()) {
            for m in arr {
                if let Some(id) = m.get("id").and_then(|v| v.as_str()) {
                    let lower = id.to_lowercase();
                    if lower.contains("whisper") || lower.contains("tts") || lower.contains("guard") || lower.contains("embed") {
                        continue;
                    }
                    models.push(id.to_string());
                }
            }
        }
        models.sort_by_key(|m| model_rank(m));
        Ok(models)
    }
}

/// Returns (next_status, cooldown_seconds) for failed HTTP responses so key rotation handles rate limits & quota cleanly.
pub fn classify_provider_failure(http_status: u16, body: &str) -> (&'static str, i64) {
    let lower = body.to_lowercase();
    if http_status == 429
        || lower.contains("rate limit")
        || lower.contains("rate_limit")
        || lower.contains("too many requests")
        || lower.contains("resource_exhausted")
    {
        if lower.contains("quota") || lower.contains("billing") || lower.contains("daily") || lower.contains("credits") {
            return ("exhausted", 3600);
        }
        return ("rate_limited", 60);
    }
    if http_status == 402
        || lower.contains("insufficient_quota")
        || lower.contains("exceeded your current quota")
        || lower.contains("insufficient credits")
        || lower.contains("credit balance")
    {
        return ("exhausted", 3600);
    }
    ("error", 300)
}

pub async fn call_single_provider(
    key: &DecryptedApiKey,
    messages: &[ChatMessage],
    temperature: f32,
) -> Result<String, (String, &'static str, i64)> {
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| (e.to_string(), "error", 60))?;

    let base = key.base_url.trim().trim_end_matches('/');
    if key.provider.eq_ignore_ascii_case("gemini") {
        let url = format!("{base}/models/{}:generateContent", key.model_name.trim());
        let mut system_parts = Vec::new();
        let mut contents = Vec::new();
        for m in messages {
            if m.role == "system" {
                system_parts.push(m.content.clone());
            } else {
                let role = if m.role == "assistant" { "model" } else { "user" };
                contents.push(serde_json::json!({
                    "role": role,
                    "parts": [{ "text": m.content }]
                }));
            }
        }
        let mut body = serde_json::json!({
            "contents": contents,
            "generationConfig": { "temperature": temperature }
        });
        if !system_parts.is_empty() {
            body["systemInstruction"] = serde_json::json!({
                "parts": [{ "text": system_parts.join("\n\n") }]
            });
        }

        let resp = client
            .post(&url)
            .header("x-goog-api-key", &key.api_key)
            .header("Content-Type", "application/json")
            .json(&body)
            .send()
            .await
            .map_err(|e| (format!("Network error: {e}"), "error", 60))?;

        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if status < 200 || status >= 300 {
            let (st, cd) = classify_provider_failure(status, &text);
            let msg: String = text.chars().take(280).collect();
            return Err((format!("HTTP {status}: {msg}"), st, cd));
        }
        let val: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| (format!("Invalid Gemini JSON: {e}"), "error", 60))?;
        let out = val
            .pointer("/candidates/0/content/parts/0/text")
            .and_then(|v| v.as_str())
            .ok_or_else(|| ("Gemini returned no text candidate".to_string(), "error", 60))?;
        Ok(out.to_string())
    } else {
        // OpenAI-compatible chat completions (OpenRouter, Groq, OpenAI, Custom)
        let url = if base.ends_with("/chat/completions") {
            base.to_string()
        } else {
            format!("{base}/chat/completions")
        };
        let body = serde_json::json!({
            "model": key.model_name.trim(),
            "messages": messages,
            "temperature": temperature
        });
        let mut req = client
            .post(&url)
            .bearer_auth(&key.api_key)
            .header("Content-Type", "application/json")
            .json(&body);
        if key.provider.eq_ignore_ascii_case("openrouter") {
            req = req
                .header("HTTP-Referer", "https://lifeos.local")
                .header("X-Title", "LIFE OS Desktop");
        }
        let resp = req
            .send()
            .await
            .map_err(|e| (format!("Network error: {e}"), "error", 60))?;
        let status = resp.status().as_u16();
        let text = resp.text().await.unwrap_or_default();
        if status < 200 || status >= 300 {
            let (st, cd) = classify_provider_failure(status, &text);
            let msg: String = text.chars().take(280).collect();
            return Err((format!("HTTP {status}: {msg}"), st, cd));
        }
        let val: serde_json::Value = serde_json::from_str(&text)
            .map_err(|e| (format!("Invalid API JSON: {e}"), "error", 60))?;
        let out = val
            .pointer("/choices/0/message/content")
            .and_then(|v| v.as_str())
            .ok_or_else(|| ("Provider returned no message content".to_string(), "error", 60))?;
        Ok(out.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mask_api_key() {
        assert_eq!(mask_api_key("AIzaSyABC123456789xyz"), "AIza••••9xyz");
        assert_eq!(mask_api_key("short"), "••••");
    }

    #[test]
    fn test_failure_classification() {
        assert_eq!(classify_provider_failure(429, "rate limit exceeded"), ("rate_limited", 60));
        assert_eq!(classify_provider_failure(429, "RESOURCE_EXHAUSTED daily quota"), ("exhausted", 3600));
        assert_eq!(classify_provider_failure(402, "insufficient credits"), ("exhausted", 3600));
        assert_eq!(classify_provider_failure(401, "invalid api key"), ("error", 300));
    }

    #[test]
    fn test_cloud_model_filter() {
        assert!(is_cloud_model("gpt-oss:120b-cloud"));
        assert!(is_cloud_model("qwen3:cloud"));
        assert!(!is_cloud_model("qwen3:latest"));
        assert!(!is_cloud_model("nomic-embed-text:latest"));
    }

    #[test]
    fn test_vector_roundtrip_and_cosine() {
        let v1 = vec![1.0f32, 2.0, 3.0];
        let enc = encode_vec(&v1);
        let dec = decode_vec(&enc);
        assert_eq!(v1, dec);
        assert!((cosine_similarity(&v1, &dec) - 1.0).abs() < 1e-5);
        assert!(cosine_similarity(&[1.0, 0.0], &[0.0, 1.0]).abs() < 1e-5);
    }

    #[test]
    fn test_chunking() {
        let text = "a".repeat(1200);
        let chunks = chunk_text(&text, 500, 100);
        assert_eq!(chunks.len(), 3);
    }
}
