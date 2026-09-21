# AllerG Eats

## Purpose
A web application that helps users find restaurants based on food allergy safety.

## Technology Stack
- React
- Vite
- Node.js
- Express
- MySQL
- Aiven
- GitHub

## Current Architecture

React Frontend
      ↓
Express REST API
      ↓
Aiven MySQL Database

## Local development

From `client`, run `npm install` and `npm run dev` to start the frontend on http://localhost:3000. Run `npm run build` for a production build and
`npm run lint` to check the frontend code.

## Frontend organization

`client/src/App.jsx` defines the routes and shared providers. `pages/` contains
route screens: `auth/` groups login, registration, and password recovery, while
landing, preferences, and restaurants each have their own page file. Folder
names do not determine URLs; the route map in `App.jsx` does.

Shared UI lives in `components/`, navigation in `router/`, form helpers in
`utils/`, and allergy options in `constants/allergens.js`. `index.css` defines
the global baseline and `styles/pages.css` holds the shared visual design.

## Frontend routing

The frontend uses browser history with clean paths such as `/register`,
`/preferences`, and `/account/preferences`. Links and form redirects navigate without reloading the app, and browser Back/Forward buttons are supported.
Vite handles direct links and refreshes during local development.

When deploying `client/dist`, configure the frontend host to serve `index.html` for application routes that do not match a static file. Keep API routes separate from this fallback. Otherwise, refreshing or directly opening a nested URL can return a 404. The Express server currently serves only the API.

## Planned Features
- Loggin In 
- Sign Up 
- Fogot Password
- Prefrence Selection of user
- Update Prefrences 