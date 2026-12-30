import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocketServer, type WebSocket as WSClientSocket } from "ws";

import { compareVersions, MagdaClient, MagdaRequestError } from "../src/magda/client.js";
import type { RemoteApiRecord } from "../src/magda/types.js";

function startServer(): Promise<{ wss: WebSocketServer; port: number }> {
	return new Promise((resolve) => {
		const wss = new WebSocketServer({ port: 0 }, () => {
			const address = wss.address() as AddressInfo;
			resolve({ wss, port: address.port });
		});
	});
}

function nextConnection(wss: WebSocketServer): Promise<{ socket: WSClientSocket; authorization: string | undefined }> {
	return new Promise((resolve) => {
		wss.once("connection", (socket, request) => {
			resolve({ socket, authorization: request.headers.authorization });
		});
	});
}

function waitForEvent<T = void>(
	emitter: { once: (event: string, listener: (...args: unknown[]) => void) => void },
	event: string
): Promise<T> {
	return new Promise((resolve) => {
		emitter.once(event, (...args: unknown[]) => resolve(args[0] as T));
	});
}

describe("compareVersions", () => {
	it("compares dotted version strings numerically, not lexically", () => {
		expect(compareVersions("1.2.0", "1.10.0")).toBeLessThan(0);
		expect(compareVersions("2.0.0", "1.9.9")).toBeGreaterThan(0);
		expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
	});
});

describe("MagdaClient", () => {
	let wss: WebSocketServer;
	let port: number;
	let client: MagdaClient | undefined;

	beforeEach(async () => {
		({ wss, port } = await startServer());
	});

	afterEach(async () => {
		client?.close();
		client = undefined;
		await new Promise<void>((resolve) => wss.close(() => resolve()));
	});

	function makeClient(overrides: Partial<RemoteApiRecord> = {}): MagdaClient {
		const record: RemoteApiRecord = {
			pid: process.pid,
			port,
			token: "test-token",
			url: "ws://127.0.0.1",
			...overrides
		};
		client = new MagdaClient({ discover: async () => record, minApiVersion: "1.0.0", reconnectDelayMs: 30 });
		return client;
	}

	it("sends the bearer token from discovery as an auth header", async () => {
		const c = makeClient({ token: "abc123" });
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { authorization } = await connectionPromise;
		await waitForEvent(c, "open");
		expect(authorization).toBe("Bearer abc123");
	});

	it("correlates request ids with responses", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;

		socket.on("message", (data) => {
			const message = JSON.parse(data.toString());
			if (message.method === "subscriptions.subscribe") {
				socket.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: null, meta: { apiVersion: "1.0.0" } }));
				return;
			}
			if (message.method === "ping.echo") {
				socket.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: { echoed: message.params } }));
			}
		});

		await waitForEvent(c, "open");
		const result = await c.request<{ echoed: unknown }>("ping.echo", { hello: "world" });
		expect(result).toEqual({ echoed: { hello: "world" } });
	});

	it("rejects the request promise on a JSON-RPC error", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;

		socket.on("message", (data) => {
			const message = JSON.parse(data.toString());
			socket.send(
				JSON.stringify({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } })
			);
		});

		await waitForEvent(c, "open");
		await expect(c.request("undo.undo")).rejects.toBeInstanceOf(MagdaRequestError);
	});

	it("follows the older topics when MAGDA does not know the newer ones", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;
		const asked: string[][] = [];
		socket.on("message", (data) => {
			const { id, params } = JSON.parse(data.toString());
			asked.push(params.topics);
			const known = !params.topics.includes("view");
			const answer = known
				? { result: { topics: params.topics, revision: 1, snapshots: [{ topic: "transport", type: "snapshot", revision: 1, payload: {} }] } }
				: { error: { code: -32602, message: "unknown topic: focused" } };
			socket.send(JSON.stringify({ jsonrpc: "2.0", id, ...answer }));
		});

		const topic = await new Promise<string>((resolve) => c.on("event", (params) => resolve(params.topic)));
		expect(topic).toBe("transport");
		expect(asked).toEqual([
			["transport", "selection", "tracks", "focused", "view"],
			["transport", "selection", "tracks"]
		]);
	});

	it("emits subscription events in the order the server sent them", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;
		await waitForEvent(c, "open");

		const received: string[] = [];
		c.on("event", (params) => received.push(params.type));

		for (const type of ["first", "second", "third"]) {
			socket.send(
				JSON.stringify({
					jsonrpc: "2.0",
					method: "subscriptions.event",
					params: { topic: "transport", type, revision: 1, payload: {} }
				})
			);
		}

		await vi.waitFor(() => expect(received).toEqual(["first", "second", "third"]));
	});

	it("resync emits the snapshots in the server's reply as events", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;

		socket.on("message", (data) => {
			const message = JSON.parse(data.toString());
			if (message.method === "subscriptions.resync") {
				const snapshot = { topic: "transport", type: "snapshot", revision: 4, payload: { playing: true } };
				const result = { topics: ["transport"], revision: 4, snapshots: [snapshot] };
				socket.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result }));
			}
		});

		await waitForEvent(c, "open");
		const event = waitForEvent<{ payload: unknown }>(c, "event");
		await c.resync();
		expect((await event).payload).toEqual({ playing: true });
	});

	it("survives MAGDA refusing the connection, and keeps retrying", async () => {
		const { wss: gone, port: deadPort } = await startServer();
		await new Promise<void>((resolve) => gone.close(() => resolve()));
		const discover = vi.fn(async () => ({ pid: process.pid, port: deadPort, token: "t", url: "" }));
		client = new MagdaClient({ discover, minApiVersion: "1.0", reconnectDelayMs: 10 });
		client.connect();
		await vi.waitFor(() => expect(discover.mock.calls.length).toBeGreaterThanOrEqual(3));
	});

	it("opens one socket however often connect is called", async () => {
		const c = makeClient();
		let connections = 0;
		wss.on("connection", () => (connections += 1));
		c.connect();
		c.connect();
		await waitForEvent(c, "open");
		c.connect();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(connections).toBe(1);
	});

	it("tells a missing grant apart from other refusals", () => {
		const error = (code: number) => new MagdaRequestError("transport.play", { code, message: "" });
		expect(error(-32006).permissionDenied).toBe(true);
		expect(error(-32601).permissionDenied).toBe(false);
	});

	it("reconnects, re-running discovery, after the connection closes", async () => {
		const discover = vi.fn(
			async (): Promise<RemoteApiRecord> => ({ pid: process.pid, port, token: "t", url: "ws://127.0.0.1" })
		);
		client = new MagdaClient({ discover, minApiVersion: "1.0.0", reconnectDelayMs: 20 });

		const firstConnection = nextConnection(wss);
		client.connect();
		const { socket: firstSocket } = await firstConnection;
		await waitForEvent(client, "open");

		const secondConnection = nextConnection(wss);
		const secondOpen = waitForEvent(client, "open");
		firstSocket.close();
		await waitForEvent(client, "close");
		await secondConnection;
		await secondOpen;

		expect(discover.mock.calls.length).toBeGreaterThanOrEqual(2);
	});

	it("rejects the version handshake below the minimum apiVersion", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;

		socket.on("message", (data) => {
			const message = JSON.parse(data.toString());
			socket.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: null, meta: { apiVersion: "0.1.0" } }));
		});

		const rejected = waitForEvent<string>(c, "versionRejected");
		await waitForEvent(c, "open");
		expect(await rejected).toBe("0.1.0");
		expect(c.isVersionSupported).toBe(false);
	});

	it("checks the version again after a reconnect, so updating MAGDA is enough", async () => {
		const c = makeClient();
		let version = "0.1";
		wss.on("connection", (socket) => {
			socket.on("message", (data) => {
				const { id } = JSON.parse(data.toString());
				socket.send(JSON.stringify({ jsonrpc: "2.0", id, result: null, meta: { apiVersion: version } }));
			});
		});
		c.connect();
		await waitForEvent(c, "versionRejected");
		version = "1.0";
		for (const socket of wss.clients) {
			socket.close();
		}
		await waitForEvent(c, "close");
		await waitForEvent(c, "open");
		await expect(c.request("transport.get")).resolves.toBeNull();
		expect(c.isVersionSupported).toBe(true);
	});
});
