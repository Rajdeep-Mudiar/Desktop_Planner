use chrono::Utc;
use rand::{rngs::OsRng, RngCore};
use rusqlite::{params, Connection};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use uuid::Uuid;

use crate::database::now_iso;
use crate::error::{AppError, AppResult};
use crate::security::{decrypt_bytes, derive_key_from_passphrase, encrypt_bytes};

const BACKUP_MAGIC: &[u8; 10] = b"LIFEOSBAK1";

pub fn sha256_hex(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

pub fn create_backup(
    conn: &Connection,
    data_root: &Path,
    passphrase: Option<&str>,
    notes: &str,
) -> AppResult<(String, String, i64, bool, String)> {
    let backups_dir = data_root.join("backups");
    fs::create_dir_all(&backups_dir)?;

    let stamp = Utc::now().format("%Y%m%d_%H%M%S");
    let temp_db = backups_dir.join(format!("_tmp_{stamp}.db"));
    if temp_db.exists() {
        let _ = fs::remove_file(&temp_db);
    }

    let escaped = temp_db.to_string_lossy().replace('\'', "''");
    conn.execute_batch(&format!("VACUUM INTO '{escaped}';"))?;
    let raw_bytes = fs::read(&temp_db)?;
    let _ = fs::remove_file(&temp_db);

    let (final_path, final_bytes, encrypted) = if let Some(pass) = passphrase.filter(|p| !p.trim().is_empty()) {
        let mut salt = [0u8; 16];
        OsRng.fill_bytes(&mut salt);
        let key = derive_key_from_passphrase(pass, &salt)?;
        let enc = encrypt_bytes(&key, &raw_bytes)?;
        let mut out = Vec::with_capacity(BACKUP_MAGIC.len() + salt.len() + enc.len());
        out.extend_from_slice(BACKUP_MAGIC);
        out.extend_from_slice(&salt);
        out.extend_from_slice(&enc);
        (backups_dir.join(format!("lifeos_backup_{stamp}.lifeosbak")), out, true)
    } else {
        (backups_dir.join(format!("lifeos_backup_{stamp}.db")), raw_bytes, false)
    };

    let checksum = sha256_hex(&final_bytes);
    let size_bytes = final_bytes.len() as i64;
    fs::write(&final_path, &final_bytes)?;

    let id = Uuid::new_v4().to_string();
    let fp_str = final_path.to_string_lossy().to_string();
    conn.execute(
        "INSERT INTO backups (id, file_path, size_bytes, encrypted, checksum_sha256, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![id, fp_str, size_bytes, encrypted as i32, checksum, notes, now_iso()],
    )?;

    Ok((id, fp_str, size_bytes, encrypted, checksum))
}

pub fn restore_backup_bytes(file_path: &Path, passphrase: Option<&str>) -> AppResult<Vec<u8>> {
    if !file_path.exists() {
        return Err(AppError::NotFound("Backup file does not exist".into()));
    }
    let data = fs::read(file_path)?;
    if data.starts_with(BACKUP_MAGIC) {
        let pass = passphrase
            .filter(|p| !p.trim().is_empty())
            .ok_or_else(|| AppError::Security("Passphrase is required to restore an encrypted backup".into()))?;
        if data.len() < BACKUP_MAGIC.len() + 16 + 28 {
            return Err(AppError::Security("Encrypted backup file appears truncated".into()));
        }
        let mut salt = [0u8; 16];
        salt.copy_from_slice(&data[BACKUP_MAGIC.len()..BACKUP_MAGIC.len() + 16]);
        let key = derive_key_from_passphrase(pass, &salt)?;
        let enc_payload = &data[BACKUP_MAGIC.len() + 16..];
        let plain = decrypt_bytes(&key, enc_payload)?;
        if !plain.starts_with(b"SQLite format 3\0") {
            return Err(AppError::Security("Decrypted content is not a valid SQLite database".into()));
        }
        Ok(plain)
    } else {
        if !data.starts_with(b"SQLite format 3\0") {
            return Err(AppError::Validation("File is not a valid SQLite database or .lifeosbak archive".into()));
        }
        Ok(data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::{open_and_init_db};

    #[test]
    fn test_encrypted_backup_and_restore() {
        let tmp = std::env::temp_dir().join(format!("lifeos_bak_test_{}", Uuid::new_v4()));
        let (conn, _key) = open_and_init_db(&tmp).unwrap();
        let (_id, fp, size, enc, _sum) = create_backup(&conn, &tmp, Some("test-secret-123"), "unit test").unwrap();
        assert!(enc);
        assert!(size > 0);
        // Wrong passphrase fails
        assert!(restore_backup_bytes(Path::new(&fp), Some("wrong")).is_err());
        // Right passphrase restores valid SQLite header
        let restored = restore_backup_bytes(Path::new(&fp), Some("test-secret-123")).unwrap();
        assert!(restored.starts_with(b"SQLite format 3\0"));
        drop(conn);
        let _ = fs::remove_dir_all(&tmp);
    }
}
