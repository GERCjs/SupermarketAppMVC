const OrderModel = require('../models/orderModel');
const cartModel = require('../models/cartModel');

const ordersController = {
    showCheckout(req, res) {
        const cart = cartModel.ensureCart(req.session);
        if (!cart.length) {
            req.flash('error', 'Your cart is empty. Please add items before checkout.');
            return res.redirect('/cart');
        }

        const total = cartModel.calculateTotal(cart);
        return res.render('checkout', {
            cart,
            total,
            user: req.session.user
        });
    },

    placeOrder(req, res) {
        const cart = cartModel.ensureCart(req.session);
        if (!cart.length) {
            req.flash('error', 'Your cart is empty.');
            return res.redirect('/cart');
        }

        const { fullName, email, contact, address, notes, paymentMethod } = req.body;
        const userId = req.session.user.id;

        OrderModel.verifyStock([...cart], (stockErr, stockResult) => {
            if (stockErr) {
                console.error('ERROR checking stock before checkout:', stockErr);
                req.flash('error', 'Could not verify inventory. Please try again.');
                return res.redirect('/cart');
            }

            if (stockResult.insufficient.length) {
                req.session.cart = stockResult.adjustedCart;
                req.flash('error', `Insufficient stock for: ${stockResult.insufficient.join(', ')}. Quantities adjusted to available stock.`);
                return res.redirect('/cart');
            }

            const subtotal = cartModel.calculateTotal(cart);
            const deliveryFee = 5.00;
            const total = subtotal + deliveryFee;
            const transactionId = 'TXN' + Date.now() + Math.floor(Math.random() * 1000);
            const orderDate = new Date().toISOString().slice(0, 19).replace('T', ' ');

            OrderModel.createOrder({
                userId,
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
                    console.error('ERROR creating order:', createErr);
                    req.flash('error', 'Failed to place order. Please try again.');
                    return res.redirect('/checkout');
                }

                OrderModel.addOrderItems(orderId, cart, (itemsErr) => {
                    if (itemsErr) {
                        console.error('ERROR inserting order items:', itemsErr);
                        req.flash('error', 'Order created but items failed to save.');
                    }

                    OrderModel.decrementInventory(cart, (updateErr) => {
                        if (updateErr) {
                            console.error('ERROR updating product quantities:', updateErr);
                            req.flash('error', 'Order placed, but inventory update partially failed.');
                        }

                        req.session.cart = [];
                        return res.redirect('/orderHistory');
                    });
                });
            });
        });
    },

    orderHistory(req, res) {
        const userId = req.session.user.id;

        OrderModel.getOrdersForUser(userId, (err, orders) => {
            if (err) {
                console.error('ERROR fetching orders:', err);
                return res.render('orderHistory', { orders: [], user: req.session.user, messages: req.flash('success'), errors: req.flash('error') });
            }

            if (!orders.length) {
                return res.render('orderHistory', { orders: [], user: req.session.user, messages: req.flash('success'), errors: req.flash('error') });
            }

            const orderIds = orders.map(order => order.id);
            OrderModel.getItemsForOrders(orderIds, (itemErr, items) => {
                if (itemErr) {
                    console.error('ERROR fetching order items:', itemErr);
                    return res.render('orderHistory', { orders: [], user: req.session.user, messages: req.flash('success'), errors: req.flash('error') });
                }

                const itemsByOrder = {};
                items.forEach(item => {
                    if (!itemsByOrder[item.orderId]) itemsByOrder[item.orderId] = [];
                    itemsByOrder[item.orderId].push(item);
                });

                orders.forEach(order => {
                    order.items = itemsByOrder[order.id] || [];
                    const date = new Date(order.date);
                    order.date = date.toLocaleString('en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                });

                return res.render('orderHistory', {
                    orders,
                    user: req.session.user,
                    messages: req.flash('success'),
                    errors: req.flash('error')
                });
            });
        });
    },

    requestRefund(req, res) {
        const userId = req.session.user.id;
        const orderId = parseInt(req.params.id, 10);
        const reason = (req.body && req.body.reason) ? req.body.reason.trim() : '';

        if (Number.isNaN(orderId)) {
            req.flash('error', 'Invalid order.');
            return res.redirect('/orderHistory');
        }

        OrderModel.getOrderById(orderId, (err, order) => {
            if (err || !order || order.userId !== userId) {
                req.flash('error', 'Order not found.');
                return res.redirect('/orderHistory');
            }

            if (order.paymentMethod !== 'PayPal' && order.paymentMethod !== 'Stripe') {
                req.flash('error', 'Refunds are only available for PayPal or Stripe payments.');
                return res.redirect('/orderHistory');
            }

            if (order.refundStatus && order.refundStatus !== 'None') {
                req.flash('error', 'Refund already requested or processed.');
                return res.redirect('/orderHistory');
            }

            OrderModel.requestRefund(orderId, userId, reason, (updateErr, result) => {
                if (updateErr || result.affectedRows === 0) {
                    console.error('ERROR requesting refund:', updateErr);
                    req.flash('error', 'Failed to request refund.');
                    return res.redirect('/orderHistory');
                }

                req.flash('success', 'Refund request submitted.');
                return res.redirect('/orderHistory');
            });
        });
    }
};

module.exports = ordersController;
