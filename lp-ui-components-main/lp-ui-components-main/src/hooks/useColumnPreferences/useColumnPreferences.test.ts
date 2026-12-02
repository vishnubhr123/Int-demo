import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import {
    useColumnPreferences,
    type SavedColumnEntry,
    type ColumnStateEntry,
} from "./useColumnPreferences";

const COLUMNS = [
    { field: "name" },
    { field: "status" },
    { colId: "coa_name" },
    { colId: "actions" },
];

type Load = () => Promise<SavedColumnEntry[] | null>;
type Save = (entries: SavedColumnEntry[]) => Promise<void>;

let load: ReturnType<typeof vi.fn<Load>>;
let save: ReturnType<typeof vi.fn<Save>>;

beforeEach(() => {
    load = vi.fn<Load>().mockResolvedValue(null);
    save = vi.fn<Save>().mockResolvedValue(undefined);
});

describe("useColumnPreferences (shared, transport-agnostic)", () => {
    describe("Initial load", () => {
        it("returns null columnState when there are no saved preferences", async () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            await waitFor(() => expect(result.current.loading).toBe(false));
            expect(result.current.columnState).toBeNull();
            expect(load).toHaveBeenCalledTimes(1);
        });

        it("derives columnState from saved prefs, hiding unlisted columns", async () => {
            load.mockResolvedValueOnce([{ colId: "status" }, { colId: "name" }]);
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            await waitFor(() => expect(result.current.columnState).not.toBeNull());
            const state = result.current.columnState!;
            // Visible saved columns first, in saved order.
            expect(state[0]).toEqual(
                expect.objectContaining({ colId: "status", hide: false })
            );
            expect(state[1]).toEqual(
                expect.objectContaining({ colId: "name", hide: false })
            );
            // Unlisted columns hidden.
            expect(state).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ colId: "coa_name", hide: true }),
                    expect.objectContaining({ colId: "actions", hide: true }),
                ])
            );
        });

        it("preserves pinned info when deriving columnState", async () => {
            load.mockResolvedValueOnce([{ colId: "name", pinned: "left" }]);
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            await waitFor(() => expect(result.current.columnState).not.toBeNull());
            expect(result.current.columnState![0]).toEqual(
                expect.objectContaining({ colId: "name", hide: false, pinned: "left" })
            );
        });

        it("falls back to null columnState when the read fails", async () => {
            load.mockRejectedValueOnce(new Error("boom"));
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            await waitFor(() => expect(result.current.loading).toBe(false));
            expect(result.current.columnState).toBeNull();
        });

        it("does not read when disabled", async () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS, enabled: false })
            );
            await waitFor(() => expect(result.current.loading).toBe(false));
            expect(load).not.toHaveBeenCalled();
        });
    });

    describe("Persisting changes", () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        it("saves only visible columns (debounced) on a user action", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [
                        { colId: "name", hide: false },
                        { colId: "coa_name", hide: true },
                        { colId: "status", hide: false },
                    ] as ColumnStateEntry[],
                    "move"
                );
            });
            expect(save).not.toHaveBeenCalled();
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).toHaveBeenCalledWith([{ colId: "name" }, { colId: "status" }]);
        });

        it("persists pinning info", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: false, pinned: "left" }] as ColumnStateEntry[],
                    "pin"
                );
            });
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).toHaveBeenCalledWith([{ colId: "name", pinned: "left" }]);
        });

        it("ignores non-user (api) actions", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: false }] as ColumnStateEntry[],
                    "api"
                );
            });
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).not.toHaveBeenCalled();
        });

        it("debounces rapid changes into a single write", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: false }] as ColumnStateEntry[],
                    "move"
                );
            });
            act(() => {
                vi.advanceTimersByTime(400);
            });
            act(() => {
                result.current.onColumnStateChanged(
                    [
                        { colId: "name", hide: false },
                        { colId: "status", hide: false },
                    ] as ColumnStateEntry[],
                    "move"
                );
            });
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).toHaveBeenCalledTimes(1);
            expect(save).toHaveBeenCalledWith([{ colId: "name" }, { colId: "status" }]);
        });

        it("respects a custom debounceMs", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS, debounceMs: 250 })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: false }] as ColumnStateEntry[],
                    "move"
                );
            });
            expect(save).not.toHaveBeenCalled();
            act(() => {
                vi.advanceTimersByTime(250);
            });
            expect(save).toHaveBeenCalledTimes(1);
        });

        it("does not persist when the layout signature is unchanged", async () => {
            load.mockResolvedValueOnce([{ colId: "name" }, { colId: "status" }]);
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            // Let the initial read settle (seeds the persisted signature).
            await act(async () => {
                await Promise.resolve();
            });
            act(() => {
                result.current.onColumnStateChanged(
                    [
                        { colId: "name", hide: false },
                        { colId: "status", hide: false },
                    ] as ColumnStateEntry[],
                    "move"
                );
            });
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).not.toHaveBeenCalled();
        });

        it("does nothing on an empty visible-column set", () => {
            const { result } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: true }] as ColumnStateEntry[],
                    "visibility"
                );
            });
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).not.toHaveBeenCalled();
        });

        it("cancels a pending save on unmount", () => {
            const { result, unmount } = renderHook(() =>
                useColumnPreferences({ load, save, columns: COLUMNS })
            );
            act(() => {
                result.current.onColumnStateChanged(
                    [{ colId: "name", hide: false }] as ColumnStateEntry[],
                    "move"
                );
            });
            unmount();
            act(() => {
                vi.advanceTimersByTime(1000);
            });
            expect(save).not.toHaveBeenCalled();
        });
    });
});
