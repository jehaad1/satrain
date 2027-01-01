import { createRoomServer } from "@satrain/collab/server";
import { WebSocketServer } from "ws";
import { fileStore } from "./file-store.ts";

const port = Number(process.env["PORT"] ?? 1234);
const rooms = createRoomServer({
  store: fileStore(process.env["ROOMS_DIR"] ?? "./rooms"),
  onError: (error, room) => console.error(room, error),
});

// Only this computer can reach it until you say otherwise (`HOST=0.0.0.0`): read the warning below first.
const host = process.env["HOST"] ?? "localhost";
const server = new WebSocketServer({ port, host });
/**
 * WARNING: anyone who can reach this server can open, read and change ANY room, just by knowing or guessing its name.
 * That is fine on your own computer and nowhere else. Before you publish it, find out here who is asking and what they
 * may do. The token is the one your app puts in the address: `useRoom({ room, url: async () => `wss://…?token=${await getToken()}` })`.
 *
 *   const user = await verifyYourSessionToken(token);           // your sign-in service; throw or null when it is not valid
 *   if (!user) return "none";
 *   return (await yourDatabase.roleOf(user.id, room)) ?? "none"; // "write", "read" or "none"
 */
async function accessOf(_token: string | null, _room: string): Promise<"write" | "read" | "none"> {
  return "write";
}

/** The room and the token of an address; `null` for an address that is none (anybody can send anything). */
function parse(address: string): { room: string; token: string | null } | null {
  try {
    const { pathname, searchParams } = new URL(`http://localhost${address}`);
    const room = decodeURIComponent(pathname.slice(pathname.lastIndexOf("/") + 1));
    return room === "" ? null : { room, token: searchParams.get("token") };
  } catch {
    return null;
  }
}

server.on("connection", (socket, request) => {
  const asked = parse(request.url ?? "/");
  if (!asked) {
    socket.close(1008, "Name a room.");
    return;
  }
  const { room, token } = asked;
  // The first messages may arrive while the check is running.
  const early: Buffer[] = [];
  const hold = (data: Buffer): void => void early.push(data);
  socket.on("message", hold);
  socket.on("error", () => socket.terminate());

  accessOf(token, room).then(
    (access) => {
      if (socket.readyState !== socket.OPEN) return;
      if (access === "none") {
        socket.close(4403, "You have no access to this document.");
        return;
      }
      const connection = rooms.connect(socket, room, { readOnly: access === "read" });
      socket.off("message", hold);
      for (const data of early) connection.receive(data);
      socket.on("message", (data: Buffer) => connection.receive(data));
      socket.on("close", () => connection.close());
    },
    () => socket.close(1011, "The check failed. Try again."),
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    server.close();
    for (const socket of server.clients) socket.close(1001);
    void rooms.close().then(() => process.exit(0));
  });

console.log(`Rooms are open on ws://${host}:${port}`);
