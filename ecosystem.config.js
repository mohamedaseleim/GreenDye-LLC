module.exports = {
  apps: [
    {
      name: 'greendye-api',
      cwd: '/home/green/greendye-app/backend',
      script: 'server.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '750M',
      env: {
        NODE_ENV: 'production',
        PORT: 5000
      },
      error_file: '/home/green/greendye-data/logs/api-error.log',
      out_file: '/home/green/greendye-data/logs/api-output.log',
      time: true
    }
  ]
};
