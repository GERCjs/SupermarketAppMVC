const Product = require('../models/product');
const cartModel = require('../models/cartModel');
const OrderModel = require('../models/orderModel');
const Stripe = require('stripe');

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecretKey ? Stripe(stripeSecretKey) : null;

const cartController = {
    addToCart(req, res) {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10) || 1;

        Product.getProductById(productId, (err, product) => {
            if (err || !product) return res.status(404).send('Product not found');

            const cart = cartModel.ensureCart(req.session);
            const result = cartModel.addItem(cart, product, quantity);

            if (result.error) {
                req.flash('error', result.error);
                return res.redirect('/shopping');
            } else if (result.warning) {
                req.flash('error', result.warning);
            }

            res.redirect('/cart');
        });
    },

    viewCart(req, res) {
        const cart = cartModel.ensureCart(req.session);
        const total = cartModel.calculateTotal(cart);
        res.render('cart', {
            cart,
            total,
            user: req.session.user,
            errors: req.flash('error'),
            messages: req.flash('success')
        });
    },

    updateCart(req, res) {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10);

        const cart = cartModel.ensureCart(req.session);
        Product.getProductById(productId, (err, product) => {
            if (err || !product) {
                req.flash('error', 'Product not found');
                return res.redirect('/cart');
            }

            const updateResult = cartModel.updateQuantity(cart, product, quantity);

            if (updateResult.removed) {
                req.session.cart = cartModel.removeItem(cart, productId);
                req.flash('error', updateResult.error);
                return res.redirect('/cart');
            }

            if (updateResult.warning) req.flash('error', updateResult.warning);
            return res.redirect('/cart');
        });
    },

    removeItem(req, res) {
        const id = parseInt(req.params.id, 10);
        const cart = cartModel.ensureCart(req.session);
        req.session.cart = cartModel.removeItem(cart, id);
        res.redirect('/cart');
    },

    clearCart(req, res) {
        req.session.cart = cartModel.clearCart();
        res.redirect('/cart');
    },

    async createStripeCheckoutSession(req, res) {
        if (!stripe) {
            return res.status(500).json({ error: 'Stripe is not configured.' });
        }

        const cart = cartModel.ensureCart(req.session);
        if (!cart.length) {
            return res.status(400).json({ error: 'Your cart is empty.' });
        }

        try {
            const stockResult = await new Promise((resolve, reject) => {
                OrderModel.verifyStock([...cart], (stockErr, result) => {
                    if (stockErr) return reject(stockErr);
                    return resolve(result);
                });
            });

            if (stockResult.insufficient.length) {
                req.session.cart = stockResult.adjustedCart;
                return res.status(409).json({
                    error: `Insufficient stock for: ${stockResult.insufficient.join(', ')}. Cart updated.`,
                    cartUpdated: true
                });
            }

            const baseUrl = `${req.protocol}://${req.get('host')}`;
            const lineItems = cart.map((item) => {
                const productData = { name: item.productName };
                if (item.image) {
                    productData.images = [`${baseUrl}/images/${item.image}`];
                }

                return {
                    price_data: {
                        currency: 'sgd',
                        product_data: productData,
                        unit_amount: Math.round(item.price * 100)
                    },
                    quantity: item.quantity
                };
            });

            lineItems.push({
                price_data: {
                    currency: 'sgd',
                    product_data: { name: 'Delivery Fee' },
                    unit_amount: 500
                },
                quantity: 1
            });

            const session = await stripe.checkout.sessions.create({
                mode: 'payment',
                line_items: lineItems,
                success_url: `${baseUrl}/stripe/success?session_id={CHECKOUT_SESSION_ID}`,
                cancel_url: `${baseUrl}/cart?stripe=cancelled`,
                client_reference_id: `cart-${req.session.user?.id || 'guest'}-${Date.now()}`
            });

            return res.json({ url: session.url });
        } catch (err) {
            console.error('ERROR creating Stripe checkout session:', err);
            return res.status(500).json({ error: 'Failed to create Stripe    session.' });
        }
    },

    async stripeSuccess(req, res) {
        if (!stripe) {
            return res.status(500).send('Stripe is not configured.');
        }

        const { session_id: sessionId } = req.query;
        if (!sessionId) {
            return res.redirect('/cart');
        }

        try {
            const session = await stripe.checkout.sessions.retrieve(sessionId);
            if (!session || session.payment_status !== 'paid') {
                return res.redirect('/cart');
            }

            if (!req.session.stripeProcessed) req.session.stripeProcessed = {};
            if (req.session.stripeProcessed[sessionId]) {
                return res.redirect('/orderHistory');
            }
            req.session.stripeProcessed[sessionId] = true;

            const cart = cartModel.ensureCart(req.session);
            if (!cart.length) {
                return res.redirect('/orderHistory');
            }

            const user = req.session.user;
            const fullName = user.username;
            const email = user.email;
            const contact = user.contact;
            const address = user.address;
            const notes = '';
            const paymentMethod = 'Stripe';

            OrderModel.verifyStock([...cart], (stockErr, stockResult) => {
                if (stockErr) {
                    console.error('ERROR checking stock after Stripe payment:', stockErr);
                    return res.redirect('/cart');
                }

                if (stockResult.insufficient.length) {
                    req.session.cart = stockResult.adjustedCart;
                    return res.redirect('/cart');
                }

                const subtotal = cartModel.calculateTotal(cart);
                const deliveryFee = 5.00;
                const total = subtotal + deliveryFee;
                const transactionId = `STRIPE-${sessionId}`;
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
                    if (createErr) {
                        console.error('ERROR creating Stripe order:', createErr);
                        return res.redirect('/cart');
                    }

                    OrderModel.addOrderItems(orderId, cart, (itemsErr) => {
                        if (itemsErr) {
                            console.error('ERROR inserting Stripe order items:', itemsErr);
                        }

                        OrderModel.decrementInventory(cart, (updateErr) => {
                            if (updateErr) {
                                console.error('ERROR updating inventory after Stripe order:', updateErr);
                            }

                            req.session.cart = [];
                            return res.redirect('/orderHistory');
                        });
                    });
                });
            });
        } catch (err) {
            console.error('ERROR handling Stripe success:', err);
            return res.redirect('/cart');
        }
    }
};

module.exports = cartController;
