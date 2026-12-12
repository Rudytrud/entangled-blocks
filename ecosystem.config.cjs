// pm2 process file for the VPS worker:  pm2 start ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: "entangled-worker",
      script: "node_modules/.bin/tsx",
      args: "worker/index.mts",
      cwd: __dirname,
      autorestart: true,
      max_restarts: 50,
      restart_delay: 5000,
      max_memory_restart: "300M",
      env: { NODE_ENV: "production" },
    },
  ],
};
