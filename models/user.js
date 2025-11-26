const connection = require('../db');

const User = {
    // Create a new user
    createUser: (userData, callback) => {
        const { username, email, password, address, contact, role } = userData;
        const sql = 'INSERT INTO users (username, email, password, address, contact, role) VALUES (?, ?, SHA1(?), ?, ?, ?)';
        
        connection.query(sql, [username, email, password, address, contact, role], callback);
    },

    // Get user by email
    getUserByEmail: (email, callback) => {
        const sql = 'SELECT * FROM users WHERE email = ?';
        connection.query(sql, [email], (err, results) => {
            if (err) return callback(err);
            callback(null, results.length > 0 ? results[0] : null);
        });
    },

    // Get user by ID
    getUserById: (id, callback) => {
        const sql = 'SELECT id, username, email, address, contact, role FROM users WHERE id = ?';
        connection.query(sql, [id], (err, results) => {
            if (err) return callback(err);
            callback(null, results.length > 0 ? results[0] : null);
        });
    },

    // Authenticate user
    authenticateUser: (email, password, callback) => {
        const sql = 'SELECT * FROM users WHERE email = ? AND password = SHA1(?)';
        connection.query(sql, [email, password], (err, results) => {
            if (err) return callback(err);
            callback(null, results.length > 0 ? results[0] : null);
        });
    },

    // Update user profile
    updateUser: (id, userData, callback) => {
        const { username, email, address, contact, role } = userData;
        const sql = 'UPDATE users SET username = ?, email = ?, address = ?, contact = ?, role = ? WHERE id = ?';

        connection.query(sql, [username, email, address, contact, role, id], callback);
    },



    // Verify current password
    verifyPassword: (id, password, callback) => {
        const sql = 'SELECT id FROM users WHERE id = ? AND password = SHA1(?)';
        connection.query(sql, [id, password], (err, results) => {
            if (err) return callback(err);
            callback(null, results.length > 0);
        });
    },

    // Update password
    updatePassword: (id, newPassword, callback) => {
        const sql = 'UPDATE users SET password = SHA1(?) WHERE id = ?';
        connection.query(sql, [newPassword, id], callback);
    },

    // Get all users (admin only)
    getAllUsers: (callback) => {
        const sql = 'SELECT id, username, email, address, contact, role FROM users ORDER BY id';
        connection.query(sql, callback);
    },

    // Delete user (admin only)
    deleteUser: (id, callback) => {
        const sql = 'DELETE FROM users WHERE id = ?';
        connection.query(sql, [id], callback);
    },

    // Get total number of users
    getUserCount: (callback) => {
        const sql = 'SELECT COUNT(*) AS count FROM users';
        connection.query(sql, (err, results) => {
            if (err) return callback(err);
            callback(null, results[0].count);
        });
    }
};

module.exports = User;
