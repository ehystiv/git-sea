import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { commands, type EditorsStatus } from "../../lib/bindings";
import { CommandError, describeError } from "../../lib/errors";
import { useT } from "../../lib/i18n";
import { choiceLabel } from "./editor";
import { useEditorChoice } from "./editorStore";

/** How long a failure to open the editor stays on screen. */
const ERROR_MS = 6000;

/** Which editors are installed. Looked up again when the settings open, in case one was added. */
export function useEditorsStatus() {
  return useQuery<EditorsStatus, CommandError>({
    queryKey: ["editors-status"],
    enabled: "__TAURI_INTERNALS__" in window,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const result = await commands.editorsStatus();
      if (result.status === "error") throw new CommandError(result.error);
      return result.data;
    },
  });
}

export interface EditorOpener {
  /** Opens a file of the working copy, at a line (counted from 1) when given. */
  open: (path: string, line?: number) => void;
  /** The editor it opens, as shown to the user. */
  editor: string;
  /** Why the last attempt failed, for a few seconds. */
  error: string | null;
}

/** Opens files of the working copy in the chosen editor; null for a bare repository, which has none. */
export function useEditorOpener(sessionId: string, hasWorkdir: boolean): EditorOpener | null {
  const m = useT();
  const choice = useEditorChoice((s) => s.choice);
  const status = useEditorsStatus();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (error === null) return;
    const timer = setTimeout(() => setError(null), ERROR_MS);
    return () => clearTimeout(timer);
  }, [error]);

  const open = useCallback(
    (path: string, line?: number) => {
      setError(null);
      void commands
        .openInEditor(sessionId, path, line ?? null, choice)
        .then((result) => {
          if (result.status === "error") setError(describeError(new CommandError(result.error), m));
        })
        .catch((err: unknown) => setError(describeError(err, m)));
    },
    [sessionId, choice, m],
  );

  if (!hasWorkdir) return null;
  return { open, editor: choiceLabel(choice, status.data?.auto ?? null, m), error };
}
