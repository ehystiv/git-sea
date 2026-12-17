//! Opening a file of the working copy, or one of its lines, in the user's editor. The editor is
//! only started: git-sea never writes the file.

use std::ffi::OsString;
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::error::AppError;
use crate::process;

/// The editors git-sea knows how to open at a line.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Editor {
    VsCode,
    VsCodium,
    Cursor,
    Zed,
    Sublime,
}

/// The editor the user picked in the settings.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", content = "value")]
pub enum EditorChoice {
    /// `$VISUAL` or `$EDITOR` when it names a known editor, else the first known one installed,
    /// else the app the system opens the file with.
    Auto,
    Known(Editor),
    /// The app the system opens the file with; it does not go to the line.
    System,
    /// A command line, with `{file}` and `{line}` replaced; the file is added at the end when
    /// `{file}` is missing.
    Custom(String),
}

/// What the settings show: which known editors are installed, and the one `Auto` picks.
#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct EditorsStatus {
    pub installed: Vec<Editor>,
    pub auto: Option<Editor>,
}

/// How an editor's command line asks for a line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum LineStyle {
    /// `--goto file:line` (VS Code and its forks).
    Goto,
    /// `file:line` (Zed, Sublime Text).
    Suffix,
}

const ALL: [Editor; 5] = [
    Editor::VsCode,
    Editor::Cursor,
    Editor::Zed,
    Editor::Sublime,
    Editor::VsCodium,
];

impl Editor {
    /// The names of its command, the first one preferred.
    fn programs(self) -> &'static [&'static str] {
        match self {
            Editor::VsCode => &["code"],
            Editor::VsCodium => &["codium"],
            Editor::Cursor => &["cursor"],
            Editor::Zed => &["zed", "zeditor"],
            Editor::Sublime => &["subl"],
        }
    }

    fn style(self) -> LineStyle {
        match self {
            Editor::VsCode | Editor::VsCodium | Editor::Cursor => LineStyle::Goto,
            Editor::Zed | Editor::Sublime => LineStyle::Suffix,
        }
    }

    /// Where the command is when it is not on PATH: inside the app on macOS, in the install
    /// folder on Windows.
    fn fallbacks(self) -> Vec<PathBuf> {
        #[cfg(target_os = "macos")]
        {
            let paths: &[&str] = match self {
                Editor::VsCode => {
                    &["/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"]
                }
                Editor::VsCodium => {
                    &["/Applications/VSCodium.app/Contents/Resources/app/bin/codium"]
                }
                Editor::Cursor => &["/Applications/Cursor.app/Contents/Resources/app/bin/cursor"],
                Editor::Zed => &["/Applications/Zed.app/Contents/MacOS/cli"],
                Editor::Sublime => {
                    &["/Applications/Sublime Text.app/Contents/SharedSupport/bin/subl"]
                }
            };
            let home = std::env::var_os("HOME").map(PathBuf::from);
            paths
                .iter()
                .flat_map(|p| {
                    let user = home.as_ref().map(|h| h.join(p.trim_start_matches('/')));
                    std::iter::once(PathBuf::from(p)).chain(user)
                })
                .collect()
        }
        #[cfg(windows)]
        {
            let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
            let program_files = PathBuf::from(r"C:\Program Files");
            let mut paths = Vec::new();
            let (user, system): (&[&str], &[&str]) = match self {
                Editor::VsCode => (
                    &[r"Programs\Microsoft VS Code\bin\code.cmd"],
                    &[r"Microsoft VS Code\bin\code.cmd"],
                ),
                Editor::VsCodium => (
                    &[r"Programs\VSCodium\bin\codium.cmd"],
                    &[r"VSCodium\bin\codium.cmd"],
                ),
                Editor::Cursor => (&[r"Programs\cursor\resources\app\bin\cursor.cmd"], &[]),
                Editor::Zed => (&[r"Programs\Zed\bin\zed.exe"], &[r"Zed\bin\zed.exe"]),
                Editor::Sublime => (&[], &[r"Sublime Text\subl.exe"]),
            };
            if let Some(local) = &local {
                paths.extend(user.iter().map(|p| local.join(p)));
            }
            paths.extend(system.iter().map(|p| program_files.join(p)));
            paths
        }
        #[cfg(not(any(target_os = "macos", windows)))]
        {
            let _ = self;
            Vec::new()
        }
    }

    /// Its installed command, if any.
    fn find(self) -> Option<PathBuf> {
        self.programs()
            .iter()
            .find_map(|name| process::find_launcher(name))
            .or_else(|| self.fallbacks().into_iter().find(|p| p.is_file()))
    }
}

/// The known editor a command line such as `$EDITOR` names, by its program's file name:
/// `code --wait` and `/usr/local/bin/zed` are recognised, `vim` is not (it needs a terminal).
fn editor_named(command: &str) -> Option<Editor> {
    let program = split_command(command).ok()?.into_iter().next()?;
    // Split by hand: a Windows path in `$EDITOR` is read alike on every system.
    let name = program
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(&program)
        .to_ascii_lowercase();
    let name = name
        .strip_suffix(".exe")
        .or_else(|| name.strip_suffix(".cmd"))
        .unwrap_or(&name);
    ALL.into_iter()
        .find(|editor| editor.programs().contains(&name))
}

/// The editor `Auto` opens: the one `$VISUAL` or `$EDITOR` names, if installed, else the first
/// known one installed.
fn auto_editor() -> Option<(Editor, PathBuf)> {
    let from_env = ["VISUAL", "EDITOR"]
        .iter()
        .filter_map(|var| std::env::var(var).ok())
        .filter_map(|value| editor_named(&value));
    from_env
        .chain(ALL)
        .find_map(|editor| editor.find().map(|path| (editor, path)))
}

/// Which known editors are installed, for the settings.
pub fn editors_status() -> EditorsStatus {
    EditorsStatus {
        installed: ALL.into_iter().filter(|e| e.find().is_some()).collect(),
        auto: auto_editor().map(|(editor, _)| editor),
    }
}

/// The arguments that open `file`, at `line` when given, in an editor with this line style.
fn editor_args(style: LineStyle, file: &Path, line: Option<u32>) -> Vec<OsString> {
    match (line, style) {
        (None, _) => vec![file.as_os_str().to_owned()],
        (Some(line), LineStyle::Goto) => vec!["--goto".into(), with_line(file, line)],
        (Some(line), LineStyle::Suffix) => vec![with_line(file, line)],
    }
}

fn with_line(file: &Path, line: u32) -> OsString {
    let mut arg = file.as_os_str().to_owned();
    arg.push(format!(":{line}"));
    arg
}

/// Splits a command line into words, at whitespace outside double quotes; quotes are removed.
/// No shell runs it: `$VAR`, `|` and the like are plain text.
fn split_command(command: &str) -> Result<Vec<String>, AppError> {
    let mut words = Vec::new();
    let mut word = String::new();
    let mut quoted = false;
    let mut started = false;
    for c in command.chars() {
        match c {
            '"' => {
                quoted = !quoted;
                started = true;
            }
            c if c.is_whitespace() && !quoted => {
                if started {
                    words.push(std::mem::take(&mut word));
                    started = false;
                }
            }
            c => {
                word.push(c);
                started = true;
            }
        }
    }
    if quoted {
        return Err(AppError::Internal(format!(
            "unclosed quote in the editor command: {command}"
        )));
    }
    if started {
        words.push(word);
    }
    Ok(words)
}

/// The program and arguments of a custom editor command: `{file}` and `{line}` are replaced in
/// every word (`{line}` by 1 when no line is asked for), and the file is added at the end when
/// no word has `{file}`.
fn custom_command(
    template: &str,
    file: &Path,
    line: Option<u32>,
) -> Result<(String, Vec<OsString>), AppError> {
    let mut words = split_command(template)?.into_iter();
    let program = words
        .next()
        .ok_or_else(|| AppError::Internal("the editor command is empty".into()))?;
    let file_text = file.to_string_lossy();
    let line_text = line.unwrap_or(1).to_string();
    let mut has_file = false;
    let mut args: Vec<OsString> = words
        .map(|word| {
            if word == "{file}" {
                has_file = true;
                // Kept as an OsString, so a path that is not UTF-8 reaches the editor intact.
                return file.as_os_str().to_owned();
            }
            has_file |= word.contains("{file}");
            word.replace("{file}", &file_text)
                .replace("{line}", &line_text)
                .into()
        })
        .collect();
    if !has_file {
        args.push(file.as_os_str().to_owned());
    }
    Ok((program, args))
}

/// The file at `path` (relative, `/`-separated, as the commands give it) in the working copy at
/// `workdir`. Refuses paths that leave it, and files it does not have.
pub fn file_in_workdir(workdir: &Path, path: &str) -> Result<PathBuf, AppError> {
    let relative = Path::new(path);
    let inside = !path.is_empty()
        && relative
            .components()
            .all(|component| matches!(component, Component::Normal(_)));
    if !inside {
        return Err(AppError::Internal(format!(
            "not a path inside the repository: {path}"
        )));
    }
    // Joined a component at a time, so the path has the system's separators (`\\` on Windows,
    // which `explorer` needs).
    let file = relative
        .components()
        .fold(workdir.to_path_buf(), |file, part| file.join(part));
    if !file.exists() {
        return Err(AppError::PathNotFound(file.to_string_lossy().into_owned()));
    }
    Ok(file)
}

/// Opens `file` (an absolute path) at `line` with the chosen editor, without waiting for it.
pub fn open(choice: &EditorChoice, file: &Path, line: Option<u32>) -> Result<(), AppError> {
    let (program, args): (PathBuf, Vec<OsString>) = match choice {
        EditorChoice::Auto => match auto_editor() {
            Some((editor, path)) => (path, editor_args(editor.style(), file, line)),
            None => return open_with_system(file),
        },
        EditorChoice::Known(editor) => {
            let path = editor
                .find()
                .ok_or_else(|| AppError::EditorNotFound(editor.programs()[0].to_owned()))?;
            (path, editor_args(editor.style(), file, line))
        }
        EditorChoice::System => return open_with_system(file),
        EditorChoice::Custom(template) => {
            let (program, args) = custom_command(template, file, line)?;
            let path = if Path::new(&program).is_absolute() {
                PathBuf::from(&program)
            } else {
                process::find_launcher(&program)
                    .ok_or_else(|| AppError::EditorNotFound(program.clone()))?
            };
            (path, args)
        }
    };
    spawn(
        process::command(&program)
            .args(args)
            .current_dir(parent_dir(file)),
    )
}

fn open_with_system(file: &Path) -> Result<(), AppError> {
    process::open_path(file).map_err(|err| AppError::Internal(err.to_string()))
}

fn parent_dir(file: &Path) -> &Path {
    file.parent().unwrap_or(file)
}

/// Starts the editor and reaps it in the background, so it leaves no zombie process.
fn spawn(command: &mut std::process::Command) -> Result<(), AppError> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|err| AppError::Internal(err.to_string()))?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(args: &[OsString]) -> Vec<String> {
        args.iter()
            .map(|a| a.to_string_lossy().into_owned())
            .collect()
    }

    #[test]
    fn vs_code_goes_to_a_line_with_goto() {
        let file = Path::new("/repo/src/main.rs");
        assert_eq!(
            strings(&editor_args(LineStyle::Goto, file, Some(12))),
            ["--goto", "/repo/src/main.rs:12"]
        );
        assert_eq!(
            strings(&editor_args(LineStyle::Suffix, file, Some(3))),
            ["/repo/src/main.rs:3"]
        );
        assert_eq!(
            strings(&editor_args(LineStyle::Goto, file, None)),
            ["/repo/src/main.rs"]
        );
    }

    #[test]
    fn recognises_editors_by_their_program() {
        assert_eq!(editor_named("code --wait"), Some(Editor::VsCode));
        assert_eq!(editor_named("/usr/local/bin/zed"), Some(Editor::Zed));
        assert_eq!(editor_named("zeditor"), Some(Editor::Zed));
        assert_eq!(editor_named("subl -w"), Some(Editor::Sublime));
        assert_eq!(
            editor_named(r#""C:\Users\me\code.cmd" --wait"#),
            Some(Editor::VsCode)
        );
        assert_eq!(editor_named("vim"), None);
        assert_eq!(editor_named(""), None);
    }

    #[test]
    fn splits_commands_at_spaces_outside_quotes() {
        assert_eq!(
            split_command(r#"  "/Applications/My Editor.app/bin/ed"  --line {line} {file} "#)
                .unwrap(),
            [
                "/Applications/My Editor.app/bin/ed",
                "--line",
                "{line}",
                "{file}"
            ]
        );
        assert_eq!(split_command(r#"ed """#).unwrap(), ["ed", ""]);
        assert!(split_command(r#"ed "open"#).is_err());
    }

    #[test]
    fn custom_commands_get_the_file_and_line() {
        let file = Path::new("/repo/a b.txt");
        let (program, args) = custom_command("idea --line {line} {file}", file, Some(7)).unwrap();
        assert_eq!(program, "idea");
        assert_eq!(strings(&args), ["--line", "7", "/repo/a b.txt"]);

        let (_, args) = custom_command("hx {file}:{line}", file, None).unwrap();
        assert_eq!(strings(&args), ["/repo/a b.txt:1"]);

        let (program, args) = custom_command("kate", file, Some(2)).unwrap();
        assert_eq!(program, "kate");
        assert_eq!(strings(&args), ["/repo/a b.txt"]);

        assert!(custom_command("   ", file, None).is_err());
    }

    #[test]
    fn refuses_paths_outside_the_working_copy() {
        let dir = std::env::temp_dir().join(format!("git-sea-editor-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("src")).unwrap();
        std::fs::write(dir.join("src/a.txt"), "a").unwrap();

        assert_eq!(
            file_in_workdir(&dir, "src/a.txt").unwrap(),
            dir.join("src/a.txt")
        );
        assert!(matches!(
            file_in_workdir(&dir, "src/gone.txt"),
            Err(AppError::PathNotFound(_))
        ));
        for bad in [
            "../a.txt",
            "src/../../a.txt",
            "/etc/passwd",
            "",
            "./src/a.txt",
        ] {
            assert!(
                matches!(file_in_workdir(&dir, bad), Err(AppError::Internal(_))),
                "{bad}"
            );
        }
        let _ = std::fs::remove_dir_all(&dir);
    }
}
