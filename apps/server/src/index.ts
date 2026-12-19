import http from "node:http";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 3001);
const app = createApp();
const server = http.createServer(app);

server.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});
