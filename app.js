        const express = require('express');
        // const mysql = require('mysql2');
        const session = require('express-session');
        const flash = require('connect-flash');
        const multer = require('multer');
        const connection = require('./db');
        const app = express();

        const path = require('path');
        app.set('views', path.join(__dirname, 'views')); 
        app.set('view engine', 'ejs');

        // Set up multer for file uploads
        const storage = multer.diskStorage({
            destination: (req, file, cb) => {
                cb(null, 'public/images'); // Directory to save uploaded files
            },
            filename: (req, file, cb) => {
                cb(null, file.originalname); 
            }
        });

        const upload = multer({ storage: storage });

        // Database connection moved into model (MVC). app.js no longer creates a direct connection here.

        // Set up view engine
        app.set('view engine', 'ejs');
        //  enable static files
        app.use(express.static('public'));
        // enable form processing
        app.use(express.urlencoded({
            extended: false
        }));

        //TO DO: Insert code for Session Middleware below 
        app.use(session({
            secret: 'secret',
            resave: false,
            saveUninitialized: true,
            // Session expires after 1 week of inactivity
            cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } 
        }));

        app.use(flash());

        // Middleware to check if user is logged in
        const checkAuthenticated = (req, res, next) => {
            if (req.session.user) {
                return next();
            } else {
                req.flash('error', 'Please log in to view this resource');
                res.redirect('/login');
            }
        };

        // Middleware to check if user is admin
        const checkAdmin = (req, res, next) => {
            if (req.session.user.role === 'admin') {
                return next();
            } else {
                req.flash('error', 'Access denied');
                res.redirect('/shopping');
            }
        };

        // Middleware for form validation
        const validateRegistration = (req, res, next) => {
            const { username, email, password, address, contact, role } = req.body;

            if (!username || !email || !password || !address || !contact || !role) {
                return res.status(400).send('All fields are required.');
            }
            
            if (password.length < 6) {
                req.flash('error', 'Password should be at least 6 or more characters long');
                req.flash('formData', req.body);
                return res.redirect('/register');
            }
            next();
        };

        // Define routes
        const supermarketController = require('./controller/supermarketController');
        const userController = require('./controller/userController');
        // Diagnostic: log exported keys and types to help debug route handler issues
        console.log('userController keys:', Object.keys(userController));
        Object.keys(userController).forEach(k => console.log(k, 'type=', typeof userController[k]));

        // Home page route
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

        app.get('/logout', userController.logout); // Only one logout route

        // Admin user management routes
        // List all users for admin
        app.get('/admin/users', checkAuthenticated, checkAdmin, userController.listUsers);
        app.get('/admin/users/delete/:id', checkAuthenticated, checkAdmin, userController.deleteUser);



        // Shopping routes
        app.get('/shopping', checkAuthenticated, supermarketController.listShopping);

        // Cart routes
        app.post('/add-to-cart/:id', checkAuthenticated, (req, res) => {
            const productId = parseInt(req.params.id, 10);
            const quantity = parseInt(req.body.quantity, 10) || 1;

            const Product = require('./models/supermarket');
            Product.getProductById(productId, (err, product) => {
                if (err) {
                    console.error('Error fetching product for cart:', err);
                    return res.status(500).send('Error adding to cart');
                }
                if (!product) return res.status(404).send('Product not found');

                if (!req.session.cart) req.session.cart = [];

                const existingItem = req.session.cart.find(item => item.id === productId);
                if (existingItem) {
                    existingItem.quantity += quantity;
                } else {
                    req.session.cart.push({
                        id: product.id,
                        productName: product.productName,
                        price: product.price,
                        quantity: quantity,
                        image: product.image
                    });
                }
                return res.redirect('/cart');
            });
        });

        app.get('/cart', checkAuthenticated, (req, res) => {
            const cart = req.session.cart || [];
            res.render('cart', { cart, user: req.session.user });
        });
        // Product routes
        app.get('/product/:id', checkAuthenticated, supermarketController.viewProduct);

        // Inventory route
        app.get('/inventory', checkAuthenticated, checkAdmin, supermarketController.listInventory);

        // Add product (Admin only)
        app.get('/addProduct', checkAuthenticated, checkAdmin, supermarketController.showAddProduct);
        app.post('/addProduct', checkAuthenticated, checkAdmin, upload.single('image'), supermarketController.addProduct);

        // Update product
        app.get('/updateProduct/:id', checkAuthenticated, checkAdmin, supermarketController.showUpdateProduct);
        app.post('/updateProduct/:id', checkAuthenticated, checkAdmin, upload.single('image'), supermarketController.updateProduct);

        // Delete product
        app.get('/deleteProduct/:id', checkAuthenticated, checkAdmin, supermarketController.deleteProduct);


        // Inventory route
        app.get('/inventory', checkAuthenticated, checkAdmin, supermarketController.listInventory);

        
        app.get('/orderHistory', checkAuthenticated, (req, res) => {
        
        res.render('orderHistory', { orders: [], user: req.session.user });
        });

        app.get('/cart', checkAuthenticated, (req, res) => {
        const cart = req.session.cart || [];
        // Calculate cart total
        const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
        res.render('cart', { cart, total, user: req.session.user });
        });

        // Add product to cart
        app.post('/add-to-cart/:id', checkAuthenticated, (req, res) => {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10) || 1;

        const Product = require('./models/supermarket'); // Your product model
        Product.getProductById(productId, (err, product) => {
            if (err || !product) return res.status(404).send('Product not found');
            
            if (!req.session.cart) req.session.cart = [];
            
            const index = req.session.cart.findIndex(item => item.id === productId);
            if (index !== -1) {
            req.session.cart[index].quantity += quantity;
            } else {
            req.session.cart.push({
                id: product.id,
                productName: product.productName,
                image: product.image,
                price: product.price,
                quantity: quantity
            });
            }
            res.redirect('/cart');
        });
        });

        // Render cart page
        app.get('/cart', checkAuthenticated, (req, res) => {
        const cart = req.session.cart || [];
        res.render('cart', { cart, user: req.session.user });
        });

        // Update quantity in cart
        app.post('/cart/update/:id', checkAuthenticated, (req, res) => {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10);

        if (req.session.cart) {
            const item = req.session.cart.find(i => i.id === productId);
            if (item && quantity > 0) item.quantity = quantity;
        }
        res.redirect('/cart');
        });
        app.post('/cart/remove/:id', checkAuthenticated, (req, res) => {
        const productId = parseInt(req.params.id, 10);
        if (req.session.cart) {
            req.session.cart = req.session.cart.filter(item => item.id !== productId);
        }
        res.redirect('/cart');
        });

        // Clear entire cart
        app.post('/cart/clear', checkAuthenticated, (req, res) => {
            req.session.cart = [];
            res.redirect('/cart');
    });

        // Checkout and clear cart
        app.post('/checkout', checkAuthenticated, (req, res) => {
        const userId = req.session.user.id;
        const cart = req.session.cart || [];

        req.session.cart = [];
        res.redirect('/orderHistory');
        });

        const PORT = process.env.PORT || 3000;
        app.listen(PORT, () => console.log(`Server running on port ${PORT}`));