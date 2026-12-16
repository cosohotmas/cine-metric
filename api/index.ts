import type { IncomingMessage, ServerResponse } from "node:http";
import { createApp } from "../server";

const appPromise = createApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await appPromise;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      res.off("finish", done);
      res.off("close", done);
      res.off("error", onErr);
      resolve();
    };
    const onErr = (err: unknown) => {
      if (settled) return;
      settled = true;
      res.off("finish", done);
      res.off("close", done);
      res.off("error", onErr);
      reject(err);
    };
    res.on("finish", done);
    res.on("close", done);
    res.on("error", onErr);
    app(req, res);
  });
}
