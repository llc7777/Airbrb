import { once } from "node:events";

export default async function setup(project) {
  process.env.AIRBRB_MEMORY_DB = "1";
  const { default: app } = await import("../../backend/src/app.js");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  project.provide("apiURL", `http://127.0.0.1:${server.address().port}`);

  return () => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}
