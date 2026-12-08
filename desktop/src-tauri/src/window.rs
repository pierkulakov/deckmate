use crate::{
    app::{self, Shell},
    paths,
    settings::{clamp_zoom, Bounds, Theme},
    webview,
};
#[cfg(debug_assertions)]
use std::env;
use std::{
    borrow::Cow,
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        LazyLock, Mutex,
    },
    time::Duration,
};
use tauri::{
    webview::PageLoadEvent, AppHandle, Manager, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_opener::OpenerExt;

pub fn launcher_url() -> Url {
    "http://tauri.localhost/index.html".parse().unwrap()
}

pub fn is_launcher_url(url: &Url) -> bool {
    is_app_page_url(url, "index.html")
}

pub fn is_startup_url(url: &Url) -> bool {
    is_app_page_url(url, "startup.html")
}

pub fn is_app_page_url(url: &Url, page: &str) -> bool {
    let mut url = url.clone();
    url.set_query(None);
    url.set_fragment(None);
    // 2026-11-09: Tauri initially serves App("index.html") at the root URL.
    if page == "index.html" && url.path() == "/" {
        url.set_path("/index.html");
    }
    let mut expected = launcher_url();
    expected.set_path(page);
    url == expected
}

pub fn is_server_url(shell: &Shell, url: &Url) -> bool {
    shell
        .current
        .lock()
        .unwrap()
        .as_ref()
        .and_then(|current| current.url.as_ref())
        .and_then(|server| Url::parse(server).ok())
        // 2026-11-16: blob documents inherit an HTTP origin but must not receive board authority.
        .is_some_and(|server| server.scheme() == url.scheme() && server.origin() == url.origin())
}

fn opens_in_browser(url: &Url) -> bool {
    // 2026-11-11: same-origin document and reference links also request a new window.
    matches!(url.scheme(), "http" | "https") && url.origin() != launcher_url().origin()
}

pub fn open_external(app: &AppHandle, url: &Url) {
    if opens_in_browser(url) && !record_external(url) {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

/// 2026-11-09: the window smoke (tools/desktop-smoke.ts) checks that external links leave the app; with
/// DECKMATE_DESKTOP_EXTERNAL_LOG a debug build appends them to that file instead of opening the user's browser on
/// every run. Release builds compile this to `false` and never read the variable.
#[cfg(debug_assertions)]
fn record_external(url: &Url) -> bool {
    use std::io::Write;
    let Some(file) = env::var_os("DECKMATE_DESKTOP_EXTERNAL_LOG").filter(|value| !value.is_empty())
    else {
        return false;
    };
    let _ = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(file)
        .and_then(|mut log| writeln!(log, "{url}"));
    true
}

#[cfg(not(debug_assertions))]
fn record_external(_: &Url) -> bool {
    false
}

pub fn allow_navigation(app: &AppHandle, url: &Url) -> bool {
    let shell = app::state(app);
    let returning_to_launcher = (is_launcher_url(url) || is_startup_url(url))
        && shell
            .current
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|current| is_launcher_url(url) || current.url.is_some());
    if returning_to_launcher {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = app::show_launcher(&app, None).await;
        });
        return false;
    }
    let allowed = is_launcher_url(url) || is_startup_url(url) || is_server_url(&shell, url);
    if !allowed {
        open_external(app, url);
    }
    allowed
}

#[derive(Default)]
pub struct FirstShow {
    bounds_ready: AtomicBool,
    loaded: AtomicBool,
    shown: AtomicBool,
    visible: AtomicBool,
    notified: tokio::sync::Notify,
}

impl FirstShow {
    fn claim(&self, fallback: bool) -> bool {
        self.bounds_ready.load(Ordering::SeqCst)
            && (fallback || self.loaded.load(Ordering::SeqCst))
            && !self.shown.swap(true, Ordering::SeqCst)
    }

    fn show(&self, window: &WebviewWindow, fallback: bool) {
        if self.claim(fallback) {
            if let Ok(url) = window.url() {
                app::state(window.app_handle())
                    .log
                    .write(format!("main first show: {url}"));
            }
            let _ = window.as_ref().show();
            let _ = window.show();
            app::state(window.app_handle())
                .log
                .milestone("window-visible");
            self.visible.store(true, Ordering::SeqCst);
            self.notified.notify_waiters();
        }
    }
}

pub async fn wait_until_shown(app: &AppHandle) {
    let shell = app::state(app);
    loop {
        let notified = shell.first_show.notified.notified();
        if shell.first_show.visible.load(Ordering::SeqCst) {
            return;
        }
        notified.await;
    }
}

fn launcher_error_status(pending: Option<serde_json::Value>, message: &str) -> serde_json::Value {
    // 2026-11-09: a launcher fallback must not replace the project failure that caused the return.
    pending
        .filter(|status| status["phase"] == "error")
        .unwrap_or_else(
            || serde_json::json!({"phase":"error", "code":"load-failed", "message":message}),
        )
}

pub fn launcher_error(window: &WebviewWindow, message: &str) {
    let app = window.app_handle();
    let shell = app::state(app);
    shell.log.write(format!("launcher load failed: {message}"));
    let message = {
        let mut pending = shell.pending_status.lock().unwrap();
        let status = launcher_error_status(pending.take(), message);
        let message = status["message"].as_str().unwrap_or(message).to_owned();
        *pending = Some(status);
        message
    };
    shell.replay_status(app);
    // 2026-11-09: failed launcher assets must leave a visible error, not an invisible process.
    let _ = window.eval(format!(
        "if (!document.getElementById('launcher') && document.body) document.body.textContent = {};",
        serde_json::to_string(&message).unwrap()
    ));
}

pub fn title(app: &AppHandle) -> String {
    app::state(app)
        .current
        .lock()
        .unwrap()
        .as_ref()
        .filter(|current| current.url.is_some())
        .map(|current| format!("Deckmate — {}", paths::project_name(&current.folder)))
        .unwrap_or_else(|| "Deckmate".into())
}

/// 2026-11-09: WebView2 forwards Chromium switches from additional browser arguments, so a debug
/// build can expose a CDP port (DECKMATE_DESKTOP_CDP_PORT) for tools/desktop-smoke.ts to drive
/// the real window. Setting additional_browser_args replaces the wry default
/// (--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection), so the debug string keeps
/// those switches and appends the port. Debug-only by compilation: release builds replace this
/// body with None, so a release binary never reads the variable.
#[cfg(debug_assertions)]
pub fn debug_browser_args() -> Option<String> {
    let port: u16 = env::var("DECKMATE_DESKTOP_CDP_PORT").ok()?.parse().ok()?;
    if port == 0 {
        return None;
    }
    Some(format!(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
    ))
}

#[cfg(not(debug_assertions))]
pub fn debug_browser_args() -> Option<String> {
    None
}

pub fn system_dark() -> bool {
    // 2026-11-13: the application preference is readable before an HWND exists; the Windows default is light.
    !unsafe {
        windows::Win32::UI::Shell::SHRegGetBoolUSValueW(
            windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            windows::core::w!("AppsUseLightTheme"),
            false,
            true,
        )
    }
    .as_bool()
}

// 2026-11-13: the native surface must use the page's canvas token before the first web frame exists.
static CANVAS_COLORS: LazyLock<[tauri::window::Color; 2]> = LazyLock::new(|| {
    // 2026-11-13: the shared client tokens are the single palette source; a comment may precede a selector.
    let css = include_str!("../../../client/tokens.css");
    [":root", ":root.dark"].map(|selector| {
        css.split('}')
            .filter_map(|block| block.rsplit_once('{'))
            .find(|(head, _)| head.rsplit("*/").next().unwrap_or(head).trim() == selector)
            .and_then(|(_, body)| body.split_once("--canvas:"))
            .and_then(|(_, value)| value.split_once(';'))
            .expect("each canvas theme must define --canvas")
            .0
            .trim()
            .parse()
            .expect("--canvas must be a hex color")
    })
});

pub fn background_color(theme: Theme, system_dark: bool) -> tauri::window::Color {
    match theme {
        Theme::Light => CANVAS_COLORS[0],
        Theme::System if !system_dark => CANVAS_COLORS[0],
        _ => CANVAS_COLORS[1],
    }
}

fn shell_attributes(html: &str, theme: Theme, language: &str, project: Option<&str>) -> String {
    // 2026-11-13: inert attributes reach every local page before its scripts without granting splash IPC.
    let mut attributes = vec![("theme", theme.as_str()), ("lang", language)];
    if let Some(project) = project {
        attributes.extend([
            ("project", project),
            ("opening", crate::texts::text(language, "startupOpening")),
            ("return", crate::texts::text(language, "startupReturn")),
        ]);
    }
    let mut tag = String::from("<html");
    for (name, value) in attributes {
        let escaped = value
            .replace('&', "&amp;")
            .replace('"', "&quot;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('\'', "&#39;");
        tag.push_str(&format!(" data-shell-{name}=\"{escaped}\""));
    }
    html.replacen("<html", &tag, 1)
}

pub fn shell_resource(
    shell: &Shell,
    request: tauri::http::Request<Vec<u8>>,
    response: &mut tauri::http::Response<Cow<'static, [u8]>>,
) {
    if !matches!(request.uri().host(), Some("tauri.localhost" | "localhost"))
        || !matches!(
            request.uri().path(),
            "/" | "/index.html" | "/startup.html" | "/whats-new.html"
        )
    {
        return;
    }
    let settings = shell.settings.lock().unwrap();
    let project = shell
        .startup_project
        .as_deref()
        .filter(|_| request.uri().path() == "/startup.html")
        .map(paths::project_name);
    let html = shell_attributes(
        &String::from_utf8_lossy(response.body()),
        settings.theme,
        &settings.language,
        project.as_deref(),
    );
    *response.body_mut() = html.into_bytes().into();
    response
        .headers_mut()
        .remove(tauri::http::header::CONTENT_LENGTH);
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let shell = app::state(app);
    let page = if shell.startup_project.is_some() {
        "startup.html"
    } else {
        "index.html"
    };
    let theme = shell.settings.lock().unwrap().theme;
    let resource_shell = shell.clone();
    let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App(page.into()))
        .menu(crate::menu::build(app, "main")?)
        .title("Deckmate")
        .inner_size(1280.0, 820.0)
        .min_inner_size(960.0, 600.0)
        .visible(false)
        .background_color(background_color(theme, system_dark()))
        .on_web_resource_request(move |request, response| {
            shell_resource(&resource_shell, request, response);
        })
        // 2026-11-11: the native drop handler replaces WebView2's HTML file drops on Windows.
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(false)
        .on_document_title_changed(|window, _| {
            let _ = window.set_title(&title(window.app_handle()));
        })
        .on_page_load(move |window, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let app = window.app_handle();
            apply_zoom(&window);
            let _ = window.set_title(&title(app));
            let shell = app::state(app);
            if !is_server_url(&shell, payload.url()) {
                #[cfg(debug_assertions)]
                if !shell.first_show.shown.load(Ordering::SeqCst) {
                    shell.log.write(format!(
                        "main local loaded: native-visible={}",
                        window.is_visible().unwrap_or(true)
                    ));
                }
                local_page_loaded(window);
            }
        });
    let builder = match paths::debug_webview_dir() {
        Some(directory) => builder.data_directory(directory),
        None => builder,
    };
    // 2026-11-09: a first-document sample lets smoke verify hidden-until-load without a CDP attach race.
    #[cfg(debug_assertions)]
    let builder = builder.initialization_script(
        "window.__deckmateFirstLoadVisibility = { initial: document.visibilityState };\
         addEventListener('load', () => { window.__deckmateFirstLoadVisibility.atLoad = document.visibilityState; }, { once: true });"
    );
    // 2026-11-09: additional_browser_args replaces the wry defaults, so the debug string keeps
    // them instead of the replacement dropping the feature switches they disable.
    let window = match debug_browser_args() {
        Some(args) => builder.additional_browser_args(&args),
        None => builder,
    }
    .build()?;
    shell.log.milestone("window-created");
    // 2026-11-09: the session-end guard is a safety net; a tao or Windows change that breaks it must not
    // keep Deckmate from opening, so a failure is logged and the window works without it.
    if let Err(error) = crate::session_end::install(&window) {
        app::state(app)
            .log
            .write(format!("Windows session guard failed: {error}"));
    }
    // 2026-11-13: keep the WebView rendering beneath the hidden HWND so its first frame does not wait for native show.
    restore_bounds(&window)?;
    shell.first_show.bounds_ready.store(true, Ordering::SeqCst);
    shell.first_show.show(&window, false);
    let guarded_window = window.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = webview::install(&guarded_window).await {
            let app = guarded_window.app_handle();
            app::state(app).status(
                app,
                serde_json::json!({"phase":"error", "code":"load-failed", "message":error}),
            );
        }
    });
    let events_window = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            app::request_quit(events_window.app_handle());
        }
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => schedule_bounds_save(&events_window),
        _ => (),
    });
    apply_zoom(&window);
    let fallback_window = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(5)).await;
        let first_show = &shell.first_show;
        if !first_show.loaded.load(Ordering::SeqCst)
            && fallback_window
                .url()
                .is_ok_and(|url| is_launcher_url(&url) || is_startup_url(&url))
        {
            let app = fallback_window.app_handle();
            let shell = app::state(app);
            let message = crate::texts::text(&shell.language(), "launcherTimeout");
            launcher_error(&fallback_window, message);
            first_show.show(&fallback_window, true);
        }
    });
    Ok(())
}

pub fn local_page_loaded(window: WebviewWindow) {
    // 2026-11-13: a loaded document may still have pending IPC, fonts and image decoding; render it beneath the hidden native window.
    let _ = window.as_ref().show();
    tauri::async_runtime::spawn(async move {
        let shell = app::state(window.app_handle());
        let page = window.url().ok();
        let prepared = webview::wait_for_local_page(&window).await;
        if window.url().ok() != page {
            return;
        }
        if let Err(error) = prepared {
            shell
                .log
                .write(format!("local page preparation failed: {error}"));
            if window.label() == "main" && !shell.first_show.shown.load(Ordering::SeqCst) {
                let _ =
                    window.eval("document.documentElement.removeAttribute('data-paint-pending')");
                launcher_error(
                    &window,
                    crate::texts::text(&shell.language(), "launcherTimeout"),
                );
            }
        }
        if window.label() == "main" {
            shell.first_show.loaded.store(true, Ordering::SeqCst);
            shell.first_show.show(&window, false);
        } else {
            let _ = window.show();
        }
    });
}

pub fn visible_on(bounds: Bounds, area: Bounds) -> bool {
    let overlap_width = (i64::from(bounds.x) + i64::from(bounds.width))
        .min(i64::from(area.x) + i64::from(area.width))
        - i64::from(bounds.x.max(area.x));
    // 2026-11-11: a visible bottom edge cannot make an off-screen title bar draggable.
    let overlap_height = (i64::from(bounds.y) + i64::from(bounds.height.min(60)))
        .min(i64::from(area.y) + i64::from(area.height))
        - i64::from(bounds.y.max(area.y));
    overlap_width >= 120 && overlap_height >= 60
}

fn restore_bounds(window: &WebviewWindow) -> tauri::Result<()> {
    let shell = app::state(window.app_handle());
    let settings = shell.settings.lock().unwrap().clone();
    if let Some(bounds) = settings.window_bounds {
        let monitors = window.available_monitors()?;
        let areas = monitors
            .iter()
            .map(|monitor| {
                let area = monitor.work_area();
                let position = area.position.to_logical::<i32>(monitor.scale_factor());
                let size = area.size.to_logical::<u32>(monitor.scale_factor());
                Bounds {
                    x: position.x,
                    y: position.y,
                    width: size.width,
                    height: size.height,
                }
            })
            .collect::<Vec<_>>();
        let monitor_index = areas.iter().position(|area| visible_on(bounds, *area));
        let visible = monitor_index.is_some();
        if let Some(index) = monitor_index {
            let scale = monitors[index].scale_factor();
            window.set_position(tauri::PhysicalPosition::new(
                (f64::from(bounds.x) * scale).round() as i32,
                (f64::from(bounds.y) * scale).round() as i32,
            ))?;
        }
        let size = match (visible, areas.first()) {
            (false, Some(area)) => (bounds.width.min(area.width), bounds.height.min(area.height)),
            _ => (bounds.width, bounds.height),
        };
        let scale = window.scale_factor()?;
        let outer = window.outer_size()?.to_logical::<u32>(scale);
        let inner = window.inner_size()?.to_logical::<u32>(scale);
        window.set_size(tauri::LogicalSize::new(
            size.0.saturating_sub(outer.width - inner.width).max(960),
            size.1.saturating_sub(outer.height - inner.height).max(600),
        ))?;
    }
    if settings.window_maximized {
        window.maximize()?;
    }
    Ok(())
}

pub fn capture_bounds(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(true) || window.is_fullscreen().unwrap_or(true) {
        return;
    }
    let shell = app::state(window.app_handle());
    let maximized = window.is_maximized().unwrap_or(false);
    let mut settings = shell.settings.lock().unwrap();
    settings.window_maximized = maximized;
    if let Some(bounds) = webview::normal_bounds(window) {
        settings.window_bounds = Some(bounds);
    }
}

pub fn save_on_exit(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        capture_bounds(&window);
    }
    let shell = app::state(app);
    shell.bounds_generation.fetch_add(1, Ordering::SeqCst);
    let _ = shell.save();
}

fn schedule_bounds_save(window: &WebviewWindow) {
    capture_bounds(window);
    let shell = app::state(window.app_handle());
    let generation = shell.bounds_generation.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(300)).await;
        if shell.bounds_generation.load(Ordering::SeqCst) == generation
            && !shell.closing.load(Ordering::SeqCst)
        {
            let _ = shell.save();
        }
    });
}

#[derive(Default)]
pub struct Zoom(Mutex<HashMap<String, f64>>);

pub fn zoom_factor(window: &WebviewWindow) -> f64 {
    let app = window.app_handle();
    let saved = app::state(app).settings.lock().unwrap().zoom_factor;
    // 2026-11-13: zoomFactor seeds new windows; changing one open window must not change another on reload.
    *app.state::<Zoom>()
        .0
        .lock()
        .unwrap()
        .entry(window.label().into())
        .or_insert(saved)
}

pub fn forget_zoom(window: &WebviewWindow) {
    window
        .app_handle()
        .state::<Zoom>()
        .0
        .lock()
        .unwrap()
        .remove(window.label());
}

pub fn apply_zoom(window: &WebviewWindow) {
    let factor = zoom_factor(window);
    let _ = window.set_zoom(factor);
}

pub fn set_zoom(window: &WebviewWindow, factor: f64) {
    let app = window.app_handle();
    let shell = app::state(app);
    let factor = clamp_zoom(factor);
    app.state::<Zoom>()
        .0
        .lock()
        .unwrap()
        .insert(window.label().into(), factor);
    let changed = {
        let mut settings = shell.settings.lock().unwrap();
        let changed = settings.zoom_factor != factor;
        settings.zoom_factor = factor;
        changed
    };
    apply_zoom(window);
    if changed {
        let _ = shell.save();
    }
}

pub fn change_zoom(window: &WebviewWindow, delta: f64) {
    set_zoom(window, zoom_factor(window) + delta);
}

pub fn finish_load(window: &WebviewWindow, navigation: u64, result: Result<(), String>) {
    let shell = app::state(window.app_handle());
    let mut loading = shell.loading.lock().unwrap();
    if loading
        .as_ref()
        .is_some_and(|load| load.navigation == Some(navigation))
    {
        if let Some(load) = loading.take() {
            // 2026-11-09: Wry's Finished also fires for failed navigations; only success may reveal the board.
            if result.is_ok() {
                shell.first_show.loaded.store(true, Ordering::SeqCst);
                shell.first_show.show(window, false);
            }
            let _ = load.sender.send(result);
        }
    }
}

pub async fn navigate_launcher(window: &WebviewWindow) -> Result<(), String> {
    webview::board_script(window, None).await?;
    let shell = app::state(window.app_handle());
    if !shell.first_show.shown.load(Ordering::SeqCst) {
        shell.first_show.loaded.store(false, Ordering::SeqCst);
    }
    window
        .navigate(launcher_url())
        .map_err(|error| error.to_string())
}

pub async fn navigate_board(window: &WebviewWindow, url: &str) -> Result<(), String> {
    webview::install(window).await?;
    let shell = app::state(window.app_handle());
    let (sender, receiver) = tokio::sync::oneshot::channel();
    *shell.loading.lock().unwrap() = Some(app::Loading {
        url: url.into(),
        navigation: None,
        sender,
    });
    window
        .navigate(Url::parse(url).map_err(|error| error.to_string())?)
        .map_err(|error| error.to_string())?;
    match tokio::time::timeout(Duration::from_secs(20), receiver).await {
        Ok(result) => result.map_err(|error| error.to_string())?,
        Err(_) => Err(crate::texts::text(&shell.language(), "loadTimeout").into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn native_background_uses_saved_theme_before_the_window_exists() {
        let light = tauri::window::Color(240, 236, 244, 255);
        let dark = tauri::window::Color(50, 47, 64, 255);
        for system_dark in [false, true] {
            assert_eq!(background_color(Theme::Light, system_dark), light);
            assert_eq!(background_color(Theme::Dark, system_dark), dark);
        }
        assert_eq!(background_color(Theme::System, false), light);
        assert_eq!(background_color(Theme::System, true), dark);
    }

    #[test]
    fn local_pages_receive_inert_shell_preferences_before_their_blocking_script() {
        for original in [
            include_str!("../../dist/startup.html"),
            include_str!("../../dist/index.html"),
            include_str!("../../dist/whats-new.html"),
        ] {
            for theme in [Theme::Light, Theme::Dark, Theme::System] {
                for language in ["en", "ru"] {
                    let html = shell_attributes(original, theme, language, None);
                    let attributes = format!(
                        " data-shell-theme=\"{}\" data-shell-lang=\"{language}\"",
                        theme.as_str()
                    );
                    assert!(html.find(&attributes).unwrap() < html.find("<script").unwrap());
                    assert_eq!(html.replacen(&attributes, "", 1), original);
                }
            }
        }
    }

    #[test]
    fn bundled_pages_keep_the_configured_ipc_connect_policy() {
        fn connect_policy(policy: &str) -> Option<&str> {
            policy
                .split(';')
                .map(str::trim)
                .find(|directive| directive.starts_with("connect-src "))
        }
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let expected = connect_policy(config["app"]["security"]["csp"].as_str().unwrap());
        assert_eq!(
            expected,
            Some("connect-src 'self' ipc: http://ipc.localhost")
        );
        for html in [
            include_str!("../../dist/index.html"),
            include_str!("../../dist/startup.html"),
            include_str!("../../dist/whats-new.html"),
        ] {
            let policy = html
                .split("http-equiv=\"Content-Security-Policy\" content=\"")
                .nth(1)
                .unwrap()
                .split('"')
                .next()
                .unwrap();
            assert_eq!(connect_policy(policy), expected);
        }
    }

    #[test]
    fn browser_links_include_local_documents_but_never_bundled_pages_or_other_schemes() {
        for url in [
            "https://example.com/guide",
            "http://127.0.0.1:4318/api/file?source=live&path=guide.pdf",
            "http://127.0.0.1:4318/r/c-1234567890?source=live",
        ] {
            assert!(opens_in_browser(&url.parse().unwrap()), "{url}");
        }
        for url in [
            "http://tauri.localhost/",
            "http://tauri.localhost/index.html?project#start",
            "file:///C:/Windows/win.ini",
            "javascript:alert(1)",
            "data:text/html,test",
            "mailto:test@example.com",
        ] {
            assert!(!opens_in_browser(&url.parse().unwrap()), "{url}");
        }
    }

    #[test]
    fn launcher_failure_preserves_the_original_project_error() {
        let original = serde_json::json!({
            "phase": "error", "code": "start-failed", "path": "C:\\demo",
            "message": "CreateProcess failed (os error 267)"
        });
        assert_eq!(
            launcher_error_status(Some(original.clone()), "WebView2 9"),
            original
        );
    }
    #[test]
    fn launcher_failure_replaces_only_non_error_statuses() {
        let expected = serde_json::json!({
            "phase": "error", "code": "load-failed", "message": "WebView2 7"
        });
        for pending in [None, Some(serde_json::json!({"phase": "starting"}))] {
            assert_eq!(launcher_error_status(pending, "WebView2 7"), expected);
        }
    }
    #[test]
    fn first_show_waits_for_bounds_and_load_or_timeout_and_runs_once() {
        let show = FirstShow::default();
        assert!(!show.claim(false));
        show.loaded.store(true, Ordering::SeqCst);
        assert!(!show.claim(false));
        show.bounds_ready.store(true, Ordering::SeqCst);
        assert!(show.claim(false));
        assert!(!show.claim(false));
        assert!(!show.claim(true));
        let fallback = FirstShow::default();
        assert!(!fallback.claim(true));
        fallback.bounds_ready.store(true, Ordering::SeqCst);
        assert!(!fallback.claim(false));
        assert!(fallback.claim(true));
        fallback.loaded.store(true, Ordering::SeqCst);
        assert!(!fallback.claim(false));
    }
    #[test]
    fn startup_page_can_show_without_server_and_has_no_launcher_authority() {
        let url = "http://tauri.localhost/startup.html".parse().unwrap();
        assert!(is_startup_url(&url));
        assert!(!is_launcher_url(&url));
        assert!(!is_startup_url(
            &"http://tauri.localhost.evil/startup.html".parse().unwrap()
        ));
        let show = FirstShow::default();
        show.bounds_ready.store(true, Ordering::SeqCst);
        show.loaded.store(true, Ordering::SeqCst);
        assert!(show.claim(false));
        let html = include_str!("../../dist/startup.html");
        assert!(html.find("src=\"theme.js\"").unwrap() < html.find("rel=\"stylesheet\"").unwrap());
        let scripts: Vec<_> = html
            .split("<script")
            .skip(1)
            .map(|part| part.split_once("</script>").unwrap().0.trim())
            .collect();
        assert_eq!(scripts.len(), 3);
        assert_eq!(scripts[0], "src=\"theme.js\">");
        assert_eq!(scripts[1], "src=\"page-ready.js\">");
        assert!(scripts[2].contains("type=\"module\""));
        assert!(scripts[2].contains("src=\"./assets/startup"));
        assert!(!html.contains("unsafe-inline"));
        assert!(!html.contains("<style"));
        for subset in ["latin", "cyrillic"] {
            assert!(html.contains(&format!(
                "rel=\"preload\" href=\"./assets/SourceSans3-{subset}-wght-"
            )));
        }
    }
    #[test]
    fn startup_names_and_localized_copy_use_escaped_shell_attributes() {
        for language in ["en", "ru"] {
            let original = include_str!("../../../client/desktop/startup.html");
            let html = shell_attributes(original, Theme::Dark, language, Some("Проект \"<>&'"));
            assert!(html.contains(" data-shell-project=\"Проект &quot;&lt;&gt;&amp;&#39;\""));
            assert!(html.contains(&format!(" data-shell-lang=\"{language}\"")));
            assert!(html.contains(&format!(
                " data-shell-opening=\"{}\"",
                crate::texts::text(language, "startupOpening")
            )));
            assert!(html.contains(&format!(
                " data-shell-return=\"{}\"",
                crate::texts::text(language, "startupReturn")
            )));
            let insertion = original.find("<html").unwrap() + "<html".len();
            assert_eq!(&html[..insertion], &original[..insertion]);
            assert_eq!(
                &html[insertion + html.len() - original.len()..],
                &original[insertion..]
            );
        }
    }
    #[cfg(debug_assertions)]
    #[test]
    fn debug_cdp_port_keeps_wry_defaults_and_rejects_bad_ports() {
        // 2026-11-09: only this test reads DECKMATE_DESKTOP_CDP_PORT, so mutating the process
        // environment is safe under cargo's parallel test runner.
        let original = env::var_os("DECKMATE_DESKTOP_CDP_PORT");
        env::set_var("DECKMATE_DESKTOP_CDP_PORT", "9777");
        let args = debug_browser_args().expect("a valid port parses");
        assert!(args.starts_with("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection "));
        assert!(args.ends_with("--remote-debugging-port=9777"));
        for invalid in ["", "0", "not-a-port", "70000"] {
            env::set_var("DECKMATE_DESKTOP_CDP_PORT", invalid);
            assert!(debug_browser_args().is_none(), "{invalid:?}");
        }
        match original {
            Some(value) => env::set_var("DECKMATE_DESKTOP_CDP_PORT", value),
            None => env::remove_var("DECKMATE_DESKTOP_CDP_PORT"),
        }
    }
    #[test]
    fn restore_requires_a_visible_title_sized_area() {
        let area = Bounds {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        assert!(visible_on(
            Bounds {
                x: 1800,
                y: 1020,
                width: 1280,
                height: 820
            },
            area
        ));
        assert!(!visible_on(
            Bounds {
                x: 1801,
                y: 1020,
                width: 1280,
                height: 820
            },
            area
        ));
        assert!(!visible_on(
            Bounds {
                x: 1800,
                y: 1021,
                width: 1280,
                height: 820
            },
            area
        ));
    }
    #[test]
    fn restore_rejects_a_visible_bottom_edge_when_the_title_bar_is_offscreen() {
        let area = Bounds {
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
        };
        assert!(!visible_on(
            Bounds {
                x: 0,
                y: -700,
                width: 1280,
                height: 820,
            },
            area,
        ));
        assert!(visible_on(
            Bounds {
                x: 0,
                y: -1080,
                width: 1280,
                height: 820,
            },
            Bounds { y: -1080, ..area },
        ));
    }
    #[test]
    fn launcher_url_does_not_accept_other_bundled_pages() {
        assert!(is_launcher_url(&"http://tauri.localhost/".parse().unwrap()));
        assert!(is_launcher_url(
            &"http://tauri.localhost/index.html?x#test".parse().unwrap()
        ));
        assert!(!is_launcher_url(
            &"http://tauri.localhost/other.html".parse().unwrap()
        ));
        assert!(!is_launcher_url(
            &"http://tauri.localhost.evil/index.html".parse().unwrap()
        ));
    }
}
