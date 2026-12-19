import { useEffect, useRef } from "react";
import type { CiRun, FetchState } from "../../lib/bindings";
import { ciNotice, failedRunKeys, fetchNotice, newFailures } from "./notices";
import { notify } from "./notificationsStore";

/**
 * Notifies, when they are on, the commits a background fetch brought to followed branches (local
 * branches with an upstream) and the CI runs that failed on `branch`, the one HEAD is on. What the
 * tab finds when it opens is not notified.
 */
export function useChangeNotifications(repoName: string, fetchState: FetchState | null, runs: CiRun[] | undefined, branch: string | null) {
  const seenFetch = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (!fetchState || fetchState.running) return;
    notify(fetchNotice(fetchState, seenFetch.current, repoName));
    seenFetch.current = fetchState.lastSuccessMs;
  }, [fetchState, repoName]);

  const seenFailed = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!runs) return;
    const failures = newFailures(runs, seenFailed.current, branch);
    if (branch !== null) notify(ciNotice(failures, branch, repoName));
    seenFailed.current = failedRunKeys(runs);
  }, [runs, branch, repoName]);
}
