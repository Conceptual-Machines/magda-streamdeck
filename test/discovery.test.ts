import { spawn, type ChildProcess } from "node:child_process";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	defaultMagdaDataDir,
	discoverMagda,
	findRemoteApiRecords,
	isProcessAlive,
	magdaDataDirs,
} from "../src/magda/discovery.js";
import type { RemoteApiRecord } from "../src/magda/types.js";

function writeRecord(dir: string, pid: number, record: RemoteApiRecord): Promise<void> {
	return writeFile(path.join(dir, `remote-api-${pid}.json`), JSON.stringify(record));
}

describe("isProcessAlive", () => {
	it("returns true for the current process", () => {
		expect(isProcessAlive(process.pid)).toBe(true);
	});

	it("returns false for a pid that does not exist", () => {
		expect(isProcessAlive(999_999_999)).toBe(false);
	});
});

describe("defaultMagdaDataDir", () => {
	it("matches the folder JUCE gives MAGDA on each platform", () => {
		expect(defaultMagdaDataDir("darwin", "/Users/me")).toBe(path.join("/Users/me", "Library", "MAGDA"));
		expect(defaultMagdaDataDir("linux", "/home/me")).toBe(path.join("/home/me", ".config", "MAGDA"));
	});
});

describe("discovery", () => {
	let dir: string;

	beforeEach(async () => {
		dir = await mkdtemp(path.join(os.tmpdir(), "magda-streamdeck-"));
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("returns undefined when the data directory does not exist", async () => {
		expect(await discoverMagda(path.join(dir, "missing"))).toBeUndefined();
	});

	it("returns undefined when there are no records", async () => {
		expect(await discoverMagda(dir)).toBeUndefined();
	});

	it("ignores files that do not match the remote-api-<pid>.json pattern", async () => {
		await writeFile(path.join(dir, "not-a-record.json"), "{}");
		expect(await findRemoteApiRecords(dir)).toHaveLength(0);
	});

	it("drops records whose pid is dead", async () => {
		await writeRecord(dir, 999_999_999, {
			pid: 999_999_999,
			port: 1,
			token: "dead",
			url: "ws://127.0.0.1:1"
		});
		expect(await findRemoteApiRecords(dir)).toHaveLength(0);
		expect(await discoverMagda(dir)).toBeUndefined();
	});

	it("drops a live record without a WebSocket, which MAGDA writes when only MCP is on", async () => {
		const record = { pid: process.pid, mcpPort: 2, mcpToken: "t", mcpUrl: "http://127.0.0.1:2/mcp" };
		await writeFile(path.join(dir, `remote-api-${process.pid}.json`), JSON.stringify(record));
		expect(await discoverMagda(dir)).toBeUndefined();
	});

	it("keeps records whose pid is alive", async () => {
		const record: RemoteApiRecord = {
			pid: process.pid,
			port: 4242,
			token: "secret",
			url: "ws://127.0.0.1:4242"
		};
		await writeRecord(dir, process.pid, record);
		expect(await discoverMagda(dir)).toEqual(record);
	});

	describe("with two live records", () => {
		let child: ChildProcess;

		beforeEach(() => {
			child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
		});

		afterEach(() => {
			child.kill();
		});

		it("connects to the newest record by mtime", async () => {
			const childPid = child.pid;
			expect(childPid).toBeDefined();
			if (!childPid) {
				return;
			}

			await writeRecord(dir, childPid, { pid: childPid, port: 1, token: "old", url: "ws://old" });
			await writeRecord(dir, process.pid, { pid: process.pid, port: 2, token: "new", url: "ws://new" });

			const oldDate = new Date(2000, 0, 1);
			const newDate = new Date(2030, 0, 1);
			await utimes(path.join(dir, `remote-api-${childPid}.json`), oldDate, oldDate);
			await utimes(path.join(dir, `remote-api-${process.pid}.json`), newDate, newDate);

			const record = await discoverMagda(dir);
			expect(record?.token).toBe("new");
		});
	});

	it("also looks in the data folder set in MAGDA's settings", async () => {
		const moved = path.join(dir, "moved");
		await mkdir(moved);
		await writeFile(path.join(dir, "config.json"), JSON.stringify({ dataDir: moved }));
		await writeRecord(moved, process.pid, { pid: process.pid, port: 1234, token: "moved" } as RemoteApiRecord);

		const dirs = await magdaDataDirs(dir);
		expect(dirs).toEqual([moved, dir]);
		expect((await discoverMagda(dirs))?.token).toBe("moved");
	});
});
