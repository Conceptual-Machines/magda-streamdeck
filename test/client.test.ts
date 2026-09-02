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

	it("resync sends subscriptions.resync and resolves on the server's reply", async () => {
		const c = makeClient();
		const connectionPromise = nextConnection(wss);
		c.connect();
		const { socket } = await connectionPromise;

		socket.on("message", (data) => {
			const message = JSON.parse(data.toString());
			if (message.method === "subscriptions.resync") {
				socket.send(JSON.stringify({ jsonrpc: "2.0", id: message.id, result: null }));
			}
		});

		await waitForEvent(c, "open");
		await expect(c.resync()).resolves.toBeNull();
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
});
