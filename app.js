const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const multer = require('multer');
const path = require('path');
const connection = require('./db');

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
    if (req.session.user && req.session.user.role === 'admin') return next();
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

// ==================== HOME ====================
app.get('/', (req, res) => {
    res.render('index', { user: req.session.user });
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

    const Product = require('./models/supermarket');
    Product.getProductById(productId, (err, product) => {
        if (err || !product) return res.status(404).send('Product not found');

        if (!req.session.cart) req.session.cart = [];

        const item = req.session.cart.find(i => i.id === productId);

        if (item) item.quantity += quantity;
        else req.session.cart.push({
            id: product.id,
            productName: product.productName,
            image: product.image,
            price: product.price,
            quantity
        });

        res.redirect('/cart');
    });
});

// View cart
app.get('/cart', checkAuthenticated, (req, res) => {
    const cart = req.session.cart || [];
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.render('cart', { cart, total, user: req.session.user });
});

// Update cart quantity - FIXED ROUTE
app.post('/cart/update/:id', checkAuthenticated, (req, res) => {
    const productId = parseInt(req.params.id, 10);
    const quantity = parseInt(req.body.quantity, 10);

    if (req.session.cart) {
        const item = req.session.cart.find(i => i.id === productId);
        if (item && quantity > 0) item.quantity = quantity;
    }
    res.redirect('/cart');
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
    console.log('=== GET /checkout ===');
    console.log('User:', req.session.user ? req.session.user.username : 'Not logged in');
    
    const cart = req.session.cart || [];
    console.log('Cart items:', cart.length);
    
    if (cart.length === 0) {
        console.log('❌ Cart is empty - redirecting to /cart');
        req.flash('error', 'Your cart is empty. Please add items before checkout.');
        return res.redirect('/cart');
    }
    
    const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    console.log('✅ Cart total: $' + total.toFixed(2));
    console.log('✅ Rendering checkout page...');
    
    res.render('checkout', { 
        cart: cart, 
        total: total, 
        user: req.session.user 
    });
});

// ========== PROCESS CHECKOUT (PLACE ORDER) ==========
app.post('/checkout', checkAuthenticated, (req, res) => {
    console.log('\n=== POST /checkout - Processing Order ===');
    
    const cart = req.session.cart || [];
    
    if (cart.length === 0) {
        console.log('❌ Cart is empty - cannot process order');
        req.flash('error', 'Your cart is empty.');
        return res.redirect('/cart');
    }
    
    // Get form data from checkout page
    const { fullName, email, contact, address, notes, paymentMethod } = req.body;
    console.log('📦 Order from:', fullName);
    console.log('💳 Payment method:', paymentMethod);
    
    const userId = req.session.user.id;
    
    // Calculate totals
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const deliveryFee = 5.00;
    const total = subtotal + deliveryFee;
    
    // Generate unique transaction ID
    const transactionId = 'TXN' + Date.now() + Math.floor(Math.random() * 1000);
    const orderDate = new Date().toISOString().slice(0, 19).replace('T', ' ');
    
    console.log('🔖 Transaction ID:', transactionId);
    console.log('💰 Total amount: $' + total.toFixed(2));
    console.log('📅 Order date:', orderDate);
    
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
            console.error('❌ ERROR creating order:', err);
            req.flash('error', 'Failed to place order. Please try again.');
            return res.redirect('/checkout');
        }
        
        const orderId = result.insertId;
        console.log('✅ Order created successfully! Order ID:', orderId);
        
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
        
        console.log('📦 Inserting', itemValues.length, 'order items...');
        
        connection.query(itemQuery, [itemValues], (err) => {
            if (err) {
                console.error('❌ ERROR inserting order items:', err);
                req.flash('error', 'Order created but items failed to save.');
            } else {
                console.log('✅ Order items saved successfully!');
            }
            
            // Step 3: Clear the cart
            req.session.cart = [];
            console.log('✅ Cart cleared');
            
            // Step 4: Set success message
            req.flash('success', '🎉 Order placed successfully! Transaction ID: ' + transactionId);
            
            // Step 5: Redirect to order history
            console.log('✅ Redirecting to /orderHistory\n');
            res.redirect('/orderHistory');
        });
    });
});

// ========== VIEW ORDER HISTORY ==========
app.get('/orderHistory', checkAuthenticated, (req, res) => {
    console.log('\n=== GET /orderHistory ===');
    const userId = req.session.user.id;
    console.log('👤 User ID:', userId);
    
    // Step 1: Get all orders for the user
    const orderQuery = `
        SELECT id, total, transactionId, date, paymentMethod, status
        FROM orders
        WHERE userId = ?
        ORDER BY date DESC
    `;
    
    connection.query(orderQuery, [userId], (err, orders) => {
        if (err) {
            console.error('❌ ERROR fetching orders:', err);
            return res.render('orderHistory', { orders: [], user: req.session.user });
        }
        
        console.log('📦 Found', orders.length, 'orders');
        
        // If no orders, render empty page
        if (orders.length === 0) {
            console.log('ℹ️ User has no orders yet');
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
                console.error('❌ ERROR fetching order items:', err);
                return res.render('orderHistory', { orders: [], user: req.session.user });
            }
            
            console.log('📦 Found', items.length, 'order items');
            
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
                
                console.log('📦 Order #' + order.id + ': ' + order.items.length + ' items, Total: $' + order.total.toFixed(2));
            });
            
            console.log('✅ Rendering orderHistory page\n');
            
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
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));