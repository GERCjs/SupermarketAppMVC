const connection = require('../db');
const User = require('./user');
const OrderModel = require('./orderModel');

const AdminModel = {
    ensureSuperAdmin() {
        const username = 'superAdmin';
        const email = 'superadmin@admin.com';
        const password = 'superadmin@admin.com';
        const role = 'superAdmin';

        connection.query(
            'SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1',
            [username, email],
            (err, rows) => {
                if (err) {
                    console.error('Error checking super admin:', err);
                    return;
                }
                if (rows && rows.length) return;

                const insertSql = 'INSERT INTO users (username, email, password, address, contact, role) VALUES (?, ?, SHA1(?), ?, ?, ?)';
                connection.query(insertSql, [username, email, password, 'N/A', '00000000', role], (insertErr) => {
                    if (insertErr) {
                        console.error('Error creating super admin:', insertErr);
                    } else {
                        console.log('Super admin created');
                    }
                });
            }
        );
    },

    getOrdersWithItems(callback) {
        OrderModel.getAdminOrders(callback);
    },

    updateOrderStatus(orderId, status, callback) {
        OrderModel.updateOrderStatus(orderId, status, callback);
    },

    getUserById(id, callback) {
        User.getUserById(id, callback);
    },

    updateUser(id, data, callback) {
        User.updateUser(id, data, callback);
    },

    deleteUser(id, callback) {
        User.deleteUser(id, callback);
    }
};

module.exports = AdminModel;
