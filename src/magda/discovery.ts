/**
 * Finds MAGDA's remote-api-<pid>.json records, drops the ones whose process is
 * dead, and picks the newest. See docs/SPEC.md section 6.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { RemoteApiRecord } from "./types.js";

const RECORD_PATTERN = /^remote-api-(\d+)\.json$/;

/** The platform application-data folder plus MAGDA, unless the user relocated it. */
export function defaultMagdaDataDir(): string {
	if (process.platform === "darwin") {
		return path.join(os.homedir(), "Library", "Application Support", "MAGDA");
	}
	if (process.platform === "win32") {
		const appData = process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming");
		return path.join(appData, "MAGDA");
	}
	return path.join(os.homedir(), ".config", "MAGDA");
}

export function isProcessAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM means the process exists but we cannot signal it; any other
		// error (ESRCH, an out-of-range pid, ...) means it is gone or invalid.
		return (error as NodeJS.ErrnoException).code === "EPERM";
	}
}

export interface DiscoveredRecord {
	record: RemoteApiRecord;
	mtimeMs: number;
}

/** Reads every remote-api-*.json in `dataDir`, dropping dead pids and unparsable files. */
export async function findRemoteApiRecords(dataDir: string): Promise<DiscoveredRecord[]> {
	let entries: string[];
	try {
		entries = await readdir(dataDir);
	} catch {
		return [];
	}

	const found: DiscoveredRecord[] = [];
	for (const entry of entries) {
		if (!RECORD_PATTERN.test(entry)) {
			continue;
		}
		const filePath = path.join(dataDir, entry);
		try {
			const [raw, stats] = await Promise.all([readFile(filePath, "utf8"), stat(filePath)]);
			const record = JSON.parse(raw) as RemoteApiRecord;
			if (typeof record.pid !== "number" || !isProcessAlive(record.pid)) {
				continue;
			}
			// Only MAGDA's MCP endpoint is on: there is no WebSocket to connect to.
			if (typeof record.port !== "number" || typeof record.token !== "string") {
				continue;
			}
			found.push({ record, mtimeMs: stats.mtimeMs });
		} catch {
			continue;
		}
	}
	return found;
}

/** Connects to the newest live record in `dataDir` (default: MAGDA's data directory). */
export async function discoverMagda(dataDir: string = defaultMagdaDataDir()): Promise<RemoteApiRecord | undefined> {
	const found = await findRemoteApiRecords(dataDir);
	if (found.length === 0) {
		return undefined;
	}
	found.sort((a, b) => b.mtimeMs - a.mtimeMs);
	return found[0]?.record;
}
