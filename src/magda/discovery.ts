/**
 * Finds MAGDA's remote-api-<pid>.json records, drops the ones whose process is
 * dead, and picks the newest. See docs/SPEC.md section 6.
 */

import { readdir, readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { RemoteApiRecord } from "./types.js";

const RECORD_PATTERN = /^remote-api-(\d+)\.json$/;

/** MAGDA's folder in the platform's application-data location, where its config.json always is. */
export function defaultMagdaDataDir(platform: NodeJS.Platform = process.platform, home: string = os.homedir()): string {
	if (platform === "darwin") {
		// JUCE's userApplicationDataDirectory is ~/Library on macOS, not Application Support.
		return path.join(home, "Library", "MAGDA");
	}
	if (platform === "win32") {
		const appData = process.env.APPDATA ?? path.join(home, "AppData", "Roaming");
		return path.join(appData, "MAGDA");
	}
	return path.join(home, ".config", "MAGDA");
}

/** The folders a record can be in: MAGDA_DATA_DIR, the one set in MAGDA's settings, the default. */
export async function magdaDataDirs(defaultDir: string = defaultMagdaDataDir()): Promise<string[]> {
	const dirs = [process.env.MAGDA_DATA_DIR];
	try {
		const config = JSON.parse(await readFile(path.join(defaultDir, "config.json"), "utf8")) as { dataDir?: unknown };
		if (typeof config.dataDir === "string") {
			dirs.push(config.dataDir);
		}
	} catch {
		// No readable config: MAGDA has not moved its folder.
	}
	dirs.push(defaultDir);
	return [...new Set(dirs.filter((dir): dir is string => Boolean(dir)))];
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

/** The newest live record in `dataDirs` (default: every folder MAGDA may use). */
export async function discoverMagda(dataDirs?: string | string[]): Promise<RemoteApiRecord | undefined> {
	const dirs = dataDirs === undefined ? await magdaDataDirs() : [dataDirs].flat();
	const found = (await Promise.all(dirs.map(findRemoteApiRecords))).flat();
	found.sort((a, b) => b.mtimeMs - a.mtimeMs);
	return found[0]?.record;
}
