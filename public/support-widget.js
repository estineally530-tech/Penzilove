{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "penzilove",
  "main": "src/index.js",
  "compatibility_date": "2026-11-01",

  "assets": {
    "directory": "./public",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api/*"]
  },

  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "penzi-db",
      "database_id": "463a24d3-25ab-49db-a9df-4d21120ec2fa"
    }
  ],

  "r2_buckets": [
    {
      "binding": "PHOTOS",
      "bucket_name": "penzilove-photos"
    }
  ],

  "ai": {
    "binding": "AI"
  },

  "observability": {
    "enabled": true
  },

  "vars": {
    "APP_NAME": "Penzi",
    "APP_URL": "https://penzilove.co.ke",
    "SUPPORT_EMAIL": "hello@penzilove.co.ke"
  }
}
