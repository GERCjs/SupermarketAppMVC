const AdminModel = require('../models/adminModel');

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
    }
};

module.exports = adminController;
