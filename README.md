# PixelMart — Backend API

PixelMart Backend is the server-side application powering the PixelMart digital products marketplace. It provides REST API endpoints for authentication, product management, users, sellers, orders, payments, reviews, and AI-powered product recommendations.

## Live API

https://pixelmart-server-60zu.onrender.com

## Frontend Repository

https://github.com/tasfiaanam27/pixelmart-client

## Features

### Authentication and Authorization
- User authentication using Better Auth.
- Role-based access control.
- Separate access permissions for Admin, Seller, and Buyer.
- Protected API endpoints.

### Product Management
- Create and manage digital products.
- Retrieve product listings and product details.
- Product categories and filtering.
- Product approval and rejection workflows.
- Product image and digital asset storage.

### User Management
- Manage user profiles.
- Administrative user management.
- Role-based permissions.

### Seller Management
- Seller application handling.
- Seller profile management.
- Seller product management.
- Seller dashboard and finance information.
- Seller review management.

### Order and Payment Management
- Order creation and management.
- Stripe payment integration.
- Stripe webhook handling.
- Administrative order and payment management.

### Review Management
- Submit and retrieve product reviews.
- Administrative review management.

### AI Product Recommendations
- AI-powered product recommendation service.
- Natural-language product queries.
- Recommendations grounded in available marketplace products.
- Integration with an external AI API through the backend.
- API key kept on the server side.

## Technology Stack

- Node.js
- Express.js 5
- TypeScript
- MongoDB
- Mongoose
- Better Auth
- Stripe
- Cloudflare R2
- AI API integration
- dotenv

## Project Architecture

The backend follows a modular, feature-based architecture.

```text
src/
├── config/
│   └── db.ts
├── constants/
├── lib/
├── middleware/
├── module/
│   ├── admin/
│   ├── ai/
│   ├── home/
│   ├── order/
│   ├── product/
│   ├── review/
│   ├── seller/
│   └── user/
├── scripts/
├── services/
└── server.ts
```

Each module groups related functionality, keeping the application organized and easier to maintain.

## Getting Started

### Prerequisites
- Node.js
- npm
- MongoDB database
- Required third-party service credentials

### Installation

Clone the repository:

```bash
git clone https://github.com/tasfiaanam27/pixelmart-server.git
cd pixelmart-server
```

Install dependencies:

```bash
npm install
```

### Environment Variables

Create a `.env` file in the project root.

Configure the environment variables required by the application, including:

```env
PORT=5000
CLIENT_URL=http://localhost:3000
MONGODB_URI=your_mongodb_connection_string
```

You must also configure the required Better Auth, Stripe, Cloudflare R2, and AI provider credentials according to the backend configuration.

**Important:** Never commit `.env` files, API keys, database credentials, or payment secrets to GitHub.

### Run in Development

```bash
npm run dev
```

### Build

```bash
npm run build
```

### Start Production Server

```bash
npm start
```

## API Health Check

Once the server is running, check its health using:

```text
GET /api/health
```

Expected response:

```json
{
  "success": true,
  "message": "PixelMart server is healthy."
}
```

## Deployment

The backend is deployed on Render.

**Live API:** https://pixelmart-server-60zu.onrender.com

