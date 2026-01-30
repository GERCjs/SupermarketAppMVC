const cartModel = require('../models/cartModel');
const OrderModel = require('../models/orderModel');
const paypalService = require('../services/paypal');

// Validate cart + stock before creating a PayPal order and return the total to charge.
function createOrderFromCart(req, res) {
    const cart = cartModel.ensureCart(req.session);
    if (!cart.length) {
        return res.status(400).json({ error: 'Your cart is empty.' });
    }

    return new Promise((resolve, reject) => {
        OrderModel.verifyStock([...cart], (stockErr, stockResult) => {
            if (stockErr) return reject(stockErr);

            if (stockResult.insufficient.length) {
                req.session.cart = stockResult.adjustedCart;
                res.status(409).json({
                    error: `Insufficient stock for: ${stockResult.insufficient.join(', ')}. Cart updated.`,
                    cartUpdated: true
                });
                return resolve(null);
            }

            const subtotal = cartModel.calculateTotal(cart);
            const deliveryFee = 5.00;
            const total = subtotal + deliveryFee;
            return resolve(total.toFixed(2));
        });
    });
}

const paypalController = {
    // Called by PayPal JS to create an order ID for the current cart.
    async createOrder(req, res) {
        try {
            const total = await createOrderFromCart(req, res);
            if (!total) return;
            const order = await paypalService.createOrder(total);
            return res.json(order);
        } catch (err) {
            console.error('ERROR creating PayPal order:', err);
            return res.status(500).json({ error: 'Failed to create PayPal order.' });
        }
    },

    // Called by PayPal JS after approval to capture payment and save the order.
    async captureOrder(req, res) {
        const cart = cartModel.ensureCart(req.session);
        if (!cart.length) {
            return res.status(400).json({ error: 'Your cart is empty.' });
        }

        const { orderID } = req.body;
        if (!orderID) {
            return res.status(400).json({ error: 'Missing PayPal order ID.' });
        }

        try {
            // Capture money in PayPal first, then create the local order records.
            const capture = await paypalService.captureOrder(orderID);
            if (capture.status !== 'COMPLETED') {
                return res.status(400).json({ error: 'Payment not completed.', details: capture });
            }

            const user = req.session.user;
            // Use profile data for delivery; adjust if you want a separate checkout form.
            const fullName = user.username;
            const email = user.email;
            const contact = user.contact;
            const address = user.address;
            const notes = '';
            const paymentMethod = 'PayPal';

            OrderModel.verifyStock([...cart], (stockErr, stockResult) => {
                if (stockErr) {
                    console.error('ERROR checking stock after PayPal capture:', stockErr);
                    return res.status(500).json({ error: 'Could not verify inventory.' });
                }

                if (stockResult.insufficient.length) {
                    req.session.cart = stockResult.adjustedCart;
                    return res.status(409).json({
                        error: `Insufficient stock for: ${stockResult.insufficient.join(', ')}. Cart updated.`,
                        cartUpdated: true
                    });
                }

                const subtotal = cartModel.calculateTotal(cart);
                const deliveryFee = 5.00;
                const total = subtotal + deliveryFee;
                const transactionId = `PAYPAL-${orderID}`;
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
                        console.error('ERROR creating PayPal order:', createErr);
                        return res.status(500).json({ error: 'Failed to save order.' });
                    }

                    OrderModel.addOrderItems(orderId, cart, (itemsErr) => {
                        if (itemsErr) {
                            console.error('ERROR inserting PayPal order items:', itemsErr);
                        }

                        // Inventory + cart cleanup happens after order items are saved.
                        OrderModel.decrementInventory(cart, (updateErr) => {
                            if (updateErr) {
                                console.error('ERROR updating inventory after PayPal order:', updateErr);
                            }

                            req.session.cart = [];
                            return res.json({ success: true });
                        });
                    });
                });
            });
        } catch (err) {
            console.error('ERROR capturing PayPal order:', err);
            return res.status(500).json({ error: 'Failed to capture PayPal order.' });
        }
    }
};

module.exports = paypalController;
