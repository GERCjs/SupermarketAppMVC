const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const multer = require('multer');
const path = require('path');
const connection = require('./db');
const Product = require('./models/supermarket');

const app = express();

// View engine
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

// Static files
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false }));

// Sessions
app.use(session({
    secret: 'secret',
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 }
}));

app.use(flash());

// Multer storage
const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, 'public/images'),
    filename: (req, file, cb) => cb(null, file.originalname)
});
const upload = multer({ storage });

// Middlewares
const checkAuthenticated = (req, res, next) => {
    if (req.session.user) return next();
    req.flash('error', 'Please log in to view this resource');
    res.redirect('/login');
};

const checkAdmin = (req, res, next) => {
    if (req.session.user && (req.session.user.role === 'admin' || req.session.user.role === 'superAdmin')) return next();
    req.flash('error', 'Access denied');
    res.redirect('/shopping');
};

const validateRegistration = (req, res, next) => {
    const { username, email, password, address, contact, role } = req.body;
    if (!username || !email || !password || !address || !contact || !role)
        return res.status(400).send('All fields are required.');

    if (password.length < 6) {
        req.flash('error', 'Password should be at least 6 characters long');
        req.flash('formData', req.body);
        return res.redirect('/register');
    }
    next();
};

// Controllers
const supermarketController = require('./controller/supermarketController');
const userController = require('./controller/userController');

// Ensure required tables exist (orders and order_items) so checkout/order history work
const ensureOrderTables = () => {
    const createOrdersTable = `
        CREATE TABLE IF NOT EXISTS orders (
            id INT AUTO_INCREMENT PRIMARY KEY,
            userId INT NOT NULL,
            total DECIMAL(10,2) NOT NULL,
            transactionId VARCHAR(50) NOT NULL,
            date DATETIME NOT NULL,
            fullName VARCHAR(255) NOT NULL,
            email VARCHAR(255) NOT NULL,
            contact VARCHAR(50) NOT NULL,
            address TEXT NOT NULL,
            notes TEXT NULL,
            paymentMethod VARCHAR(50) NOT NULL,
            status VARCHAR(50) NOT NULL DEFAULT 'Pending'
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    const createOrderItemsTable = `
        CREATE TABLE IF NOT EXISTS order_items (
            id INT AUTO_INCREMENT PRIMARY KEY,
            orderId INT NOT NULL,
            productId INT NOT NULL,
            productName VARCHAR(200) NOT NULL,
            image VARCHAR(255) NOT NULL,
            quantity INT NOT NULL,
            price DECIMAL(10,2) NOT NULL,
            FOREIGN KEY (orderId) REFERENCES orders(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    connection.query(createOrdersTable, (err) => {
        if (err) console.error('Error ensuring orders table:', err);
    });

    connection.query(createOrderItemsTable, (err) => {
        if (err) console.error('Error ensuring order_items table:', err);
    });
};

ensureOrderTables();

// Ensure super admin exists
const ensureSuperAdmin = () => {
    const username = 'superAdmin';
    const email = 'superadmin@admin.com';
    const password = 'superadmin@admin.com';
    const role = 'superAdmin';

    connection.query('SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1', [username, email], (err, rows) => {
        if (err) {
            console.error('Error checking super admin:', err);
            return;
        }
        if (rows && rows.length) return; // already exists

        const insertSql = 'INSERT INTO users (username, email, password, address, contact, role) VALUES (?, ?, SHA1(?), ?, ?, ?)';
        connection.query(insertSql, [username, email, password, 'N/A', '00000000', role], (insertErr) => {
            if (insertErr) {
                console.error('Error creating super admin:', insertErr);
            } else {
                console.log('Super admin created');
            }
        });
    });
};

ensureSuperAdmin();

// ==================== HOME ====================
app.get('/', (req, res) => {
    const sessionUser = req.session ? req.session.user : null;
    if (sessionUser && (sessionUser.role === 'admin' || sessionUser.role === 'superAdmin')) return res.redirect('/inventory');
    if (sessionUser && sessionUser.role === 'user') return res.redirect('/shopping');
    return res.redirect('/login');
});

// ==================== USER ROUTES ====================
app.get('/register', userController.showRegister);
app.post('/register', validateRegistration, userController.register);

app.get('/login', userController.showLogin);
app.post('/login', userController.login);

app.get('/profile', checkAuthenticated, userController.showProfile);
app.post('/profile', checkAuthenticated, userController.updateProfile);

app.get('/change-password', checkAuthenticated, userController.showChangePassword);
app.post('/change-password', checkAuthenticated, userController.changePassword);

app.get('/logout', userController.logout);

// ==================== ADMIN USER MANAGEMENT ====================
app.get('/adminUsers', checkAuthenticated, checkAdmin, userController.listUsers);
app.get('/adminUsers/delete/:id', checkAuthenticated, checkAdmin, userController.deleteUser);

// Admin: Orders dashboard
app.get('/admin/orders', checkAuthenticated, checkAdmin, (req, res) => {
    const ordersQuery = `
        SELECT 
            o.id,
            o.userId,
            o.fullName AS orderFullName,
            o.email AS orderEmail,
            o.total,
            o.transactionId,
            o.date,
            o.paymentMethod,
            o.status,
            u.username AS existingUsername,
            u.email AS existingUserEmail
        FROM orders o
        LEFT JOIN users u ON o.userId = u.id
        ORDER BY o.date DESC
    `;

    connection.query(ordersQuery, (err, orders) => {
        if (err) {
            console.error('ERROR fetching admin orders:', err);
            req.flash('error', 'Failed to load orders');
            return res.redirect('/inventory');
        }

        if (!orders || orders.length === 0) {
            return res.render('adminDashboard', { orders: [], itemsByOrder: {}, user: req.session.user });
        }

        const orderIds = orders.map(o => o.id);
        const itemsQuery = `
            SELECT orderId, productName, quantity, price
            FROM order_items
            WHERE orderId IN (?)
        `;

        connection.query(itemsQuery, [orderIds], (itemErr, items) => {
            if (itemErr) {
                console.error('ERROR fetching order items for admin:', itemErr);
                req.flash('error', 'Failed to load order items');
                return res.render('adminDashboard', { orders: [], itemsByOrder: {}, user: req.session.user });
            }

            const itemsByOrder = {};
            items.forEach(it => {
                if (!itemsByOrder[it.orderId]) itemsByOrder[it.orderId] = [];
                itemsByOrder[it.orderId].push(it);
            });

            orders.forEach(order => {
                const date = new Date(order.date);
                order.dateFormatted = date.toLocaleString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                order.displayName = order.existingUsername || order.orderFullName || 'Deleted User';
                order.displayEmail = order.existingUserEmail || order.orderEmail || 'N/A';
                order.userDeleted = !order.existingUsername;
            });

            res.render('adminDashboard', { orders, itemsByOrder, user: req.session.user });
        });
    });
});

// Admin: Update order status
app.post(['/admin/orders/:id/status', '/admin/orders/status', '/admin/orders/status/'], checkAuthenticated, checkAdmin, (req, res) => {
    // Support param or body orderId
    req.body.orderId = req.body.orderId || req.params.id;
    return updateOrderStatus(req, res);
});

function updateOrderStatus(req, res) {
    const orderId = parseInt(req.body.orderId, 10);
    const { status } = req.body || {};
    const allowedStatuses = ['Delivered', 'Shipping', 'Pending Shipping'];

    if (Number.isNaN(orderId) || !allowedStatuses.includes(status)) {
        req.flash('error', 'Invalid status update');
        return res.redirect('/admin/orders');
    }

    connection.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId], (err, result) => {
        if (err) {
            console.error('ERROR updating order status:', err);
            req.flash('error', 'Failed to update order status');
            return res.redirect('/admin/orders');
        }

        if (result.affectedRows === 0) {
            req.flash('error', 'Order not found');
        } else {
            req.flash('success', 'Order status updated');
        }
        return res.redirect('/admin/orders');
    });
}

// Edit user page
app.get('/editUsers/:id', checkAuthenticated, checkAdmin, (req, res) => {
    const User = require('./models/user');
    const userId = req.params.id;

    User.getUserById(userId, (err, userToEdit) => {
        if (err || !userToEdit) {
            req.flash('error', 'User not found');
            return res.redirect('/adminUsers');
        }

        res.render('editUsers', {
            userToEdit,
            user: req.session.user,
            messages: req.flash('success'),
            errors: req.flash('error')
        });
    });
});

// Update user
app.post('/editUsers/:id', checkAuthenticated, checkAdmin, (req, res) => {
    const User = require('./models/user');
    const userId = req.params.id;
    const { username, email, address, contact, role } = req.body;

    User.updateUser(userId, { username, email, address, contact, role }, (err) => {
        if (err) {
            req.flash('error', 'Error updating user');
            return res.redirect('/editUsers/' + userId);
        }

        req.flash('success', 'User updated successfully');
        res.redirect('/adminUsers');
    });
});

// Delete user
app.get('/deleteUser/:id', checkAuthenticated, checkAdmin, (req, res) => {
    const User = require('./models/user');
    const userId = req.params.id;

    User.deleteUser(userId, (err) => {
        if (err) {
            req.flash('error', 'Error deleting user');
            return res.redirect('/adminUsers');
        }

        req.flash('success', 'User deleted successfully');
        res.redirect('/adminUsers');
    });
});

// ==================== SHOPPING & PRODUCTS ====================
// Shopping page
app.get('/shopping', checkAuthenticated, supermarketController.listShopping);

// Product details
app.get('/product/:id', checkAuthenticated, supermarketController.viewProduct);

// ==================== ADMIN INVENTORY ====================
// Inventory (admin)
app.get('/inventory', checkAuthenticated, checkAdmin, supermarketController.listInventory);

// Add product (admin)
app.get('/addProduct', checkAuthenticated, checkAdmin, supermarketController.showAddProduct);
app.post('/addProduct', checkAuthenticated, checkAdmin, upload.single('image'), supermarketController.addProduct);

// Update product (admin)
app.get('/editProduct/:id', checkAuthenticated, checkAdmin, supermarketController.showUpdateProduct);
app.post('/editProduct/:id', checkAuthenticated, checkAdmin, upload.single('image'), supermarketController.updateProduct);

// Delete product (admin)
app.get('/deleteProduct/:id', checkAuthenticated, checkAdmin, supermarketController.deleteProduct);

// ==================== SHOPPING CART ====================
// Add to cart
app.post('/add-to-cart/:id', checkAuthenticated, (req, res) => {
    const productId = parseInt(req.params.id, 10);
    const quantity = parseInt(req.body.quantity, 10) || 1;

    Product.getProductById(productId, (err, product) => {
        if (err || !product) return res.status(404).send('Product not found');

        // Block adding items that are out of stock
        if (product.quantity <= 0) {
            req.flash('error', `${product.productName} is out of stock`);
            return res.redirect('/shopping');
        }

        if (!req.session.cart) req.session.cart = [];

        const item = req.session.cart.find(i => i.id === productId);
        const existingQty = item ? item.quantity : 0;
        const desiredQty = existingQty + quantity;
        const finalQty = Math.min(desiredQty, product.quantity);

        if (finalQty < desiredQty) {
            req.flash('error', `Only ${product.quantity} of ${product.productName} available`);
        }

        if (item) {
            item.quantity = finalQty;
        } else {
            req.session.cart.push({
                id: product.id,
                productName: product.productName,
                image: product.image,
                price: product.price,
                quantity: finalQty
            });
        }

        res.redirect('/cart');
    });
});

// View cart
app.get('/cart', checkAuthenticated, (req, res) => {
    const cart = req.session.cart || [];
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.render('cart', { 
        cart, 
        total, 
        user: req.session.user,
        errors: req.flash('error'),
        messages: req.flash('success')
    });
});

// Update cart quantity - FIXED ROUTE
app.post('/cart/update/:id', checkAuthenticated, (req, res) => {
    const productId = parseInt(req.params.id, 10);
    const quantity = parseInt(req.body.quantity, 10);

    if (!req.session.cart) return res.redirect('/cart');

    Product.getProductById(productId, (err, product) => {
        if (err || !product) {
            req.flash('error', 'Product not found');
            return res.redirect('/cart');
        }

        const item = req.session.cart.find(i => i.id === productId);

        if (!item) return res.redirect('/cart');

        if (product.quantity <= 0) {
            // Remove item if now out of stock
            req.session.cart = req.session.cart.filter(i => i.id !== productId);
            req.flash('error', `${product.productName} is no longer in stock and was removed from your cart`);
            return res.redirect('/cart');
        }

        const newQty = Math.min(Math.max(quantity, 1), product.quantity);
        if (quantity > product.quantity) {
            req.flash('error', `Only ${product.quantity} of ${product.productName} available`);
        }
        item.quantity = newQty;
        return res.redirect('/cart');
    });
});

// Remove item from cart
app.post('/cart/remove/:id', checkAuthenticated, (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (req.session.cart)
        req.session.cart = req.session.cart.filter(i => i.id !== id);

    res.redirect('/cart');
});

// Clear cart
app.post('/cart/clear', checkAuthenticated, (req, res) => {
    req.session.cart = [];
    res.redirect('/cart');
});

// ========== VIEW CHECKOUT PAGE ==========
app.get('/checkout', checkAuthenticated, (req, res) => {
    const cart = req.session.cart || [];
    
    if (cart.length === 0) {
        req.flash('error', 'Your cart is empty. Please add items before checkout.');
        return res.redirect('/cart');
    }
    
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    
    res.render('checkout', { 
        cart: cart, 
        total: total, 
        user: req.session.user 
    });
});

// ========== PROCESS CHECKOUT (PLACE ORDER) ==========
app.post('/checkout', checkAuthenticated, (req, res) => {
    const cart = req.session.cart || [];
    
    if (cart.length === 0) {
        req.flash('error', 'Your cart is empty.');
        return res.redirect('/cart');
    }
    
    // Get form data from checkout page
    const { fullName, email, contact, address, notes, paymentMethod } = req.body;
    
    const userId = req.session.user.id;
    
    // Calculate totals
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const deliveryFee = 5.00;
    const total = subtotal + deliveryFee;
    
    // Generate unique transaction ID
    const transactionId = 'TXN' + Date.now() + Math.floor(Math.random() * 1000);
    const orderDate = new Date().toISOString().slice(0, 19).replace('T', ' ');
    
    // Step 0: Verify stock for all items before placing order
    const productIds = cart.map(item => item.id);
    const stockQuery = 'SELECT id, quantity FROM products WHERE id IN (?)';

    connection.query(stockQuery, [productIds], (stockErr, stockRows) => {
        if (stockErr) {
            console.error(' ERROR checking stock before checkout:', stockErr);
            req.flash('error', 'Could not verify inventory. Please try again.');
            return res.redirect('/cart');
        }

        const stockById = {};
        stockRows.forEach(row => { stockById[row.id] = row.quantity; });

        const insufficient = [];
        cart.forEach(item => {
            const available = stockById[item.id] != null ? stockById[item.id] : 0;
            if (item.quantity > available) {
                insufficient.push(`${item.productName} (available: ${available})`);
                item.quantity = available;
            }
        });

        if (insufficient.length > 0) {
            // Adjust cart to available quantities (or remove if zero) and redirect
            req.session.cart = cart.filter(item => item.quantity > 0);
            req.flash('error', `Insufficient stock for: ${insufficient.join(', ')}. Quantities adjusted to available stock.`);
            return res.redirect('/cart');
        }

        // Step 1: Insert order into orders table
        const orderQuery = `
            INSERT INTO orders (userId, total, transactionId, date, fullName, email, contact, address, notes, paymentMethod, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
        `;
        
        const orderValues = [
            userId, 
            total, 
            transactionId, 
            orderDate, 
            fullName, 
            email, 
            contact, 
            address, 
            notes || null, 
            paymentMethod
        ];
        
        connection.query(orderQuery, orderValues, (err, result) => {
            if (err) {
                console.error(' ERROR creating order:', err);
                req.flash('error', 'Failed to place order. Please try again.');
                return res.redirect('/checkout');
            }
            
            const orderId = result.insertId;
            
            // Step 2: Insert order items into order_items table
            const itemQuery = `
                INSERT INTO order_items (orderId, productId, productName, image, quantity, price) 
                VALUES ?
            `;
            
            const itemValues = cart.map(item => [
                orderId,
                item.id,
                item.productName,
                item.image,
                item.quantity,
                item.price
            ]);
            
            connection.query(itemQuery, [itemValues], (err) => {
                if (err) {
                    console.error(' ERROR inserting order items:', err);
                    req.flash('error', 'Order created but items failed to save.');
                }

                // Step 3: Decrease inventory quantities for purchased items
                let pendingUpdates = cart.length;
                let updateError = null;

                cart.forEach(item => {
                    connection.query(
                        'UPDATE products SET quantity = quantity - ? WHERE id = ?',
                        [item.quantity, item.id],
                        (updateErr) => {
                            if (updateErr && !updateError) {
                                updateError = updateErr;
                            }
                            pendingUpdates -= 1;
                            if (pendingUpdates === 0) {
                                if (updateError) {
                                    console.error(' ERROR updating product quantities:', updateError);
                                    req.flash('error', 'Order placed, but inventory update partially failed.');
                                }
                                // Step 4: Clear the cart
                                req.session.cart = [];
                                return res.redirect('/orderHistory');
                            }
                        }
                    );
                });
            });
        });
    });
});

// ========== VIEW ORDER HISTORY ==========
app.get('/orderHistory', checkAuthenticated, (req, res) => {
    const userId = req.session.user.id;
    
    // Step 1: Get all orders for the user
    const orderQuery = `
        SELECT id, total, transactionId, date, paymentMethod, status
        FROM orders
        WHERE userId = ?
        ORDER BY date DESC
    `;
    
    connection.query(orderQuery, [userId], (err, orders) => {
        if (err) {
            console.error(' ERROR fetching orders:', err);
            return res.render('orderHistory', { orders: [], user: req.session.user });
        }
        
        // If no orders, render empty page
        if (orders.length === 0) {
            return res.render('orderHistory', { orders: [], user: req.session.user });
        }
        
        // Step 2: Get items for all orders
        const orderIds = orders.map(order => order.id);
        const itemQuery = `
            SELECT orderId, productId, productName, image, quantity, price
            FROM order_items
            WHERE orderId IN (?)
        `;
        
        connection.query(itemQuery, [orderIds], (err, items) => {
            if (err) {
                console.error(' ERROR fetching order items:', err);
                return res.render('orderHistory', { orders: [], user: req.session.user });
            }
            
            
            // Step 3: Group items by orderId
            const itemsByOrder = {};
            items.forEach(item => {
                if (!itemsByOrder[item.orderId]) {
                    itemsByOrder[item.orderId] = [];
                }
                itemsByOrder[item.orderId].push(item);
            });
            
            // Step 4: Attach items to each order and format dates
            orders.forEach(order => {
                order.items = itemsByOrder[order.id] || [];
                
                // Format date nicely
                const date = new Date(order.date);
                order.date = date.toLocaleString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                });
                
            });
            
            
            // Step 5: Render order history page with all data
            res.render('orderHistory', { 
                orders: orders, 
                user: req.session.user 
            });
        });
    });
});


// ==================== SERVER ====================
const PORT = process.env.PORT || 3000;
app.listen(PORT);
