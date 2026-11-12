# QuickBite — MERN Food Delivery Starter

A beginner-friendly MERN food-delivery project with:
- Restaurant/menu browsing and cart
- Browser location permission + manual delivery address
- Register/login with JWT
- Profile page
- Order placement and order history
- Payment choice: Cash on Delivery or Stripe Checkout placeholder
- Service reviews and ratings
- Customer care messages and message history
- Seller dashboard for adding dishes, editing prices, and setting discounts
- Animated delivery welcome screen and responsive restaurant search
- MongoDB models for users, restaurants, orders, reviews

## Requirements
- Node.js 20+
- MongoDB local or Atlas connection string

## Run backend
```bash
cd server
cp .env.example .env
npm install
npm run dev
```
Set `MONGO_URI` and a long random `JWT_SECRET` in `server/.env`.

On first startup, QuickBite creates one demo seller account:
```text
Email: seller@quickbite.demo
Password: QuickBiteSeller!2026
```
Set `SELLER_EMAIL` and `SELLER_PASSWORD` in `server/.env` before first startup to choose different credentials. The seller can sign in from the regular login page and open **Kitchen** in the navigation.

## Run frontend
Open another terminal:
```bash
cd client
npm install
npm run dev
```
Frontend runs at http://localhost:5173 and backend at http://localhost:3000 by default. Set `PORT` in `server/.env` to change the backend port; if you do, set `VITE_API_URL` in `client/.env` to `http://localhost:<port>/api`.

## Important notes
- Payment is intentionally in safe demo mode. The current checkout supports Cash on Delivery and a clearly labeled simulated online payment. Do not collect real card details. To accept real payments, integrate Stripe/Razorpay on the server using their official checkout/hosted payment flow and verify payment webhooks.
- Location is requested only after the user clicks “Use my location”. If permission is denied, enter an address manually.
- This is a starter project, not production-ready. Before deployment add validation, rate limiting, CSRF strategy where applicable, secure cookies/token handling, logging, tests, image uploads, and payment webhook verification.
