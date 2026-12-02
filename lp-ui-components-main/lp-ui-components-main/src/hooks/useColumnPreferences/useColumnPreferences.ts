/**
 * useColumnPreferences — transport-agnostic DataGrid column-layout persistence.
 *
 * This is the shared, app-neutral version of the hook. The generic grid logic
 * lives here: deriving the live `columnState` from saved preferences, debouncing
 * writes, skipping no-op saves, ignoring non-user (`api`) changes, guarding empty
 * layouts, and cancelling pending writes on unmount.
 *
 * The hook is deliberately **transport-agnostic**: it never knows how or where
 * preferences are stored. Each consuming application supplies its own
 * `load`/`save` callbacks backed by that app's API client, so the same hook can
 * be reused across every Leveraged Platform frontend regardless of its backend.
 *
 * ```tsx
 * const { columnState, onColumnStateChanged, loading } = useColumnPreferences({
 *   load: () => myApi.getColumns(key),   // returns SavedColumnEntry[] | null
 *   save: (entries) => myApi.setColumns(key, entries),
 *   columns,
 * });
 * ```
 *
 * The lean `SavedColumnEntry[]` shape is the persistence contract: only visible
 * columns, in order, each as `{ colId, pinned? }`. Translating that to/from an
 * app-specific envelope (JSON strings, legacy formats, etc.) is the consuming
 * adapter's job — this hook works purely in terms of `SavedColumnEntry[]`.
 *
 * @since 0.3.0
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ColumnState } from "ag-grid-community";

/**
 * Lean persisted shape for one saved column. This is the only structure the
 * hook reads from `load` and writes to `save`.
 */
export interface SavedColumnEntry {
    /** The column's stable identifier (AG Grid `colId`). */
    colId: string;
    /** Pinned edge, when the column is pinned. Omitted/null when not pinned. */
    pinned?: "left" | "right" | null;
}

/**
 * Live column state entry — an alias of AG Grid's `ColumnState`, the exact shape
 * AG Grid emits in its column-state change events. Aliased (not re-shaped) so the
 * hook's `onColumnStateChanged` is directly assignable to a DataGrid/AG Grid
 * `onColumnStateChanged` prop with no casts. The library already depends on
 * `ag-grid-community`, and consumers get the type re-exported from the package so
 * they need no direct AG Grid import.
 *
 * This matches the DataGrid molecule's own `ColumnStateEntry` (also `= ColumnState`),
 * keeping a single canonical shape across the library.
 */
export type ColumnStateEntry = ColumnState;

/**
 * The source that triggered an `onColumnStateChanged` call. Any user-driven
 * source (e.g. `move`, `visibility`, `pin`, `reset`) persists; the programmatic
 * `api` source never does.
 */
export type ColumnStateChangeSource =
    | "move"
    | "visibility"
    | "pin"
    | "reset"
    | "api"
    // Allow any other AG Grid action string without widening to plain `string`.
    | (string & {});

/** Options for {@link useColumnPreferences}. */
export interface UseColumnPreferencesOptions {
    /**
     * App-supplied read transport. Resolves to the saved lean entries, or `null`
     * when nothing is saved. May reject; the hook treats a rejection as "no
     * saved preferences" and never rethrows.
     */
    load: () => Promise<SavedColumnEntry[] | null>;
    /** App-supplied write transport. Receives the lean entries to persist. */
    save: (entries: SavedColumnEntry[]) => Promise<void>;
    /**
     * The grid's column definitions. Required for the hide-unlisted behavior:
     * any column present here but absent from saved preferences is appended to
     * `columnState` as hidden. Callers should memoize this array.
     */
    columns?: Array<{ colId?: string; field?: string }>;
    /** Debounce in ms before persisting a change. @default 1000 */
    debounceMs?: number;
    /** Set false to disable loading and saving entirely. @default true */
    enabled?: boolean;
}

/** Return value of {@link useColumnPreferences}. */
export interface UseColumnPreferencesReturn {
    /**
     * The derived live column state to feed back into the grid, or `null` when
     * there are no saved preferences (let the grid use its own defaults).
     */
    columnState: ColumnStateEntry[] | null;
    /** Wire this to the grid's column-state change event. */
    onColumnStateChanged: (
        state: ColumnStateEntry[],
        source: ColumnStateChangeSource
    ) => void;
    /** True while the initial load is in flight. */
    loading: boolean;
}

/** Resolve a column definition's identifier (`colId` first, then `field`). */
function resolveColumnId(col: { colId?: string; field?: string }): string | undefined {
    return col.colId ?? col.field;
}

/**
 * Reduce a live column state array to the lean persisted shape: visible columns
 * only (`hide !== true`), in order, keeping `pinned` only when it is a real
 * left/right pin.
 */
function toLeanEntries(state: ColumnStateEntry[]): SavedColumnEntry[] {
    const entries: SavedColumnEntry[] = [];
    for (const col of state) {
        if (col.hide === true) continue;
        if (!col.colId) continue;
        if (col.pinned === "left" || col.pinned === "right") {
            entries.push({ colId: col.colId, pinned: col.pinned });
        } else {
            entries.push({ colId: col.colId });
        }
    }
    return entries;
}

/**
 * Derive the live `columnState` from saved preferences and the current column
 * definitions. Saved (visible) columns come first in saved order; every column
 * defined but not saved is appended as hidden.
 */
function deriveColumnState(
    saved: SavedColumnEntry[],
    columns: Array<{ colId?: string; field?: string }> | undefined
): ColumnStateEntry[] {
    const savedIds = new Set<string>();
    const result: ColumnStateEntry[] = [];

    for (const entry of saved) {
        if (!entry.colId || savedIds.has(entry.colId)) continue;
        savedIds.add(entry.colId);
        const col: ColumnStateEntry = { colId: entry.colId, hide: false };
        if (entry.pinned === "left" || entry.pinned === "right") {
            col.pinned = entry.pinned;
        }
        result.push(col);
    }

    for (const def of columns ?? []) {
        const id = resolveColumnId(def);
        if (!id || savedIds.has(id)) continue;
        savedIds.add(id);
        result.push({ colId: id, hide: true });
    }

    return result;
}

/** Order-sensitive signature of a lean entry list, for no-op detection. */
function signature(entries: SavedColumnEntry[]): string {
    return JSON.stringify(entries);
}

/**
 * Persist a DataGrid's column layout through app-supplied `load`/`save`
 * transports. See the module doc for the full behavior contract.
 */
export function useColumnPreferences(
    options: UseColumnPreferencesOptions
): UseColumnPreferencesReturn {
    const { load, save, columns, debounceMs = 1000, enabled = true } = options;

    const isEnabled = enabled !== false;

    const [columnState, setColumnState] = useState<ColumnStateEntry[] | null>(null);
    const [loading, setLoading] = useState<boolean>(isEnabled);

    const mountedRef = useRef(true);
    const lastSignatureRef = useRef<string | null>(null);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    // Keep the latest save callback without making the debounced writer depend on it.
    const saveRef = useRef(save);
    saveRef.current = save;

    // Initial load.
    useEffect(() => {
        if (!isEnabled) {
            setLoading(false);
            return;
        }

        let cancelled = false;
        setLoading(true);

        load()
            .then((saved) => {
                if (cancelled || !mountedRef.current) return;
                const entries = saved ?? [];
                if (entries.length > 0) {
                    setColumnState(deriveColumnState(entries, columns));
                    lastSignatureRef.current = signature(entries);
                } else {
                    setColumnState(null);
                    lastSignatureRef.current = signature([]);
                }
            })
            .catch(() => {
                if (cancelled || !mountedRef.current) return;
                setColumnState(null);
                lastSignatureRef.current = signature([]);
            })
            .finally(() => {
                if (cancelled || !mountedRef.current) return;
                setLoading(false);
            });

        return () => {
            cancelled = true;
        };
        // `load`/`columns` are expected to be stable (memoized) per the options doc.
    }, [isEnabled, load, columns]);

    // Unmount guard + pending-timer cancellation.
    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
                debounceTimerRef.current = null;
            }
        };
    }, []);

    const onColumnStateChanged = useCallback(
        (state: ColumnStateEntry[], source: ColumnStateChangeSource) => {
            if (!isEnabled) return;
            // Only user-driven changes persist; programmatic `api` changes do not.
            if (source === "api") return;

            const lean = toLeanEntries(state);
            // Nothing visible → nothing to persist.
            if (lean.length === 0) return;

            const sig = signature(lean);
            // Layout unchanged from what was last loaded/persisted → no-op.
            if (sig === lastSignatureRef.current) return;

            if (debounceTimerRef.current) {
                clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = setTimeout(() => {
                debounceTimerRef.current = null;
                if (!mountedRef.current) return;
                // Re-check the signature at fire time in case an identical layout
                // was persisted between scheduling and firing.
                if (sig === lastSignatureRef.current) return;
                lastSignatureRef.current = sig;
                void saveRef.current(lean);
            }, debounceMs);
        },
        [isEnabled, debounceMs]
    );

    return { columnState, onColumnStateChanged, loading };
}
