export {};
const processes = [
  Bun.spawn(["bun", "--bun", "vite", "apps/web"], { stdout: "inherit", stderr: "inherit" }),
  Bun.spawn(["bun", "apps/bridge/src/index.ts"], { stdout: "inherit", stderr: "inherit" }),
];

const shutdown = () => {
  for (const process of processes) process.kill();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await Promise.race(processes.map((process) => process.exited));
shutdown();
