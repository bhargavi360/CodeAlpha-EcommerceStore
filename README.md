# Goodkind — E-commerce Store

A small full-stack store built for CodeAlpha Full Stack Development Task 1. It uses plain HTML, CSS, and JavaScript in the browser, with an Express API and SQLite persistence.

## Features

- Responsive product catalog with category filters, search, and price sorting
- Product detail views and quick add-to-bag actions
- Cart quantities, subtotal, and free shipping progress (cart is saved in the browser)
- Account registration and sign-in with bcrypt password hashing
- Authenticated checkout, order history, and server-side stock checks
- SQLite storage for users, products, orders, order items, and sign-in sessions

## Run locally

Requires Node.js 22 or newer (uses the built-in SQLite module).

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000). The SQLite database and session store are created in `data/` on first run. The catalog is seeded automatically.

For local development with automatic restarts, run `npm run dev`.

## Configuration

Set `PORT` to change the listening port. Before deploying, set `SESSION_SECRET` to a long, random value and set `NODE_ENV=production` when served over HTTPS. Product photos are served from Unsplash; an internet connection is needed to display them.

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/products` | List products; optional `category`, `q`, and `sort` query parameters |
| GET | `/api/products/:id` | Product detail |
| GET | `/api/me` | Current signed-in user |
| POST | `/api/register` | Create an account |
| POST | `/api/login` | Sign in |
| POST | `/api/logout` | Sign out |
| POST | `/api/orders` | Place an order (sign-in required) |
| GET | `/api/orders` | Current user's order history (sign-in required) |
