//! Tokens for the CI services' APIs: the ones the GitHub and GitLab CLIs (`gh`, `glab`) are
//! logged in with, or one saved from the app in the system keychain (the macOS Keychain, the
//! Secret Service on Linux, the Credential Manager on Windows). Tokens never leave this module
//! except as an HTTP header to the service they belong to.

use std::process::Stdio;

use serde::Serialize;
use specta::Type;

use super::CiProvider;

/// Keychain service the tokens are saved under; the account is told by `account`.
const KEYCHAIN_SERVICE: &str = "git-sea";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
pub enum CiAuthSource {
    /// The provider's command line tool (`gh`, `glab`).
    Cli,
    Keychain,
    /// No token: only public projects can be read.
    Anonymous,
}

/// The token to call `provider` on `host` with, and where it came from. The CLI wins over the
/// Keychain, so logging in or out there is reflected here.
pub fn token(provider: CiProvider, host: &str) -> Option<(String, CiAuthSource)> {
    if let Some(token) = cli_token(provider, host) {
        return Some((token, CiAuthSource::Cli));
    }
    keychain_get(provider, host).map(|t| (t, CiAuthSource::Keychain))
}

/// The Keychain account of the token for `provider` on `host`. GitHub and GitLab also run on
/// other servers, whose names come from the repository's remote: a token is only sent to the server
/// it was saved for, never to another one that a repository names.
fn account(provider: CiProvider, host: &str) -> String {
    match (provider, host) {
        (CiProvider::GitHub, "github.com") | (CiProvider::GitLab, "gitlab.com") => {
            provider.key().to_owned()
        }
        (CiProvider::GitHub | CiProvider::GitLab, _) => format!("{}@{host}", provider.key()),
        // The other services have one address, whatever the remote.
        _ => provider.key().to_owned(),
    }
}

fn cli_token(provider: CiProvider, host: &str) -> Option<String> {
    let (program, args): (&str, Vec<&str>) = match provider {
        CiProvider::GitHub => ("gh", vec!["auth", "token", "--hostname", host]),
        CiProvider::GitLab => ("glab", vec!["config", "get", "token", "--host", host]),
        _ => return None,
    };
    let path = crate::process::find(program)?;
    let mut command = crate::process::command(path);
    for name in unrelated_tokens(provider, host, |name| std::env::var(name).ok()) {
        command.env_remove(name);
    }
    let output = command
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let token = String::from_utf8(output.stdout).ok()?.trim().to_owned();
    (!token.is_empty() && !token.contains(char::is_whitespace)).then_some(token)
}

/// Environment variables holding a token that `gh` and `glab` would give out for `host` although
/// nothing says it belongs there: they do so for any server, even one only a remote names.
fn unrelated_tokens(
    provider: CiProvider,
    host: &str,
    env: impl Fn(&str) -> Option<String>,
) -> &'static [&'static str] {
    let (own_host, names): (&str, &[&str]) = match provider {
        CiProvider::GitHub => (
            "GH_HOST",
            &["GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"],
        ),
        CiProvider::GitLab if host != "gitlab.com" => (
            "GITLAB_HOST",
            &["GITLAB_TOKEN", "GITLAB_ACCESS_TOKEN", "OAUTH_TOKEN"],
        ),
        _ => return &[],
    };
    // `GITLAB_HOST` can be a whole address.
    let named = env(own_host).is_some_and(|value| {
        let value = value.trim_start_matches("https://").trim_end_matches('/');
        value.eq_ignore_ascii_case(host)
    });
    if named { &[] } else { names }
}

/// Whether the provider's command line tool is installed, for a hint in the UI.
pub fn has_cli(provider: CiProvider) -> bool {
    match provider {
        CiProvider::GitHub => crate::process::find("gh").is_some(),
        CiProvider::GitLab => crate::process::find("glab").is_some(),
        _ => false,
    }
}

#[cfg(target_os = "macos")]
pub fn keychain_get(provider: CiProvider, host: &str) -> Option<String> {
    let bytes = security_framework::passwords::get_generic_password(
        KEYCHAIN_SERVICE,
        &account(provider, host),
    )
    .ok()?;
    String::from_utf8(bytes).ok().filter(|t| !t.is_empty())
}

#[cfg(target_os = "macos")]
pub fn keychain_set(provider: CiProvider, host: &str, token: &str) -> Result<(), String> {
    security_framework::passwords::set_generic_password(
        KEYCHAIN_SERVICE,
        &account(provider, host),
        token.as_bytes(),
    )
    .map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
pub fn keychain_delete(provider: CiProvider, host: &str) -> Result<(), String> {
    match security_framework::passwords::delete_generic_password(
        KEYCHAIN_SERVICE,
        &account(provider, host),
    ) {
        Ok(()) => Ok(()),
        // Nothing saved: nothing to delete.
        Err(e) if e.code() == -25300 => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// The system store as keyring-core's default, set up once: the Secret Service (GNOME Keyring,
/// KWallet) on Linux, the Credential Manager on Windows.
#[cfg(any(target_os = "linux", target_os = "windows"))]
fn keyring_entry(provider: CiProvider, host: &str) -> Result<keyring_core::Entry, String> {
    static STORE: std::sync::OnceLock<Result<(), String>> = std::sync::OnceLock::new();
    STORE
        .get_or_init(|| {
            #[cfg(target_os = "linux")]
            let store = zbus_secret_service_keyring_store::Store::new();
            #[cfg(target_os = "windows")]
            let store = windows_native_keyring_store::Store::new();
            store
                .map(|store| keyring_core::set_default_store(store))
                .map_err(|e| {
                    format!(
                        "{}: {e}",
                        crate::i18n::tr("keychain not available", "portachiavi non disponibile")
                    )
                })
        })
        .clone()?;
    keyring_core::Entry::new(KEYCHAIN_SERVICE, &account(provider, host)).map_err(|e| e.to_string())
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
pub fn keychain_get(provider: CiProvider, host: &str) -> Option<String> {
    let token = keyring_entry(provider, host).ok()?.get_password().ok()?;
    (!token.is_empty()).then_some(token)
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
pub fn keychain_set(provider: CiProvider, host: &str, token: &str) -> Result<(), String> {
    keyring_entry(provider, host)?
        .set_password(token)
        .map_err(|e| e.to_string())
}

#[cfg(any(target_os = "linux", target_os = "windows"))]
pub fn keychain_delete(provider: CiProvider, host: &str) -> Result<(), String> {
    match keyring_entry(provider, host)?.delete_credential() {
        // Nothing saved: nothing to delete.
        Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
pub fn keychain_get(_provider: CiProvider, _host: &str) -> Option<String> {
    None
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
pub fn keychain_set(_provider: CiProvider, _host: &str, _token: &str) -> Result<(), String> {
    Err(crate::i18n::tr(
        "the keychain is only available on macOS, Linux and Windows",
        "il portachiavi è disponibile solo su macOS, Linux e Windows",
    ))
}

#[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
pub fn keychain_delete(_provider: CiProvider, _host: &str) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_token_in_the_environment_goes_only_to_its_server() {
        let host = |value: &'static str| move |_: &str| Some(value.to_owned());
        let none = |_: &str| None;
        assert!(unrelated_tokens(CiProvider::GitLab, "gitlab.com", none).is_empty());
        assert!(!unrelated_tokens(CiProvider::GitLab, "gitlab.other.net", none).is_empty());
        assert!(
            unrelated_tokens(
                CiProvider::GitLab,
                "gitlab.example.com",
                host("https://gitlab.example.com/")
            )
            .is_empty()
        );
        assert!(
            !unrelated_tokens(
                CiProvider::GitHub,
                "github.other.net",
                host("ghe.example.com")
            )
            .is_empty()
        );
    }

    #[test]
    fn a_token_belongs_to_the_server_it_was_saved_for() {
        assert_eq!(account(CiProvider::GitHub, "github.com"), "github");
        assert_eq!(account(CiProvider::GitLab, "gitlab.com"), "gitlab");
        assert_eq!(
            account(CiProvider::GitLab, "gitlab.example.com"),
            "gitlab@gitlab.example.com"
        );
        assert_ne!(
            account(CiProvider::GitHub, "github.example.net"),
            account(CiProvider::GitHub, "github.com")
        );
        // CircleCI is always at circleci.com, wherever the code is.
        assert_eq!(account(CiProvider::CircleCi, "bitbucket.org"), "circleci");
    }
}
