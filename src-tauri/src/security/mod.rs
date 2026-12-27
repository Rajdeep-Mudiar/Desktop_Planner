use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use argon2::{
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use rand::{rngs::OsRng, RngCore};
use std::fs;
use std::net::IpAddr;
use std::path::{Component, Path, PathBuf};
use url::Url;

use crate::error::{AppError, AppResult};

const ENC_PREFIX: &str = "v1:";

#[cfg(windows)]
fn dpapi_protect(data: &[u8]) -> AppResult<Vec<u8>> {
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};

    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    let ok = unsafe {
        CryptProtectData(
            &input,
            ptr::null(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null(),
            0,
            &mut output,
        )
    };
    if ok == 0 {
        return Err(AppError::Security("Windows DPAPI CryptProtectData failed".into()));
    }
    let slice = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
    let protected = slice.to_vec();
    unsafe {
        LocalFree(output.pbData as _);
    }
    Ok(protected)
}

#[cfg(windows)]
fn dpapi_unprotect(data: &[u8]) -> AppResult<Vec<u8>> {
    use std::ptr;
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};

    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: ptr::null_mut(),
    };
    let ok = unsafe {
        CryptUnprotectData(
            &input,
            ptr::null_mut(),
            ptr::null(),
            ptr::null_mut(),
            ptr::null(),
            0,
            &mut output,
        )
    };
    if ok == 0 {
        return Err(AppError::Security("Windows DPAPI CryptUnprotectData failed".into()));
    }
    let slice = unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) };
    let raw = slice.to_vec();
    unsafe {
        LocalFree(output.pbData as _);
    }
    Ok(raw)
}

#[cfg(not(windows))]
fn dpapi_protect(data: &[u8]) -> AppResult<Vec<u8>> {
    Ok(data.to_vec())
}

#[cfg(not(windows))]
fn dpapi_unprotect(data: &[u8]) -> AppResult<Vec<u8>> {
    Ok(data.to_vec())
}

pub fn load_or_create_master_key(settings_dir: &Path) -> AppResult<[u8; 32]> {
    fs::create_dir_all(settings_dir)?;
    let key_file = settings_dir.join("key.dpapi");
    if key_file.exists() {
        let protected = fs::read(&key_file)?;
        let raw = dpapi_unprotect(&protected)?;
        if raw.len() != 32 {
            return Err(AppError::Security("Stored master key has invalid length".into()));
        }
        let mut key = [0u8; 32];
        key.copy_from_slice(&raw);
        return Ok(key);
    }
    let mut key = [0u8; 32];
    OsRng.fill_bytes(&mut key);
    let protected = dpapi_protect(&key)?;
    fs::write(&key_file, &protected)?;
    Ok(key)
}

pub fn encrypt_bytes(key: &[u8; 32], plaintext: &[u8]) -> AppResult<Vec<u8>> {
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| AppError::Security(format!("Cipher init failed: {e}")))?;
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ciphertext = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| AppError::Security(format!("Encryption failed: {e}")))?;
    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

pub fn decrypt_bytes(key: &[u8; 32], payload: &[u8]) -> AppResult<Vec<u8>> {
    if payload.len() < 12 + 16 {
        return Err(AppError::Security("Encrypted payload too short".into()));
    }
    let cipher = Aes256Gcm::new_from_slice(key)
        .map_err(|e| AppError::Security(format!("Cipher init failed: {e}")))?;
    let nonce = Nonce::from_slice(&payload[..12]);
    let plaintext = cipher
        .decrypt(nonce, &payload[12..])
        .map_err(|_| AppError::Security("Decryption failed — invalid key or corrupted data".into()))?;
    Ok(plaintext)
}

pub fn encrypt_text(key: &[u8; 32], plaintext: &str) -> AppResult<String> {
    if plaintext.is_empty() {
        return Ok(String::new());
    }
    let raw = encrypt_bytes(key, plaintext.as_bytes())?;
    Ok(format!("{ENC_PREFIX}{}", B64.encode(raw)))
}

pub fn decrypt_text(key: &[u8; 32], stored: &str) -> AppResult<String> {
    if stored.is_empty() {
        return Ok(String::new());
    }
    if let Some(b64) = stored.strip_prefix(ENC_PREFIX) {
        let raw = B64
            .decode(b64)
            .map_err(|e| AppError::Security(format!("Base64 decode failed: {e}")))?;
        let plain = decrypt_bytes(key, &raw)?;
        String::from_utf8(plain)
            .map_err(|e| AppError::Security(format!("Invalid UTF-8 in decrypted data: {e}")))
    } else {
        Ok(stored.to_string())
    }
}

pub fn derive_key_from_passphrase(passphrase: &str, salt: &[u8; 16]) -> AppResult<[u8; 32]> {
    let mut out = [0u8; 32];
    Argon2::default()
        .hash_password_into(passphrase.as_bytes(), salt, &mut out)
        .map_err(|e| AppError::Security(format!("Key derivation failed: {e}")))?;
    Ok(out)
}

pub fn hash_passphrase(passphrase: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(passphrase.as_bytes(), &salt)
        .map_err(|e| AppError::Security(format!("Password hash failed: {e}")))?;
    Ok(hash.to_string())
}

pub fn verify_passphrase(passphrase: &str, stored_hash: &str) -> bool {
    let Ok(parsed) = PasswordHash::new(stored_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(passphrase.as_bytes(), &parsed)
        .is_ok()
}

pub fn validate_loopback_url(raw_url: &str) -> AppResult<String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    let parsed = Url::parse(trimmed)
        .map_err(|e| AppError::Validation(format!("Invalid URL '{trimmed}': {e}")))?;
    if parsed.scheme() != "http" {
        return Err(AppError::Security(
            "Only local http:// loopback URLs are allowed for Ollama".into(),
        ));
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::Validation("URL missing host".into()))?;
    let is_loopback = if host.eq_ignore_ascii_case("localhost") {
        true
    } else if let Ok(ip) = host.trim_matches(|c| c == '[' || c == ']').parse::<IpAddr>() {
        ip.is_loopback()
    } else {
        false
    };
    if !is_loopback {
        return Err(AppError::Security(format!(
            "Blocked non-loopback host '{host}'. LIFE OS only permits localhost/127.0.0.1/::1 for Ollama."
        )));
    }
    Ok(trimmed.to_string())
}

#[allow(dead_code)]
pub fn safe_join(root: &Path, relative: &str) -> AppResult<PathBuf> {
    let rel_path = Path::new(relative);
    for comp in rel_path.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::Security("Path traversal attempt rejected".into()));
            }
            _ => {}
        }
    }
    Ok(root.join(rel_path))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encrypt_decrypt_roundtrip() {
        let key = [42u8; 32];
        let msg = "Private journal entry: today went great!";
        let enc = encrypt_text(&key, msg).unwrap();
        assert!(enc.starts_with("v1:"));
        assert_ne!(enc, msg);
        let dec = decrypt_text(&key, &enc).unwrap();
        assert_eq!(dec, msg);
    }

    #[test]
    fn test_loopback_validation() {
        assert!(validate_loopback_url("http://127.0.0.1:11434").is_ok());
        assert!(validate_loopback_url("http://localhost:11434/").is_ok());
        assert!(validate_loopback_url("http://[::1]:11434").is_ok());
        assert!(validate_loopback_url("https://api.openai.com/v1").is_err());
        assert!(validate_loopback_url("http://192.168.1.50:11434").is_err());
        assert!(validate_loopback_url("http://example.com:11434").is_err());
    }

    #[test]
    fn test_path_traversal_guard() {
        let root = Path::new("D:\\LIFE_OS_DATA");
        assert!(safe_join(root, "notes/hello.md").is_ok());
        assert!(safe_join(root, "../secret.txt").is_err());
        assert!(safe_join(root, "C:\\Windows\\System32").is_err());
    }

    #[test]
    fn test_passphrase_hash_verify() {
        let h = hash_passphrase("my-strong-local-pin").unwrap();
        assert!(verify_passphrase("my-strong-local-pin", &h));
        assert!(!verify_passphrase("wrong-pin", &h));
    }
}
