# meteoGH — Ghana Meteorological Agency Weather Intelligence Platform

A production-ready, responsive national weather intelligence platform for the **Ghana Meteorological Agency (GMet)** covering all **16 administrative regions** and **37 WMO WIGOS synoptic/automatic weather stations**.

## Architecture & Tech Stack

- **Frontend**: Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix/shadcn UI primitives, Recharts, Leaflet (with verified GHA ADM1 16-region GeoJSON), TanStack Query, Lucide Icons
- **Backend**: Next.js Route Handlers (`/api/*`), Server-Sent Events (`/api/weather/stream`), Drizzle ORM + PostgreSQL with **PostGIS** (`ST_Distance` WGS84 geography queries), TTL Caching & Rate Limiting
- **Meteorological Providers (Zero-Key Public APIs)**:
  - **Primary (Official)**: Ghana Meteorological Agency WIS 2.0 OGC API (`https://wis2.meteo.gov.gh/oapi`) — stations & SYNOP observations
  - **Supplementary (Model & Archive)**: Open-Meteo Forecast (`https://api.open-meteo.com/v1/forecast`) & ERA5 Historical Reanalysis (`https://archive-api.open-meteo.com/v1/archive`)
  - **Supplementary (MET Norway)**: Public Locationforecast 2.0 API (`https://api.met.no/weatherapi/locationforecast/2.0`, no API key required) providing global 9-day forecasts
  - **Supplementary (Wttr.in)**: Public Global Weather JSON API (`https://wttr.in/{lat},{lon}?format=j1`, no API key required) providing current weather, 3-day outlook, and astronomy sunrise/sunset
  - **Atmospheric Composition (Air Quality & Harmattan Dust)**: Open-Meteo CAMS Air Quality API (`https://air-quality-api.open-meteo.com/v1/air-quality`, no API key required) tracking PM2.5, PM10, and Harmattan dust
- **Authentication**: Firebase Authentication (Google Sign-In) for user preferences, saved locations, favorite stations, and authenticated advisory publishing

## Environment Variables

All integrated meteorological APIs are key-free public services. Runtime database credentials (Cloud SQL variables) and `GEMINI_API_KEY` / `APP_URL` are injected automatically in Google AI Studio:

- `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`

## Database & Geospatial Setup

Schema is defined in `src/db/schema.ts` and managed with Drizzle Kit (`src/db/drizzle.config.ts`). PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis;`) is used alongside Haversine (`R = 6371 km`) for nearest-station computation.

## Testing

Run unit tests for the Haversine distance algorithm, nearest suitable station selector, freshness scoring, and CSV export:

```bash
npx --yes tsx --test lib/weather/haversine.test.ts lib/weather/providers.test.ts
```

## Build & Production Deployment

```bash
npm install
npm run lint
npm run build
npm run start
```
