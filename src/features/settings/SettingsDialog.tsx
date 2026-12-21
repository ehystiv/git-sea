import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { commands } from "../../lib/bindings";
import { formatBytes } from "../../lib/format";
import { useAppVersion } from "../updates/UpdateDialog";
import { useUpdates } from "../updates/updatesStore";
import { LANGUAGE_CHOICES, languageName, parseChoice, useLanguage, useSystemLanguage, useT, type LanguageChoice } from "../../lib/i18n";
import { useAutoFetch } from "../../lib/autoFetch";
import { useNotifications } from "../notifications/notificationsStore";
import { IS_MAC } from "../../lib/platform";
import { useTheme } from "../../lib/theme";
import { CONTRAST_MODES, THEME_MODES, type ContrastMode, type ThemeMode } from "../../lib/themeLogic";
import { useFocusPause } from "../../lib/windowFocus";
import { copyText } from "../../lib/clipboard";
import { formatDiagnostics } from "./diagnostics";
import { useTabs } from "../../app/tabsStore";
import { normalizePath } from "../../app/tabsLogic";
import { isHttps, parseProjects, trackerUrl } from "../details/messageLinks";
import { useTrackers } from "../details/trackersStore";
import { useOnboarding } from "../onboarding/onboardingStore";
import { useSettings } from "./settingsStore";
import { EDITORS, editorName } from "../editor/editor";
import { useEditorChoice } from "../editor/editorStore";
import { useEditorsStatus } from "../editor/useEditor";
import type { EditorChoice } from "../../lib/bindings";
import styles from "./SettingsDialog.module.css";

/** Past this many choices the language picker is a menu: one row of buttons would not fit. */
const MAX_SEGMENTS = 4;

/** App settings: language and theme. Opened from the title bar, the native menu (⌘,) and the palette. */
export function SettingsDialog() {
  const open = useSettings((s) => s.open);
  const setOpen = useSettings((s) => s.setOpen);
  if (!open) return null;
  return <Dialog onClose={() => setOpen(false)} />;
}

function Dialog({ onClose }: { onClose: () => void }) {
  const m = useT();
  const choice = useLanguage((s) => s.choice);
  const setChoice = useLanguage((s) => s.setChoice);
  const system = useSystemLanguage();
  const themeMode = useTheme((s) => s.mode);
  const setTheme = useTheme((s) => s.setMode);
  const contrast = useTheme((s) => s.contrast);
  const setContrast = useTheme((s) => s.setContrast);
  const autoFetch = useAutoFetch((s) => s.autoFetch);
  const setAutoFetch = useAutoFetch((s) => s.setAutoFetch);
  const pauseUnfocused = useFocusPause((s) => s.pauseUnfocused);
  const setPauseUnfocused = useFocusPause((s) => s.setPauseUnfocused);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const languageLabel = (c: LanguageChoice) => (c === "system" ? m.language.system(languageName(system)) : languageName(c));
  const themeLabel: Record<ThemeMode, string> = { system: m.settings.themeSystem, light: m.settings.themeLight, dark: m.settings.themeDark };
  const contrastLabel: Record<ContrastMode, string> = { system: m.settings.contrastSystem, standard: m.settings.contrastStandard, high: m.settings.contrastHigh };

  return (
    <div className={styles.backdrop} onMouseDown={onClose}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="settings-title" onMouseDown={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <h2 id="settings-title">{m.settings.title}</h2>
          <button type="button" className={styles.close} aria-label={m.settings.close} title={m.settings.close} onClick={onClose}>
            ×
          </button>
        </header>

        <section className={styles.row}>
          <h3 id="settings-language">{m.settings.language}</h3>
          {LANGUAGE_CHOICES.length <= MAX_SEGMENTS ? (
            <Segmented labelledBy="settings-language" options={LANGUAGE_CHOICES} value={choice} label={languageLabel} onChange={setChoice} autoFocus />
          ) : (
            <select className={styles.select} aria-labelledby="settings-language" value={choice} onChange={(e) => setChoice(parseChoice(e.target.value))} autoFocus>
              {LANGUAGE_CHOICES.map((c) => (
                <option key={c} value={c}>
                  {languageLabel(c)}
                </option>
              ))}
            </select>
          )}
          <p className={styles.hint}>{m.settings.languageHint}</p>
        </section>

        <section className={styles.row}>
          <h3 id="settings-theme">{m.settings.theme}</h3>
          <Segmented labelledBy="settings-theme" options={THEME_MODES} value={themeMode} label={(mode) => themeLabel[mode]} onChange={setTheme} />
        </section>

        <section className={styles.row}>
          <h3 id="settings-contrast">{m.settings.contrast}</h3>
          <Segmented labelledBy="settings-contrast" options={CONTRAST_MODES} value={contrast} label={(mode) => contrastLabel[mode]} onChange={setContrast} />
          <p className={styles.hint}>{m.settings.contrastHint}</p>
        </section>

        <section className={styles.row}>
          <h3>{m.settings.animations}</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={pauseUnfocused} onChange={(e) => setPauseUnfocused(e.target.checked)} />
            {m.settings.pauseUnfocused}
          </label>
          <p className={styles.hint}>{m.settings.pauseUnfocusedHint}</p>
        </section>

        <section className={styles.row}>
          <h3>{m.settings.remote}</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={autoFetch} onChange={(e) => setAutoFetch(e.target.checked)} />
            {m.settings.autoFetch}
          </label>
          <p className={styles.hint}>{m.settings.autoFetchHint}</p>
        </section>

        <NotificationsSection />

        <EditorSection />

        <TrackerSection />

        <UpdatesSection />

        <ShellCommandSection />

        <CacheSection />

        <TourSection onShow={onClose} />

        <DiagnosticsSection />
      </div>
    </div>
  );
}

/** System notifications about the user's branches. */
function NotificationsSection() {
  const m = useT();
  const enabled = useNotifications((s) => s.enabled);
  const denied = useNotifications((s) => s.denied);
  const setEnabled = useNotifications((s) => s.setEnabled);
  return (
    <section className={styles.row}>
      <h3>{m.notifications.title}</h3>
      <label className={styles.check}>
        <input type="checkbox" checked={enabled} onChange={(e) => void setEnabled(e.target.checked)} />
        {m.notifications.enable}
      </label>
      <p className={styles.hint}>{denied ? m.notifications.denied : m.notifications.hint}</p>
    </section>
  );
}

/** The editor that opens files of the working copy. */
function EditorSection() {
  const m = useT();
  const choice = useEditorChoice((s) => s.choice);
  const setChoice = useEditorChoice((s) => s.setChoice);
  const status = useEditorsStatus();
  // Kept while another choice is picked, so the command is not lost.
  const [command, setCommand] = useState(choice.kind === "Custom" ? choice.value : "");
  const installed = status.data?.installed;
  const auto = status.data?.auto ?? null;

  const value = choice.kind === "Known" ? `Known:${choice.value}` : choice.kind;
  function pick(next: string) {
    const editor = EDITORS.find((e) => next === `Known:${e}`);
    const picked: EditorChoice = editor
      ? { kind: "Known", value: editor }
      : next === "Custom"
        ? { kind: "Custom", value: command }
        : next === "System"
          ? { kind: "System" }
          : { kind: "Auto" };
    setChoice(picked);
  }

  return (
    <section className={styles.row}>
      <h3 id="settings-editor">{m.settings.editor}</h3>
      <select className={styles.select} aria-labelledby="settings-editor" value={value} onChange={(e) => pick(e.target.value)}>
        <option value="Auto">{m.settings.editorAuto(auto ? editorName(auto) : null)}</option>
        {EDITORS.map((editor) => (
          <option key={editor} value={`Known:${editor}`}>
            {installed && !installed.includes(editor) ? m.settings.editorMissing(editorName(editor)) : editorName(editor)}
          </option>
        ))}
        <option value="System">{m.settings.editorSystem}</option>
        <option value="Custom">{m.settings.editorCustom}</option>
      </select>
      {choice.kind === "Custom" && (
        <>
          <label className={styles.field}>
            <span>{m.settings.editorCommand}</span>
            <input
              type="text"
              spellCheck={false}
              value={command}
              placeholder={m.settings.editorCommandPlaceholder}
              onChange={(e) => {
                setCommand(e.target.value);
                setChoice({ kind: "Custom", value: e.target.value });
              }}
            />
          </label>
          <p className={styles.hint}>{m.settings.editorCommandHint}</p>
        </>
      )}
      <p className={styles.hint}>{m.settings.editorHint}</p>
    </section>
  );
}

/** Where tracker keys like ABC-123 lead, for the repository of the active tab. */
function TrackerSection() {
  const m = useT();
  const repo = useTabs((s) => s.tabs.find((tab) => tab.id === s.activeId)?.repo ?? null);
  const key = repo ? normalizePath(repo.path) : null;
  const saved = useTrackers((s) => (key ? s.all[key] : undefined));
  const setTracker = useTrackers((s) => s.set);
  const [url, setUrl] = useState(saved?.url ?? "");
  // Kept as typed, so separators do not vanish while writing.
  const [projects, setProjects] = useState(saved?.projects.join(", ") ?? "");

  if (!repo || !key) {
    return (
      <section className={styles.row}>
        <h3>{m.settings.tracker}</h3>
        <p className={styles.hint}>{m.settings.trackerNoRepo}</p>
      </section>
    );
  }
  function save(nextUrl: string, nextProjects: string) {
    if (key) setTracker(key, { url: nextUrl.trim(), projects: parseProjects(nextProjects) });
  }
  const invalid = url.trim() !== "" && !isHttps(trackerUrl({ url, projects: [] }, "X-1"));

  return (
    <section className={styles.row}>
      <h3>{m.settings.tracker}</h3>
      <p className={styles.hint}>{m.settings.trackerRepo(repo.name)}</p>
      <label className={styles.field}>
        <span>{m.settings.trackerUrl}</span>
        <input
          type="url"
          spellCheck={false}
          value={url}
          placeholder={m.settings.trackerUrlPlaceholder}
          aria-invalid={invalid}
          onChange={(e) => {
            setUrl(e.target.value);
            save(e.target.value, projects);
          }}
        />
      </label>
      <label className={styles.field}>
        <span>{m.settings.trackerProjects}</span>
        <input
          type="text"
          spellCheck={false}
          value={projects}
          placeholder={m.settings.trackerProjectsPlaceholder}
          onChange={(e) => {
            setProjects(e.target.value);
            save(url, e.target.value);
          }}
        />
      </label>
      <p className={styles.hint}>{invalid ? m.settings.trackerNotHttps : m.settings.trackerHint}</p>
    </section>
  );
}

/** The running version, a manual check and whether to check at launch. */
function UpdatesSection() {
  const m = useT();
  const version = useAppVersion();
  const status = useUpdates((s) => s.status);
  const check = useUpdates((s) => s.check);
  const autoCheck = useUpdates((s) => s.autoCheck);
  const setAutoCheck = useUpdates((s) => s.setAutoCheck);
  const showUpdate = useUpdates((s) => s.setOpen);
  const found = status.kind === "available" || status.kind === "downloading" || status.kind === "installed";

  let text: string | null = null;
  if (status.kind === "checking") text = m.updates.checking;
  else if (status.kind === "upToDate") text = m.updates.upToDate;
  else if (status.kind === "error") text = status.during === "check" ? m.updates.checkFailed : m.updates.failed;
  else if (found) text = m.updates.available(status.version);

  return (
    <section className={styles.row}>
      <h3>{m.updates.section}</h3>
      <div className={styles.cache}>
        <span title={status.kind === "error" ? status.message : undefined}>
          {version ? m.updates.version(version) : "…"}
          {text && <span className={styles.status}> · {text}</span>}
        </span>
        {found ? (
          <button type="button" className={styles.button} onClick={() => showUpdate(true)}>
            {m.updates.show}
          </button>
        ) : (
          <button type="button" className={styles.button} disabled={status.kind === "checking"} onClick={() => void check()}>
            {m.updates.checkNow}
          </button>
        )}
      </div>
      <label className={styles.check}>
        <input type="checkbox" checked={autoCheck} onChange={(e) => setAutoCheck(e.target.checked)} />
        {m.updates.autoCheck}
      </label>
    </section>
  );
}

/** The `git-sea` command for the terminal: installed from here on macOS, explained elsewhere. */
function ShellCommandSection() {
  const m = useT();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["shell-command"], queryFn: () => commands.shellCommandStatus(), enabled: IS_MAC, staleTime: 0, retry: false });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  async function install() {
    setBusy(true);
    setFailed(null);
    const result = await commands.installShellCommand().catch((err: unknown) => ({ status: "error" as const, error: { kind: "Internal" as const, message: String(err) } }));
    setBusy(false);
    if (result.status === "ok") queryClient.setQueryData(["shell-command"], result.data);
    else setFailed(result.error.message);
  }

  if (!IS_MAC) {
    return (
      <section className={styles.row}>
        <h3>{m.settings.shellCommand}</h3>
        <p className={styles.hint}>{/Windows/.test(navigator.userAgent) ? m.settings.shellWindows : m.settings.shellLinux}</p>
      </section>
    );
  }
  const data = status.data;
  return (
    <section className={styles.row}>
      <h3>{m.settings.shellCommand}</h3>
      {data && !data.installable ? (
        <p className={styles.hint}>{m.settings.shellDev}</p>
      ) : (
        <div className={styles.cache}>
          <span title={failed ?? undefined}>
            {data ? (data.installed ? m.settings.shellInstalled(data.path) : m.settings.shellMissing(data.path)) : "…"}
            {failed !== null && <span className={styles.status}> · {m.settings.shellFailed}</span>}
          </span>
          <button type="button" className={styles.button} disabled={!data || busy} onClick={() => void install()}>
            {data?.installed ? m.settings.shellReinstall : m.settings.shellInstall}
          </button>
        </div>
      )}
      <p className={styles.hint}>{m.settings.shellHint}</p>
    </section>
  );
}

/** How much the graph cache takes, with a button to empty it. */
function CacheSection() {
  const m = useT();
  const queryClient = useQueryClient();
  const usage = useQuery({ queryKey: ["cache-usage"], queryFn: () => commands.cacheUsage(), staleTime: 0, retry: false });
  const [cleared, setCleared] = useState(false);

  async function clear() {
    const result = await commands.clearCache().catch(() => null);
    if (result?.status === "ok") setCleared(true);
    await queryClient.invalidateQueries({ queryKey: ["cache-usage"] });
  }

  return (
    <section className={styles.row}>
      <h3>{m.settings.cache}</h3>
      <div className={styles.cache}>
        <span>{usage.data ? m.settings.cacheUsage(usage.data.files, formatBytes(usage.data.bytes ?? 0)) : "…"}</span>
        <button type="button" className={styles.button} disabled={!usage.data || usage.data.files === 0} onClick={() => void clear()}>
          {cleared && usage.data?.files === 0 ? m.settings.cleared : m.settings.clearCache}
        </button>
      </div>
      <p className={styles.hint}>{m.settings.cacheHint}</p>
    </section>
  );
}

/** Opens the welcome tour of the first launch again, in place of the settings. */
function TourSection({ onShow }: { onShow: () => void }) {
  const m = useT();
  const start = useOnboarding((s) => s.start);
  return (
    <section className={styles.row}>
      <h3>{m.onboarding.settingsSection}</h3>
      <div className={styles.cache}>
        <span>{m.onboarding.settingsHint}</span>
        <button
          type="button"
          className={styles.button}
          onClick={() => {
            onShow();
            start();
          }}
        >
          {m.onboarding.show}
        </button>
      </div>
    </section>
  );
}

function Segmented<T extends string>({
  labelledBy,
  options,
  value,
  label,
  onChange,
  autoFocus,
}: {
  labelledBy: string;
  options: readonly T[];
  value: T;
  label: (option: T) => string;
  onChange: (option: T) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className={styles.seg} role="radiogroup" aria-labelledby={labelledBy}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          className={option === value ? styles.on : undefined}
          autoFocus={autoFocus && option === value}
          onClick={() => onChange(option)}
        >
          {label(option)}
        </button>
      ))}
    </div>
  );
}

/** Copies what a bug report needs: version, system, git and the settings. */
function DiagnosticsSection() {
  const m = useT();
  const [copied, setCopied] = useState<boolean | null>(null);

  async function copy() {
    const result = await commands.diagnostics().catch(() => null);
    if (result?.status !== "ok") {
      setCopied(false);
      return;
    }
    const settings = {
      language: useLanguage.getState().choice,
      theme: useTheme.getState().mode,
      autoFetch: useAutoFetch.getState().autoFetch,
      autoCheck: useUpdates.getState().autoCheck,
    };
    setCopied(await copyText(formatDiagnostics(result.data, settings, navigator.userAgent)));
  }

  return (
    <section className={styles.row}>
      <h3>{m.settings.diagnostics}</h3>
      <div className={styles.cache}>
        <span>{copied === null ? m.settings.diagnosticsHint : copied ? m.settings.diagnosticsCopied : m.settings.diagnosticsFailed}</span>
        <button type="button" className={styles.button} onClick={() => void copy()}>
          {m.settings.diagnosticsCopy}
        </button>
      </div>
    </section>
  );
}
