use crate::{
    log::Log,
    paths::{is_absolute, project_name, same_path},
};
use chrono::{DateTime, NaiveDate, NaiveDateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    fs,
    io::{self, Read},
    path::Path,
};

const MAX_RECENT: usize = 10;
pub const MAX_WORKSPACE: usize = 30;
const MAX_SETTINGS_BYTES: u64 = 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Recent {
    pub path: String,
    pub name: String,
    pub last_opened: Option<String>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct WorkspaceProject {
    pub path: String,
    pub name: String,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn workspace_name(path: &str) -> String {
    let name = project_name(path);
    if name.is_empty() {
        path.into()
    } else {
        name
    }
}

pub fn normalize_workspace(value: &Value) -> Vec<WorkspaceProject> {
    let mut workspace: Vec<WorkspaceProject> = Vec::new();
    let Some(entries) = value.as_array() else {
        return workspace;
    };
    for entry in entries {
        let Some(path) = entry["path"]
            .as_str()
            .filter(|path| Path::new(path).is_absolute())
        else {
            continue;
        };
        if workspace.iter().any(|other| same_path(&other.path, path)) {
            continue;
        }
        let mut extra = entry.as_object().cloned().unwrap_or_default();
        extra.remove("path");
        extra.remove("name");
        workspace.push(WorkspaceProject {
            path: path.into(),
            name: nonempty_string(&entry["name"]).unwrap_or_else(|| workspace_name(path)),
            extra,
        });
        if workspace.len() == MAX_WORKSPACE {
            break;
        }
    }
    workspace
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct PendingUpdate {
    pub version: String,
    pub from: String,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Updates {
    pub auto_check: bool,
    pub last_check: Option<String>,
    pub skipped_version: Option<String>,
    pub pending: Option<PendingUpdate>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

fn nonempty_string(value: &Value) -> Option<String> {
    value
        .as_str()
        .filter(|value| !value.trim().is_empty())
        .map(str::to_owned)
}

impl Updates {
    fn normalize(value: &Value) -> Self {
        let mut extra = value.as_object().cloned().unwrap_or_default();
        for key in ["autoCheck", "lastCheck", "skippedVersion", "pending"] {
            extra.remove(key);
        }
        let pending = value["pending"].as_object().and_then(|object| {
            let version = nonempty_string(&value["pending"]["version"])?;
            let from = nonempty_string(&value["pending"]["from"])?;
            let mut extra = object.clone();
            extra.remove("version");
            extra.remove("from");
            Some(PendingUpdate {
                version,
                from,
                extra,
            })
        });
        Self {
            auto_check: value["autoCheck"].as_bool().unwrap_or(true),
            last_check: value["lastCheck"]
                .as_str()
                .filter(|date| DateTime::parse_from_rfc3339(date).is_ok())
                .map(str::to_owned),
            skipped_version: nonempty_string(&value["skippedVersion"]),
            pending,
            extra,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub server_port: Option<u16>,
    pub last_project: Option<String>,
    pub recent: Vec<Recent>,
    pub workspace: Vec<WorkspaceProject>,
    pub language: String,
    pub theme: Theme,
    pub zoom_factor: f64,
    pub window_bounds: Option<Bounds>,
    pub window_maximized: bool,
    pub updates: Updates,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
pub enum Language {
    #[serde(rename = "en")]
    English,
    #[serde(rename = "ru")]
    Russian,
}

impl Language {
    // 2026-11-13: IPC accepts only the plain codes; serde would also take the unit-variant map {"ru": null}.
    pub fn from_ipc(value: Option<&Value>) -> Option<Self> {
        match value?.as_str()? {
            "en" => Some(Self::English),
            "ru" => Some(Self::Russian),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::English => "en",
            Self::Russian => "ru",
        }
    }
}

impl Theme {
    // 2026-11-13: IPC accepts only the plain names; serde would also take the unit-variant map {"dark": null}.
    pub fn from_ipc(value: Option<&Value>) -> Option<Self> {
        match value?.as_str()? {
            "system" => Some(Self::System),
            "light" => Some(Self::Light),
            "dark" => Some(Self::Dark),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::System => "system",
            Self::Light => "light",
            Self::Dark => "dark",
        }
    }
}

pub fn clamp_zoom(factor: f64) -> f64 {
    if !factor.is_finite() {
        return 1.0;
    }
    (factor.clamp(0.5, 2.0) * 10.0).round() / 10.0
}

pub fn valid_bounds(value: &Value) -> Option<Bounds> {
    let x = value["x"].as_f64()?;
    let y = value["y"].as_f64()?;
    let width = value["width"].as_f64()?;
    let height = value["height"].as_f64()?;
    if width <= 0.0 || height <= 0.0 {
        return None;
    }
    Some(Bounds {
        x: (x + 0.5).floor() as i32,
        y: (y + 0.5).floor() as i32,
        width: width.round() as u32,
        height: height.round() as u32,
    })
}

fn valid_date(date: &str) -> bool {
    DateTime::parse_from_rfc3339(date).is_ok()
        || DateTime::parse_from_rfc2822(date).is_ok()
        || [
            "%Y-%m-%dT%H:%M:%S%.f",
            "%Y-%m-%d %H:%M:%S%.f",
            "%Y-%m-%dT%H:%M",
        ]
        .iter()
        .any(|format| NaiveDateTime::parse_from_str(date, format).is_ok())
        || ["%Y-%m-%d", "%Y/%m/%d", "%m/%d/%Y", "%b %d %Y", "%B %d, %Y"]
            .iter()
            .any(|format| NaiveDate::parse_from_str(date, format).is_ok())
}

pub fn normalize_recent(value: &Value) -> Vec<Recent> {
    let mut recent: Vec<Recent> = Vec::new();
    let Some(entries) = value.as_array() else {
        return recent;
    };
    for entry in entries {
        let Some(path) = entry["path"].as_str().filter(|path| is_absolute(path)) else {
            continue;
        };
        if recent.iter().any(|other| same_path(&other.path, path)) {
            continue;
        }
        recent.push(Recent {
            path: path.into(),
            name: entry["name"]
                .as_str()
                .map(str::to_owned)
                .unwrap_or_else(|| project_name(path)),
            last_opened: entry["lastOpened"]
                .as_str()
                .filter(|date| valid_date(date))
                .map(str::to_owned),
        });
        if recent.len() == MAX_RECENT {
            break;
        }
    }
    recent
}

impl Settings {
    pub fn normalize(value: Value, locale: &str) -> Self {
        let mut extra = value.as_object().cloned().unwrap_or_default();
        for key in [
            "serverPort",
            "lastProject",
            "recent",
            "workspace",
            "language",
            "theme",
            "zoomFactor",
            "windowBounds",
            "windowMaximized",
            "updates",
        ] {
            extra.remove(key);
        }
        Self {
            server_port: value["serverPort"]
                .as_u64()
                .and_then(|port| u16::try_from(port).ok())
                .filter(|port| *port != 0),
            last_project: value["lastProject"]
                .as_str()
                .filter(|path| is_absolute(path))
                .map(str::to_owned),
            recent: normalize_recent(&value["recent"]),
            workspace: normalize_workspace(&value["workspace"]),
            language: serde_json::from_value::<Language>(value["language"].clone())
                .unwrap_or_else(|_| {
                    if locale.to_lowercase().starts_with("ru") {
                        Language::Russian
                    } else {
                        Language::English
                    }
                })
                .as_str()
                .into(),
            theme: serde_json::from_value(value["theme"].clone()).unwrap_or_default(),
            zoom_factor: clamp_zoom(value["zoomFactor"].as_f64().unwrap_or(1.0)),
            window_bounds: valid_bounds(&value["windowBounds"]),
            window_maximized: value["windowMaximized"] == true,
            updates: Updates::normalize(&value["updates"]),
            extra,
        }
    }

    pub fn load(directory: &Path, locale: &str, log: &Log) -> Self {
        let path = directory.join("desktop.json");
        let value = match read_settings(&path) {
            Ok(text) if text.trim_start_matches('\u{feff}').trim().is_empty() => Value::Null,
            Ok(text) => {
                serde_json::from_str(text.trim_start_matches('\u{feff}')).unwrap_or_else(|error| {
                    keep_damaged(&path, log, &error.to_string());
                    Value::Null
                })
            }
            Err(error) if error.kind() == io::ErrorKind::FileTooLarge => {
                log.write("desktop.json exceeds 1 MiB; keeping the file and using defaults");
                Value::Null
            }
            Err(error) if error.kind() == io::ErrorKind::InvalidData => {
                keep_damaged(&path, log, &error.to_string());
                Value::Null
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => Value::Null,
            Err(error) => {
                log.write(format!(
                    "desktop.json could not be read ({error}); using defaults"
                ));
                Value::Null
            }
        };
        Self::normalize(value, locale)
    }

    pub fn save(&self, directory: &Path) -> io::Result<()> {
        // 2026-11-09: automatic bounds saves must not overwrite a rejected settings file.
        if oversized_settings(directory) {
            return Err(io::ErrorKind::FileTooLarge.into());
        }
        fs::create_dir_all(directory)?;
        let temporary = directory.join("desktop.json.tmp");
        let result = (|| {
            let text = serde_json::to_string_pretty(self)? + "\n";
            // 2026-11-16: pretty-printing unknown fields can grow a readable file beyond the load limit.
            if text.len() as u64 > MAX_SETTINGS_BYTES {
                return Err(io::ErrorKind::FileTooLarge.into());
            }
            fs::write(&temporary, text)?;
            fs::rename(&temporary, directory.join("desktop.json"))
        })();
        if result.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        result
    }

    pub fn remember(&mut self, folder: &str) {
        self.recent.retain(|entry| !same_path(&entry.path, folder));
        self.recent.insert(
            0,
            Recent {
                path: folder.into(),
                name: project_name(folder),
                last_opened: Some(Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
            },
        );
        self.recent.truncate(MAX_RECENT);
        self.last_project = Some(folder.into());
    }

    pub fn remove_recent(&mut self, folder: &str) {
        self.recent.retain(|entry| !same_path(&entry.path, folder));
        if self
            .last_project
            .as_ref()
            .is_some_and(|last| same_path(last, folder))
        {
            self.last_project = None;
        }
    }

    pub fn listed_project(&self, folder: &str) -> Option<String> {
        self.workspace
            .iter()
            .map(|entry| &entry.path)
            .chain(self.recent.iter().map(|entry| &entry.path))
            .find(|path| same_path(path, folder))
            .cloned()
    }

    pub fn add_to_workspace(&mut self, folder: &str) -> Result<(), &'static str> {
        if !Path::new(folder).is_absolute() {
            return Err("invalid-path");
        }
        if self
            .workspace
            .iter()
            .any(|entry| same_path(&entry.path, folder))
        {
            return Ok(());
        }
        if self.workspace.len() == MAX_WORKSPACE {
            return Err("invalid-path");
        }
        self.workspace.push(WorkspaceProject {
            path: folder.into(),
            name: workspace_name(folder),
            extra: Map::new(),
        });
        Ok(())
    }

    pub fn remove_from_workspace(&mut self, folder: &str) -> Result<(), &'static str> {
        let index = self
            .workspace
            .iter()
            .position(|entry| same_path(&entry.path, folder))
            .ok_or("not-in-workspace")?;
        self.workspace.remove(index);
        Ok(())
    }

    pub fn move_in_workspace(&mut self, folder: &str, index: i64) -> Result<(), &'static str> {
        let from = self
            .workspace
            .iter()
            .position(|entry| same_path(&entry.path, folder))
            .ok_or("not-in-workspace")?;
        let to = index.clamp(0, self.workspace.len() as i64 - 1) as usize;
        let entry = self.workspace.remove(from);
        self.workspace.insert(to, entry);
        Ok(())
    }
}

fn oversized_settings(directory: &Path) -> bool {
    fs::metadata(directory.join("desktop.json")).is_ok_and(|stat| stat.len() > MAX_SETTINGS_BYTES)
}

/// 2026-11-09: a damaged desktop.json used to be replaced by defaults on the next save, losing the recent list and
/// the workspace for good (environment audit before 0.6.0). A dated copy beside it keeps them recoverable, and
/// server.log names the copy.
fn keep_damaged(path: &Path, log: &Log, reason: &str) {
    let copy = path.with_file_name(format!(
        "desktop.json.damaged-{}",
        Utc::now().format("%Y%m%d-%H%M%S")
    ));
    match fs::copy(path, &copy) {
        Ok(_) => log.write(format!(
            "desktop.json is damaged ({reason}); kept a copy as {} and using defaults",
            copy.display()
        )),
        Err(error) => log.write(format!(
            "desktop.json is damaged ({reason}); copying it failed ({error}); using defaults"
        )),
    }
}

fn read_settings(path: &Path) -> io::Result<String> {
    let file = fs::File::open(path)?;
    if file.metadata()?.len() > MAX_SETTINGS_BYTES {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    // 2026-11-09: cap the read too, in case another process grows the file after metadata.
    let mut bytes = Vec::new();
    file.take(MAX_SETTINGS_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_SETTINGS_BYTES {
        return Err(io::ErrorKind::FileTooLarge.into());
    }
    String::from_utf8(bytes).map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

pub fn system_locale() -> String {
    #[cfg(windows)]
    {
        let mut buffer = [0u16; 85];
        let length =
            unsafe { windows::Win32::Globalization::GetUserDefaultLocaleName(&mut buffer) };
        if length > 1 {
            return String::from_utf16_lossy(&buffer[..length as usize - 1]);
        }
    }
    "en-US".into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn theme_from_ipc_accepts_only_plain_names() {
        assert_eq!(Theme::from_ipc(Some(&json!("dark"))), Some(Theme::Dark));
        assert_eq!(Theme::from_ipc(Some(&json!("system"))), Some(Theme::System));
        for value in [json!({"dark": null}), json!("Dark"), json!(7), Value::Null] {
            assert_eq!(Theme::from_ipc(Some(&value)), None);
        }
        assert_eq!(Theme::from_ipc(None), None);
        assert_eq!(
            Language::from_ipc(Some(&json!("ru"))),
            Some(Language::Russian)
        );
        for value in [
            json!({"ru": null}),
            json!("RU"),
            json!("de"),
            json!(1),
            Value::Null,
        ] {
            assert_eq!(Language::from_ipc(Some(&value)), None);
        }
    }

    #[test]
    fn language_accepts_only_known_values_and_defaults_to_the_shell_locale() {
        for value in [
            Value::Null,
            json!(false),
            json!(1),
            json!({}),
            json!(["ru"]),
            json!("RU"),
            json!("de"),
        ] {
            assert!(serde_json::from_value::<Language>(value.clone()).is_err());
            for (locale, expected) in [
                ("ru-RU", "ru"),
                ("RU", "ru"),
                ("en-US", "en"),
                ("de-DE", "en"),
            ] {
                assert_eq!(
                    Settings::normalize(json!({"language": value}), locale).language,
                    expected
                );
            }
        }
        for language in [Language::English, Language::Russian] {
            let value = json!({"language": language});
            for locale in ["ru-RU", "en-US"] {
                let settings = Settings::normalize(value.clone(), locale);
                assert_eq!(settings.language, language.as_str());
                assert_eq!(
                    serde_json::to_value(settings).unwrap()["language"],
                    value["language"]
                );
            }
        }
    }

    #[test]
    fn theme_normalizes_and_round_trips_without_freezing_the_system_preference() {
        for value in [Value::Null, json!(false), json!("invalid"), json!({})] {
            assert_eq!(
                Settings::normalize(json!({"theme": value}), "en").theme,
                Theme::System
            );
        }
        for theme in [Theme::Light, Theme::Dark, Theme::System] {
            let settings = Settings::normalize(json!({"theme": theme.as_str()}), "en");
            assert_eq!(settings.theme, theme);
            assert_eq!(
                serde_json::to_value(&settings).unwrap()["theme"],
                theme.as_str()
            );
        }
    }

    #[test]
    fn server_port_accepts_only_nonzero_tcp_ports() {
        for port in [
            Value::Null,
            json!(0),
            json!(-1),
            json!(65536),
            json!(1.5),
            json!("4318"),
        ] {
            assert_eq!(
                Settings::normalize(json!({"serverPort": port}), "en").server_port,
                None
            );
        }
        for port in [1, 4318, 65535] {
            let settings = Settings::normalize(json!({"serverPort": port}), "en");
            assert_eq!(settings.server_port, Some(port));
            assert_eq!(serde_json::to_value(settings).unwrap()["serverPort"], port);
        }
    }

    #[test]
    fn normalization_and_unknown_fields_round_trip() {
        let value = json!({ "language": null, "lastProject": "relative", "zoomFactor": 9,
            "windowMaximized": "true", "windowBounds": {"x": -1.5, "y": 2, "width": 1280.4, "height": 820},
            "future": {"keep": [1, 2]} });
        let settings = Settings::normalize(value, "ru-RU");
        assert_eq!(settings.language, "ru");
        assert_eq!(settings.zoom_factor, 2.0);
        assert!(settings.last_project.is_none());
        assert!(!settings.window_maximized);
        assert_eq!(settings.window_bounds.unwrap().x, -1);
        let serialized = serde_json::to_value(&settings).unwrap();
        assert_eq!(serialized["future"], json!({"keep": [1, 2]}));
        assert_eq!(
            serde_json::to_value(Settings::normalize(serialized.clone(), "en")).unwrap(),
            serialized
        );
    }

    #[test]
    fn updates_normalize_defaults_and_invalid_fields() {
        for value in [Value::Null, json!([]), json!(false), json!({})] {
            let updates = Settings::normalize(json!({"updates": value}), "en").updates;
            assert!(updates.auto_check);
            assert!(updates.last_check.is_none());
            assert!(updates.skipped_version.is_none());
            assert!(updates.pending.is_none());
        }
        let updates = Settings::normalize(
            json!({"updates": {
                "autoCheck": "false", "lastCheck": "yesterday", "skippedVersion": " ",
                "pending": {"version": "1.0.0", "from": 42}
            }}),
            "en",
        )
        .updates;
        assert!(updates.auto_check);
        assert!(updates.last_check.is_none());
        assert!(updates.skipped_version.is_none());
        assert!(updates.pending.is_none());
    }

    #[test]
    fn updates_round_trip_preserves_unknown_fields() {
        let value = json!({"updates": {
            "autoCheck": false, "lastCheck": "2026-11-09T12:00:00Z",
            "skippedVersion": "0.6.0", "future": {"keep": true},
            "pending": {"version": "0.7.0", "from": "0.5.0", "future": [1, 2]}
        }});
        let settings = Settings::normalize(value.clone(), "en");
        assert!(!settings.updates.auto_check);
        let serialized = serde_json::to_value(&settings).unwrap();
        assert_eq!(serialized["updates"], value["updates"]);
        assert_eq!(
            Settings::normalize(serialized, "en").updates,
            settings.updates
        );
    }

    #[test]
    fn recent_deduplicates_limits_and_moves_to_front() {
        let mut entries = vec![
            json!({"path":"relative"}),
            json!({"path":"C:/Demo", "lastOpened":"bad"}),
            json!({"path":"c:\\demo", "name":"duplicate"}),
        ];
        entries.extend((0..15).map(
            |i| json!({"path":format!("C:/project-{i}"), "lastOpened":"2026-11-09T12:00:00Z"}),
        ));
        let mut settings = Settings::normalize(json!({"recent":entries}), "en");
        assert_eq!(settings.recent.len(), 10);
        assert_eq!(settings.recent[0].name, "Demo");
        assert_eq!(settings.recent[0].last_opened, None);
        settings.remember("c:/PROJECT-3");
        assert_eq!(settings.recent.len(), 10);
        assert_eq!(settings.recent[0].path, "c:/PROJECT-3");
        settings.remove_recent("C:/project-3");
        assert!(settings.last_project.is_none());
        assert_eq!(settings.recent.len(), 9);
    }

    #[test]
    fn workspace_normalizes_order_names_limit_and_unknown_fields() {
        let mut entries = vec![
            json!({"path":"relative"}),
            json!({"path":"C:relative"}),
            json!({"path":"\\root-relative"}),
            json!({"path":"C:/Demo", "name":" ", "future":{"keep":true}}),
            json!({"path":"c:\\demo", "name":"duplicate"}),
            json!({"path":"C:/", "name":""}),
        ];
        entries.extend((0..35).map(|i| json!({"path":format!("C:/project-{i}")})));
        let settings = Settings::normalize(json!({"workspace":entries,"future":42}), "en");
        assert_eq!(settings.workspace.len(), 30);
        assert_eq!(settings.workspace[0].name, "Demo");
        // 2026-11-09: a drive root is named after the drive, like its recent entry and window title.
        assert_eq!(settings.workspace[1].name, "C:");
        assert_eq!(settings.workspace[29].path, "C:/project-27");
        let value = serde_json::to_value(&settings).unwrap();
        assert_eq!(value["workspace"][0]["future"], json!({"keep":true}));
        assert_eq!(value["future"], 42);
        assert_eq!(
            serde_json::to_value(Settings::normalize(value.clone(), "en")).unwrap(),
            value
        );
        assert!(Settings::normalize(Value::Null, "en").workspace.is_empty());
        assert!(normalize_workspace(&json!({})).is_empty());
    }

    #[test]
    fn workspace_add_remove_move_are_explicit_deduplicated_and_clamped() {
        let mut settings = Settings::normalize(Value::Null, "en");
        settings.remember("C:/Auto");
        assert!(settings.workspace.is_empty());
        assert_eq!(settings.add_to_workspace("relative"), Err("invalid-path"));
        for folder in ["C:/One", "C:/Two", "C:/Three", "c:\\ONE"] {
            settings.add_to_workspace(folder).unwrap();
        }
        assert_eq!(settings.workspace.len(), 3);
        assert_eq!(settings.workspace[0].path, "C:/One");
        settings.move_in_workspace("c:/THREE", -20).unwrap();
        assert_eq!(settings.workspace[0].path, "C:/Three");
        settings.move_in_workspace("C:/Three", i64::MAX).unwrap();
        assert_eq!(settings.workspace[2].path, "C:/Three");
        settings.move_in_workspace("C:/Three", 1).unwrap();
        assert_eq!(settings.workspace[1].path, "C:/Three");
        settings.remove_from_workspace("c:/THREE").unwrap();
        assert_eq!(settings.workspace[1].path, "C:/Two");
        assert_eq!(
            settings.remove_from_workspace("C:/nope"),
            Err("not-in-workspace")
        );
        assert_eq!(
            settings.move_in_workspace("C:/nope", 0),
            Err("not-in-workspace")
        );
        for i in 0..28 {
            settings.add_to_workspace(&format!("C:/Extra-{i}")).unwrap();
        }
        assert_eq!(
            settings.add_to_workspace("C:/Overflow"),
            Err("invalid-path")
        );
        settings.add_to_workspace("C:/One").unwrap();
        assert_eq!(settings.workspace.len(), 30);
        settings.remove_recent("C:/Auto");
        assert_eq!(settings.workspace.len(), 30);
    }

    #[test]
    fn reads_bom_and_atomically_replaces_existing_settings() {
        let directory =
            std::env::temp_dir().join(format!("deckmate-settings-test-{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        fs::write(directory.join("desktop.json"), "\u{feff}{\"future\":42}").unwrap();
        let log = Log::open(&directory);
        let mut settings = Settings::load(&directory, "en", &log);
        settings.save(&directory).unwrap();
        settings.language = "ru".into();
        settings.theme = Theme::Light;
        settings.add_to_workspace("C:/Workspace").unwrap();
        settings.save(&directory).unwrap();
        let reloaded = Settings::load(&directory, "en", &log);
        assert_eq!(reloaded.extra["future"], 42);
        assert_eq!(reloaded.language, "ru");
        assert_eq!(reloaded.theme, Theme::Light);
        assert_eq!(reloaded.workspace, settings.workspace);
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 2);
        drop(log);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn failed_temporary_write_preserves_existing_settings() {
        let directory = std::env::temp_dir().join(format!(
            "deckmate-settings-atomic-test-{}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("desktop.json");
        let original = "{\"language\":\"en\",\"future\":{\"keep\":true}}\n";
        fs::write(&path, original).unwrap();
        fs::create_dir(directory.join("desktop.json.tmp")).unwrap();
        let mut settings = Settings::normalize(json!({"future":{"keep":true}}), "en");
        settings.language = "ru".into();
        assert!(settings.save(&directory).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), original);
        fs::remove_dir(directory.join("desktop.json.tmp")).unwrap();
        settings.save(&directory).unwrap();
        let saved = Settings::load(&directory, "en", &Log::open(&directory));
        assert_eq!(saved.language, "ru");
        assert_eq!(saved.extra["future"], json!({"keep":true}));
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn malformed_settings_use_defaults_and_keep_the_original() {
        let directory = std::env::temp_dir().join(format!(
            "deckmate-settings-malformed-test-{}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("desktop.json");
        fs::write(&path, "{broken").unwrap();
        let log = Log::open(&directory);
        let settings = Settings::load(&directory, "ru-RU", &log);
        assert_eq!(settings.language, "ru");
        assert_eq!(settings.zoom_factor, 1.0);
        assert!(settings.recent.is_empty());
        assert!(settings.workspace.is_empty());
        assert!(settings.extra.is_empty());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{broken");
        let copies: Vec<_> = fs::read_dir(&directory)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|entry| {
                entry
                    .file_name()
                    .to_string_lossy()
                    .starts_with("desktop.json.damaged-")
            })
            .collect();
        assert_eq!(copies.len(), 1);
        assert_eq!(fs::read_to_string(copies[0].path()).unwrap(), "{broken");
        drop(log);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn expanded_settings_cannot_replace_a_file_with_an_unreadable_size() {
        let sandbox = crate::app::tests::Sandbox::new();
        let path = sandbox.0.join("desktop.json");
        let original = json!({"future": vec![0; MAX_SETTINGS_BYTES as usize / 4]}).to_string();
        fs::write(&path, &original).unwrap();
        let settings = Settings::load(&sandbox.0, "en", &Log::open(&sandbox.0));
        assert_eq!(
            settings.save(&sandbox.0).unwrap_err().kind(),
            io::ErrorKind::FileTooLarge
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), original);
        assert!(!sandbox.0.join("desktop.json.tmp").exists());
    }

    #[test]
    fn oversized_settings_use_defaults_and_keep_the_original() {
        let directory =
            std::env::temp_dir().join(format!("deckmate-settings-limit-{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("desktop.json");
        let original = format!(
            "{{\"language\":\"ru\",\"padding\":\"{}\"}}",
            "x".repeat(MAX_SETTINGS_BYTES as usize)
        );
        fs::write(&path, &original).unwrap();
        let log = Log::open(&directory);
        let settings = Settings::load(&directory, "en", &log);
        assert_eq!(settings.language, "en");
        assert_eq!(
            settings.save(&directory).unwrap_err().kind(),
            io::ErrorKind::FileTooLarge
        );
        assert_eq!(fs::read_to_string(&path).unwrap(), original);
        let output = fs::read_to_string(directory.join("server.log")).unwrap();
        assert_eq!(output.lines().count(), 1);
        assert!(output.contains("exceeds 1 MiB"));
        fs::write(
            &path,
            format!("{{}}{}", " ".repeat(MAX_SETTINGS_BYTES as usize - 2)),
        )
        .unwrap();
        assert!(read_settings(&path).is_ok());
        drop(log);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn zoom_and_invalid_settings() {
        assert_eq!(clamp_zoom(0.0), 0.5);
        assert_eq!(clamp_zoom(2.5), 2.0);
        assert_eq!(clamp_zoom(1.26), 1.3);
        assert_eq!(clamp_zoom(f64::NAN), 1.0);
        assert!(valid_bounds(&json!({"x":0,"y":0,"width":0,"height":600})).is_none());
        assert_eq!(Settings::normalize(Value::Null, "de-DE").zoom_factor, 1.0);
    }
}
