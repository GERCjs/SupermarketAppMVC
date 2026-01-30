const AdminModel = require('../models/adminModel');
const OrderModel = require('../models/orderModel');
const paypalService = require('../services/paypal');
const Stripe = require('stripe');

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripe = stripeSecretKey ? Stripe(stripeSecretKey) : null;

const adminController = {
    showOrders(req, res) {
        AdminModel.getOrdersWithItems((err, orders, itemsByOrder) => {
            if (err) {
                console.error('ERROR fetching admin orders:', err);
                req.flash('error', 'Failed to load orders');
                return res.redirect('/inventory');
            }

            if (!orders || orders.length === 0) {
                return res.render('adminDashboard', { orders: [], itemsByOrder: {}, user: req.session.user });
            }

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
    },

    updateOrderStatus(req, res) {
        req.body.orderId = req.body.orderId || req.params.id;
        const orderId = parseInt(req.body.orderId, 10);
        const { status } = req.body || {};
        const allowedStatuses = ['Delivered', 'Shipping', 'Pending Shipping'];

        if (Number.isNaN(orderId) || !allowedStatuses.includes(status)) {
            req.flash('error', 'Invalid status update');
            return res.redirect('/admin/orders');
        }

        AdminModel.updateOrderStatus(orderId, status, (err, result) => {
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
    },

    showEditUser(req, res) {
        const userId = req.params.id;
        AdminModel.getUserById(userId, (err, userToEdit) => {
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
    },

    updateUser(req, res) {
        const userId = req.params.id;
        const { username, email, address, contact, role } = req.body;

        AdminModel.updateUser(userId, { username, email, address, contact, role }, (err) => {
            if (err) {
                req.flash('error', 'Error updating user');
                return res.redirect('/editUsers/' + userId);
            }

            req.flash('success', 'User updated successfully');
            res.redirect('/adminUsers');
        });
    },

    deleteUser(req, res) {
        const userId = req.params.id;

        AdminModel.deleteUser(userId, (err) => {
            if (err) {
                req.flash('error', 'Error deleting user');
                return res.redirect('/adminUsers');
            }

            req.flash('success', 'User deleted successfully');
            res.redirect('/adminUsers');
        });
    },

    async processRefund(req, res) {
        const orderId = parseInt(req.params.id, 10);
        if (Number.isNaN(orderId)) {
            req.flash('error', 'Invalid order.');
            return res.redirect('/admin/orders');
        }

        try {
            const order = await new Promise((resolve, reject) => {
                OrderModel.getOrderById(orderId, (err, row) => {
                    if (err) return reject(err);
                    resolve(row);
                });
            });

            if (!order) {
                req.flash('error', 'Order not found.');
                return res.redirect('/admin/orders');
            }

            if (order.refundStatus !== 'Requested') {
                req.flash('error', 'Refund is not in requested state.');
                return res.redirect('/admin/orders');
            }

            let refundId = '';
            if (order.paymentMethod === 'PayPal') {
                const txnId = order.transactionId || '';
                const orderIdPart = txnId.startsWith('PAYPAL-') ? txnId.replace('PAYPAL-', '') : null;
                if (!orderIdPart) {
                    req.flash('error', 'Missing PayPal order reference.');
                    return res.redirect('/admin/orders');
                }

                const orderDetails = await paypalService.getOrder(orderIdPart);
                const captureId = orderDetails?.purchase_units?.[0]?.payments?.captures?.[0]?.id;
                if (!captureId) {
                    req.flash('error', 'Could not locate PayPal capture ID.');
                    return res.redirect('/admin/orders');
                }

                const refund = await paypalService.refundCapture(captureId);
                if (!refund || (refund.status !== 'COMPLETED' && refund.status !== 'PENDING')) {
                    req.flash('error', 'PayPal refund failed.');
                    return res.redirect('/admin/orders');
                }
                refundId = refund.id;
            } else if (order.paymentMethod === 'Stripe') {
                if (!stripe) {
                    req.flash('error', 'Stripe is not configured.');
                    return res.redirect('/admin/orders');
                }

                const txnId = order.transactionId || '';
                const sessionId = txnId.startsWith('STRIPE-') ? txnId.replace('STRIPE-', '') : null;
                if (!sessionId) {
                    req.flash('error', 'Missing Stripe session reference.');
                    return res.redirect('/admin/orders');
                }

                const session = await stripe.checkout.sessions.retrieve(sessionId);
                const paymentIntentId = session.payment_intent;
                if (!paymentIntentId) {
                    req.flash('error', 'Could not locate Stripe payment intent.');
                    return res.redirect('/admin/orders');
                }

                const refund = await stripe.refunds.create({ payment_intent: paymentIntentId });
                refundId = refund.id;
            } else {
                req.flash('error', 'Refunds are only supported for PayPal or Stripe orders.');
                return res.redirect('/admin/orders');
            }

            await new Promise((resolve, reject) => {
                OrderModel.markRefunded(orderId, req.session.user.id, refundId, (err) => {
                    if (err) return reject(err);
                    resolve();
                });
            });

            req.flash('success', 'Refund processed.');
            return res.redirect('/admin/orders');
        } catch (err) {
            console.error('ERROR processing refund:', err);
            req.flash('error', 'Failed to process refund.');
            return res.redirect('/admin/orders');
        }
    },

    rejectRefund(req, res) {
        const orderId = parseInt(req.params.id, 10);
        if (Number.isNaN(orderId)) {
            req.flash('error', 'Invalid order.');
            return res.redirect('/admin/orders');
        }

        OrderModel.markRefundRejected(orderId, req.session.user.id, (err, result) => {
            if (err || result.affectedRows === 0) {
                req.flash('error', 'Failed to reject refund.');
            } else {
                req.flash('success', 'Refund request rejected.');
            }
            return res.redirect('/admin/orders');
        });
    }
};

module.exports = adminController;
