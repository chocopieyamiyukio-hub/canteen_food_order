# Database Integration Guide

This project is currently a static HTML, CSS, and JavaScript website. To connect it to a database, add a backend server between the website and the database.

Do not connect browser JavaScript directly to MySQL, PostgreSQL, or MongoDB. The browser should call backend API routes, and the backend should read/write the database securely.

## Recommended Structure

```text
canteen-food-ordering/
  customer/
    index.html
    products.html
    cart.html
    checkout.html
    orders.html
  staff/
    index.html
  css/
    styles.css
  js/
    main.js
  backend/
    server.js
    routes/
    models/
    database/
```

For a school project, a good stack is:

- Frontend: your current HTML, CSS, JavaScript
- Backend: Node.js + Express
- Database: MySQL or PostgreSQL
- Authentication: session or JWT login

## Main Database Tables

```sql
CREATE TABLE users (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'staff', 'admin') NOT NULL DEFAULT 'customer',
  student_id VARCHAR(50),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL
);

CREATE TABLE products (
  id INT PRIMARY KEY AUTO_INCREMENT,
  category_id INT NOT NULL,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  price DECIMAL(10, 2) NOT NULL,
  image_url VARCHAR(255),
  stock_count INT NOT NULL DEFAULT 0,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE orders (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  pickup_time TIME,
  payment_method ENUM('COD', 'Bank Transfer') NOT NULL,
  shop_id VARCHAR(50) NOT NULL,
  status ENUM('Pending', 'Accepted', 'Preparing', 'Ready for Pickup', 'Completed', 'Cancelled') NOT NULL DEFAULT 'Pending',
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  updated_by INT NULL,
  total_amount DECIMAL(10, 2) NOT NULL,
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE order_items (
  id INT PRIMARY KEY AUTO_INCREMENT,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  size VARCHAR(50),
  quantity INT NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

CREATE TABLE order_status_history (
  id INT PRIMARY KEY AUTO_INCREMENT,
  order_id INT NOT NULL,
  status ENUM('Pending', 'Accepted', 'Preparing', 'Ready for Pickup', 'Completed', 'Cancelled') NOT NULL,
  changed_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (changed_by) REFERENCES users(id)
);

CREATE TABLE notifications (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  order_id INT NOT NULL,
  message VARCHAR(255) NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE menu_notices (
  id INT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(120) NOT NULL,
  message TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

## API Routes To Build

Customer routes:

```text
GET    /api/products
GET    /api/products/:id
POST   /api/auth/register
POST   /api/auth/login
POST   /api/orders
GET    /api/my-orders
```

Staff routes:

```text
GET    /api/staff/dashboard
GET    /api/staff/orders
PATCH  /api/staff/orders/:id/status
PATCH  /api/staff/products/:id/stock
POST   /api/staff/notices
```

`PATCH /api/staff/orders/:id/status` must verify that the authenticated staff member owns
the order's `shop_id`, validate only the next permitted state, update `updated_at` and
`updated_by`, insert `order_status_history`, create a customer notification, and broadcast
the updated order through WebSocket/SSE. Customers may only read their own orders.

## Frontend Changes

Right now `js/main.js` stores products in a local JavaScript array and saves the cart in `localStorage`.

When you add a backend:

1. Replace the `products` array with `fetch("/api/products")`.
2. Keep cart UI in the browser until checkout.
3. On checkout, send cart items to `POST /api/orders`.
4. Load `orders.html` from `GET /api/my-orders`.
5. Load `staff/index.html` dashboard data from `GET /api/staff/dashboard`.
6. Staff status buttons should call `PATCH /api/staff/orders/:id/status`.

Example product fetch:

```js
const loadProducts = async () => {
  const response = await fetch("/api/products");
  const products = await response.json();
  renderProductCards(document.querySelector("#product-grid"), products);
};
```

Example place order request:

```js
await fetch("/api/orders", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    pickupTime: "10:30",
    paymentMethod: "COD",
    notes: "Less spicy",
    items: getCart()
  })
});
```

## Separating Customer And Staff

The customer pages should not link to the staff page. Staff should enter from:

```text
staff/index.html
```

In a real backend, protect all staff routes using authentication:

```js
if (req.user.role !== "staff" && req.user.role !== "admin") {
  return res.status(403).json({ message: "Staff access required" });
}
```

This prevents students from opening staff pages or changing orders.

## Best Next Step

Build the backend with Node.js, Express, and MySQL/PostgreSQL. Then connect these pages to API routes one by one:

1. Products
2. Product details
3. Checkout orders
4. My orders
5. Staff dashboard
6. Staff order status updates
