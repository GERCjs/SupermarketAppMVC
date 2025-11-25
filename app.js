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

// Home
app.get('/', (req, res) => {
    res.render('index', { user: req.session.user });
});

// User routes
app.get('/register', userController.showRegister);
app.post('/register', validateRegistration, userController.register);

app.get('/login', userController.showLogin);
app.post('/login', userController.login);

app.get('/profile', checkAuthenticated, userController.showProfile);
app.post('/profile', checkAuthenticated, userController.updateProfile);

app.get('/change-password', checkAuthenticated, userController.showChangePassword);
app.post('/change-password', checkAuthenticated, userController.changePassword);

app.get('/logout', userController.logout);

// Admin user management
app.get('/adminUsers', checkAuthenticated, checkAdmin, userController.listUsers);
app.get('/adminUsers/delete/:id', checkAuthenticated, checkAdmin, userController.deleteUser);

// Admin: Edit user page
// Show edit user page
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


// Shopping page
app.get('/shopping', checkAuthenticated, supermarketController.listShopping);

// Product routes
app.get('/product/:id', checkAuthenticated, supermarketController.viewProduct);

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

// Update cart quantity
app.post('/cart/edit/:id', checkAuthenticated, (req, res) => {
    const productId = parseInt(req.params.id, 10);
    const quantity = parseInt(req.body.quantity, 10);

    if (req.session.cart) {
        const item = req.session.cart.find(i => i.id === productId);
        if (item && quantity > 0) item.quantity = quantity;
    }
    res.redirect('/cart');
});

// Remove item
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

// Checkout
app.post('/checkout', checkAuthenticated, (req, res) => {
    req.session.cart = [];
    res.redirect('/orderHistory');
});

// Order history
app.get('/orderHistory', checkAuthenticated, (req, res) => {
    res.render('orderHistory', { orders: [], user: req.session.user });
});

// Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
