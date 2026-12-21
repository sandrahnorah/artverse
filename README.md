# ARTVERSE GLOBAL

Where imagination becomes creation.

A global art, design, education, commerce and AI-powered
creative intelligence ecosystem.

## Technology
- Node.js
- Express
- MongoDB
- HTML, CSS and JavaScript
- Cloudinary
- AI provider integrations

## API
/api/v1

## Development
1. Copy .env.example to .env.
2. Configure MONGODB_URI.
3. Run npm install.
4. Run npm run dev.

## Production frontend and CORS
- Frontend API requests use `https://artverse-dvyo.onrender.com/api/v1` outside local development.
- Set `NODE_ENV=production` on the Render API service so session cookies are issued with `Secure` and `SameSite=None`.
- Set the backend's `CLIENT_ORIGINS` environment variable on Render to the exact deployed frontend origin (scheme and hostname, no API path), for example `https://your-frontend.example`.
- Keep `CLIENT_ORIGINS` comma-separated if multiple browser origins are needed. Do not add the API URL as a substitute for the frontend origin.
- Production session cookies use `HttpOnly`, `Secure`, and `SameSite=None` for cross-site HTTPS frontend/API requests. Browsers that block third-party cookies may still require a same-origin API proxy deployment.

## Project status
Phase 1: Technical foundation.
