const { app } = require("./app");

const port = Number(process.env.PORT) || 14013;
const host = process.env.HOST || "127.0.0.1";

const server = app.listen(port, host, () => {
  console.log(JSON.stringify({
    level: "info",
    event: "server_started",
    service: "propertysphere-backend",
    host,
    port,
    timestamp: new Date().toISOString()
  }));
});

function shutdown(signal) {
  console.log(JSON.stringify({
    level: "info",
    event: "shutdown_started",
    signal
  }));

  server.close(error => {
    if (error) {
      console.error(error);
      process.exitCode = 1;
    } else {
      console.log(JSON.stringify({ event: "server_stopped" }));
      process.exit(0);
    }
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));