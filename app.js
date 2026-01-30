const express = require('express');
require('dotenv').config(); // Load PayPal and DB env vars before controllers/services use them
const session = require('express-session');
const flash = require('connect-flash');
const multer = require('multer');
const path = require('path');
const axios = require('axios');

const app = express();

// View engine
app.set('views', path.join(__dirname, 'views'));
app.set('view engine', 'ejs');

// Static files
app.use(express.static('public'));
app.use(express.urlencoded({ extended: false }));
app.use(express.json()); // Needed for PayPal AJAX requests (JSON bodies)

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
const productController = require('./controller/productController');
const userController = require('./controller/userController');
const cartController = require('./controller/cartController');
const ordersController = require('./controller/ordersController');
const adminController = require('./controller/adminController');
const paypalController = require('./controller/paypalController');
const netsController = require('./controller/netsController');
const netsQr = require('./services/nets');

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
// Admin: Process refund
app.post('/admin/orders/:id/refund', checkAuthenticated, checkAdmin, adminController.processRefund);
// Admin: Reject refund
app.post('/admin/orders/:id/refund-reject', checkAuthenticated, checkAdmin, adminController.rejectRefund);

// Edit user page
app.get('/editUsers/:id', checkAuthenticated, checkAdmin, adminController.showEditUser);

// Update user
app.post('/editUsers/:id', checkAuthenticated, checkAdmin, adminController.updateUser);

// Delete user
app.get('/deleteUser/:id', checkAuthenticated, checkAdmin, adminController.deleteUser);

// ==================== SHOPPING & PRODUCTS ====================
// Shopping page
app.get('/shopping', checkAuthenticated, productController.listShopping);
// Live search API
app.get('/api/products', checkAuthenticated, productController.searchProductsJson);

// Product details
app.get('/product/:id', checkAuthenticated, productController.viewProduct);

// ==================== ADMIN INVENTORY ====================
// Inventory (admin)
app.get('/inventory', checkAuthenticated, checkAdmin, productController.listInventory);

// Add product (admin)
app.get('/addProduct', checkAuthenticated, checkAdmin, productController.showAddProduct);
app.post('/addProduct', checkAuthenticated, checkAdmin, upload.single('image'), productController.addProduct);

// Update product (admin)
app.get('/editProduct/:id', checkAuthenticated, checkAdmin, productController.showUpdateProduct);
app.post('/editProduct/:id', checkAuthenticated, checkAdmin, upload.single('image'), productController.updateProduct);

// Delete product (admin)
app.get('/deleteProduct/:id', checkAuthenticated, checkAdmin, productController.deleteProduct);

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

// ==================== PAYPAL API ====================
// Create and capture orders from the cart page using the PayPal SDK
app.post('/api/paypal/create-order', checkAuthenticated, paypalController.createOrder);
app.post('/api/paypal/capture-order', checkAuthenticated, paypalController.captureOrder);

// ==================== STRIPE API ====================
// Create a Stripe Checkout Session from the cart
app.post('/api/stripe/create-checkout-session', checkAuthenticated, cartController.createStripeCheckoutSession);
// Stripe success redirect
app.get('/stripe/success', checkAuthenticated, cartController.stripeSuccess);

//netsqr
app.post('/generateNETSQR', checkAuthenticated, netsQr.generateQrCode);
app.get("/nets-qr/success", (req, res) => {
    res.render('netsTxnSuccessStatus', { message: 'Transaction Successful!' });
});
app.get("/nets-qr/fail", (req, res) => {
    res.render('netsTxnFailStatus', { message: 'Transaction Failed. Please try again.' });
})


//errors
app.get('/401', (req, res) => {
    res.render('401', { errors: req.flash('error') });
});

//Endpoint in your backend which is a Server-Sent Events (SSE) endpoint that allows your frontend (browser) 
//to receive real-time updates about the payment status of a NETS QR transaction.
app.get('/sse/payment-status/:txnRetrievalRef', async (req, res) => {
    res.set({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
    });

    const txnRetrievalRef = req.params.txnRetrievalRef;
    let pollCount = 0;
    const maxPolls = 60; // 5 minutes if polling every 5s
    let frontendTimeoutStatus = 0;

    const finalizeNetsOrder = async () => {
        const cart = req.session.cart || [];
        if (!cart.length) return;

        if (!req.session.netsProcessed) req.session.netsProcessed = {};
        if (req.session.netsProcessed[txnRetrievalRef]) return;
        req.session.netsProcessed[txnRetrievalRef] = true;

        const user = req.session.user;
        const fullName = user.username;
        const email = user.email;
        const contact = user.contact;
        const address = user.address;
        const notes = '';
        const paymentMethod = 'NETS QR';

        return new Promise((resolve, reject) => {
            OrderModel.verifyStock([...cart], (stockErr, stockResult) => {
                if (stockErr) return reject(stockErr);

                if (stockResult.insufficient.length) {
                    req.session.cart = stockResult.adjustedCart;
                    return resolve();
                }

                const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
                const deliveryFee = 5.00;
                const total = subtotal + deliveryFee;
                const transactionId = `NETS-${txnRetrievalRef}`;
                const orderDate = new Date().toISOString().slice(0, 19).replace('T', ' ');

                OrderModel.createOrder({
                    userId: user.id,
                    total,
                    transactionId,
                    date: orderDate,
                    fullName,
                    email,
                    contact,
                    address,
                    notes,
                    paymentMethod
                }, (createErr, orderId) => {
                    if (createErr) return reject(createErr);

                    OrderModel.addOrderItems(orderId, cart, (itemsErr) => {
                        if (itemsErr) console.error('ERROR inserting NETS order items:', itemsErr);

                        OrderModel.decrementInventory(cart, (updateErr) => {
                            if (updateErr) console.error('ERROR updating inventory after NETS order:', updateErr);
                            req.session.cart = [];
                            resolve();
                        });
                    });
                });
            });
        });
    };

    const interval = setInterval(async () => {
        pollCount++;

        try {
            // Call the NETS query API
            const response = await axios.post(
                'https://sandbox.nets.openapipaas.com/api/v1/common/payments/nets-qr/query',
                { txn_retrieval_ref: txnRetrievalRef, frontend_timeout_status: frontendTimeoutStatus },
                {
                    headers: {
                        'api-key': process.env.API_KEY || process.env.API,
                        'project-id': process.env.PROJECT_ID,
                        'Content-Type': 'application/json'
                    }
                }
            );

            console.log("Polling response:", response.data);
            // Send the full response to the frontend
            res.write(`data: ${JSON.stringify(response.data)}\n\n`);
        
          const resData = response.data.result.data;

            // Decide when to end polling and close the connection
            //Check if payment is successful
            if (resData.response_code == "00" && resData.txn_status === 1) {
                await finalizeNetsOrder();
                // Payment success: send a success message
                res.write(`data: ${JSON.stringify({ success: true })}\n\n`);
                clearInterval(interval);
                res.end();
            } else if (frontendTimeoutStatus == 1 && resData && (resData.response_code !== "00" || resData.txn_status === 2)) {
                // Payment failure: send a fail message
                res.write(`data: ${JSON.stringify({ fail: true, ...resData })}\n\n`);
                clearInterval(interval);
                res.end();
            }

        } catch (err) {
            clearInterval(interval);
            res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
            res.end();
        }


        // Timeout
        if (pollCount >= maxPolls) {
            clearInterval(interval);
            frontendTimeoutStatus = 1;
            res.write(`data: ${JSON.stringify({ fail: true, error: "Timeout" })}\n\n`);
            res.end();
        }
    }, 5000);

    req.on('close', () => {
        clearInterval(interval);
    });
});


// ==================== NETS QR ====================
app.get('/nets-qr', checkAuthenticated, netsController.showNetsQr);

// ========== VIEW CHECKOUT PAGE ==========
app.get('/checkout', checkAuthenticated, ordersController.showCheckout);

// ========== PROCESS CHECKOUT (PLACE ORDER) ==========
app.post('/checkout', checkAuthenticated, ordersController.placeOrder);

// ========== VIEW ORDER HISTORY ==========
app.get('/orderHistory', checkAuthenticated, ordersController.orderHistory);
// ========== REQUEST REFUND ==========
app.post('/orderHistory/refund-request/:id', checkAuthenticated, ordersController.requestRefund);


// ==================== SERVER ====================
const PORT = process.env.PORT || 3000;
app.listen(PORT);
