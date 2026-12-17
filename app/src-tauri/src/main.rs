// LBL Raid Attendance: the Windows shell around the web interface in ../ui.
// It keeps the data in the app's data folder (%APPDATA%\com.lowbatterylounge.raidattendance),
// writes a dated backup copy each day, and posts to a Discord webhook on request.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

const DB_FILE: &str = "lbl-attendance.json";
const KEEP_BACKUPS: usize = 60;

fn data_dir_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(dir.join("backups")).map_err(|e| format!("can't create the data folder: {e}"))?;
    Ok(dir)
}

// Today's date (UTC) as YYYY-MM-DD, without a date library (days-to-civil, H. Hinnant).
fn today() -> String {
    let secs = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let z = secs.div_euclid(86_400) + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{y:04}-{m:02}-{d:02}")
}

#[tauri::command]
fn load_db(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let file = data_dir_path(&app)?.join(DB_FILE);
    if !file.exists() {
        return Ok(None);
    }
    fs::read_to_string(&file).map(Some).map_err(|e| format!("can't read {}: {e}", file.display()))
}

#[tauri::command]
fn save_db(app: tauri::AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| format!("refused to save data that isn't valid JSON: {e}"))?;
    let dir = data_dir_path(&app)?;
    // Write to a temporary file first, then swap it in, so a crash mid-write never leaves a half file.
    let tmp = dir.join(format!("{DB_FILE}.tmp"));
    fs::write(&tmp, &json).map_err(|e| format!("can't write: {e}"))?;
    fs::rename(&tmp, dir.join(DB_FILE)).map_err(|e| format!("can't replace the data file: {e}"))?;
    // One backup per day: the day's latest state.
    let backups = dir.join("backups");
    let _ = fs::write(backups.join(format!("lbl-attendance-{}.json", today())), &json);
    if let Ok(entries) = fs::read_dir(&backups) {
        let mut files: Vec<PathBuf> = entries.filter_map(|e| e.ok().map(|e| e.path())).filter(|p| p.extension().map_or(false, |x| x == "json")).collect();
        files.sort();
        if files.len() > KEEP_BACKUPS {
            for old in &files[..files.len() - KEEP_BACKUPS] {
                let _ = fs::remove_file(old);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn data_dir(app: tauri::AppHandle) -> Result<String, String> {
    Ok(data_dir_path(&app)?.display().to_string())
}

#[tauri::command]
fn open_data_dir(app: tauri::AppHandle) -> Result<(), String> {
    let dir = data_dir_path(&app)?;
    #[cfg(target_os = "windows")]
    let opener = "explorer";
    #[cfg(target_os = "macos")]
    let opener = "open";
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    let opener = "xdg-open";
    std::process::Command::new(opener).arg(dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn post(url: String, content: String) -> Result<(), String> {
    const ALLOWED: [&str; 4] = [
        "https://discord.com/api/webhooks/",
        "https://discordapp.com/api/webhooks/",
        "https://ptb.discord.com/api/webhooks/",
        "https://canary.discord.com/api/webhooks/",
    ];
    if !ALLOWED.iter().any(|p| url.starts_with(p)) {
        return Err("that isn't a Discord webhook URL".into());
    }
    if content.chars().count() > 2000 {
        return Err("the message is longer than Discord's 2000 characters".into());
    }
    // No pings: names in the message never notify anyone.
    let body = serde_json::json!({ "content": content, "allowed_mentions": { "parse": [] } });
    match ureq::post(&url).timeout(std::time::Duration::from_secs(15)).send_json(body) {
        Ok(_) => Ok(()),
        Err(ureq::Error::Status(code, resp)) => {
            let text = resp.into_string().unwrap_or_default();
            Err(match code {
                401 | 404 => "the webhook doesn't exist any more (deleted or wrong URL)".into(),
                429 => "Discord says too many messages; wait a minute and try again".into(),
                _ => format!("HTTP {code} {}", text.chars().take(200).collect::<String>()),
            })
        }
        Err(e) => Err(format!("couldn't reach Discord: {e}")),
    }
}

#[tauri::command]
async fn post_webhook(url: String, content: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || post(url, content)).await.map_err(|e| e.to_string())?
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_db, save_db, data_dir, open_data_dir, post_webhook])
        .run(tauri::generate_context!())
        .expect("LBL Raid Attendance failed to start");
}
