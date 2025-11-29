const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const multer = require('multer');
const path = require('path');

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
const cartController = require('./controller/cartController');
const ordersController = require('./controller/ordersController');
const adminController = require('./controller/adminController');

// Models
const OrderModel = require('./models/orderModel');
const AdminModel = require('./models/adminModel');

// Ensure required tables exist and admin user seeded
OrderModel.ensureTables();
AdminModel.ensureSuperAdmin();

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
app.get('/admin/orders', checkAuthenticated, checkAdmin, adminController.showOrders);

// Admin: Update order status
app.post(['/admin/orders/:id/status', '/admin/orders/status', '/admin/orders/status/'], checkAuthenticated, checkAdmin, adminController.updateOrderStatus);

// Edit user page
app.get('/editUsers/:id', checkAuthenticated, checkAdmin, adminController.showEditUser);

// Update user
app.post('/editUsers/:id', checkAuthenticated, checkAdmin, adminController.updateUser);

// Delete user
app.get('/deleteUser/:id', checkAuthenticated, checkAdmin, adminController.deleteUser);

// ==================== SHOPPING & PRODUCTS ====================
// Shopping page
app.get('/shopping', checkAuthenticated, supermarketController.listShopping);
// Live search API
app.get('/api/products', checkAuthenticated, supermarketController.searchProductsJson);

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
app.post('/add-to-cart/:id', checkAuthenticated, cartController.addToCart);

// View cart
app.get('/cart', checkAuthenticated, cartController.viewCart);

// Update cart quantity - FIXED ROUTE
app.post('/cart/update/:id', checkAuthenticated, cartController.updateCart);

// Remove item from cart
app.post('/cart/remove/:id', checkAuthenticated, cartController.removeItem);

// Clear cart
app.post('/cart/clear', checkAuthenticated, cartController.clearCart);

// ========== VIEW CHECKOUT PAGE ==========
app.get('/checkout', checkAuthenticated, ordersController.showCheckout);

// ========== PROCESS CHECKOUT (PLACE ORDER) ==========
app.post('/checkout', checkAuthenticated, ordersController.placeOrder);

// ========== VIEW ORDER HISTORY ==========
app.get('/orderHistory', checkAuthenticated, ordersController.orderHistory);


// ==================== SERVER ====================
const PORT = process.env.PORT || 3000;
app.listen(PORT);
