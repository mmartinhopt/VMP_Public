// Example PM2 configuration. Copy to ecosystem.config.js and adjust for your environment.
module.exports = {
  apps: [
    {
      name: "vmp-frontend",
      cwd: "./frontend",
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1",
      max_memory_restart: "700M",
      env: {
        PORT: 3000,
        NODE_ENV: "production",
        NEXT_PUBLIC_API_URL: "https://api.example.com",
      },
    },
    {
      name: "vmp-backend",
      cwd: "./backend",
      script: "node",
      args: "dist/main.js",
      max_memory_restart: "700M",
      env: {
        PORT: 3001,
        HOST: "127.0.0.1",
        NODE_ENV: "production",
        CORS_ORIGINS: "https://app.example.com",
      },
    },
  ],
};
