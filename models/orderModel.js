const connection = require('../db');

const OrderModel = {
    ensureTables(callback) {
        const createOrdersTable = `
            CREATE TABLE IF NOT EXISTS orders (
                id INT AUTO_INCREMENT PRIMARY KEY,
                userId INT NOT NULL,
                total DECIMAL(10,2) NOT NULL,
                transactionId VARCHAR(50) NOT NULL,
                date DATETIME NOT NULL,
                fullName VARCHAR(255) NOT NULL,
                email VARCHAR(255) NOT NULL,
                contact VARCHAR(50) NOT NULL,
                address TEXT NOT NULL,
                notes TEXT NULL,
                paymentMethod VARCHAR(50) NOT NULL,
                status VARCHAR(50) NOT NULL DEFAULT 'Pending'
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `;

        const createOrderItemsTable = `
            CREATE TABLE IF NOT EXISTS order_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                orderId INT NOT NULL,
                productId INT NOT NULL,
                productName VARCHAR(200) NOT NULL,
                image VARCHAR(255) NOT NULL,
                quantity INT NOT NULL,
                price DECIMAL(10,2) NOT NULL,
                FOREIGN KEY (orderId) REFERENCES orders(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
        `;

        connection.query(createOrdersTable, (ordersErr) => {
            if (ordersErr) console.error('Error ensuring orders table:', ordersErr);
            connection.query(createOrderItemsTable, (itemsErr) => {
                if (itemsErr) console.error('Error ensuring order_items table:', itemsErr);
                if (callback) callback(itemsErr || ordersErr);
            });
        });
    },

    verifyStock(cartItems, callback) {
        const productIds = cartItems.map(item => item.id);
        if (productIds.length === 0) return callback(null, { adjustedCart: [], insufficient: [] });

        const stockQuery = 'SELECT id, quantity FROM products WHERE id IN (?)';
        connection.query(stockQuery, [productIds], (err, stockRows) => {
            if (err) return callback(err);

            const stockById = {};
            stockRows.forEach(row => { stockById[row.id] = row.quantity; });

            const insufficient = [];
            const adjustedCart = cartItems.map(item => {
                const available = stockById[item.id] != null ? stockById[item.id] : 0;
                if (item.quantity > available) {
                    insufficient.push(`${item.productName} (available: ${available})`);
                    return { ...item, quantity: available };
                }
                return item;
            }).filter(item => item.quantity > 0);

            return callback(null, { adjustedCart, insufficient });
        });
    },

    createOrder(orderData, callback) {
        const orderQuery = `
            INSERT INTO orders (userId, total, transactionId, date, fullName, email, contact, address, notes, paymentMethod, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')
        `;

        const values = [
            orderData.userId,
            orderData.total,
            orderData.transactionId,
            orderData.date,
            orderData.fullName,
            orderData.email,
            orderData.contact,
            orderData.address,
            orderData.notes || null,
            orderData.paymentMethod
        ];

        connection.query(orderQuery, values, (err, result) => {
            if (err) return callback(err);
            callback(null, result.insertId);
        });
    },

    addOrderItems(orderId, items, callback) {
        if (!items.length) return callback(null);

        const itemQuery = `
            INSERT INTO order_items (orderId, productId, productName, image, quantity, price)
            VALUES ?
        `;

        const itemValues = items.map(item => [
            orderId,
            item.id,
            item.productName,
            item.image,
            item.quantity,
            item.price
        ]);

        connection.query(itemQuery, [itemValues], callback);
    },

    decrementInventory(items, callback) {
        if (!items.length) return callback(null);

        let pending = items.length;
        let firstError = null;

        items.forEach(item => {
            connection.query(
                'UPDATE products SET quantity = quantity - ? WHERE id = ?',
                [item.quantity, item.id],
                (err) => {
                    if (err && !firstError) firstError = err;
                    pending -= 1;
                    if (pending === 0) callback(firstError);
                }
            );
        });
    },

    getOrdersForUser(userId, callback) {
        const orderQuery = `
            SELECT id, total, transactionId, date, paymentMethod, status
            FROM orders
            WHERE userId = ?
            ORDER BY date DESC
        `;

        connection.query(orderQuery, [userId], callback);
    },

    getItemsForOrders(orderIds, callback) {
        if (!orderIds.length) return callback(null, []);

        const itemQuery = `
            SELECT orderId, productId, productName, image, quantity, price
            FROM order_items
            WHERE orderId IN (?)
        `;

        connection.query(itemQuery, [orderIds], callback);
    },

    getAdminOrders(callback) {
        const ordersQuery = `
            SELECT 
                o.id,
                o.userId,
                o.fullName AS orderFullName,
                o.email AS orderEmail,
                o.total,
                o.transactionId,
                o.date,
                o.paymentMethod,
                o.status,
                u.username AS existingUsername,
                u.email AS existingUserEmail
            FROM orders o
            LEFT JOIN users u ON o.userId = u.id
            ORDER BY o.date DESC
        `;

        connection.query(ordersQuery, (err, orders) => {
            if (err || !orders || !orders.length) return callback(err, orders || [], {});

            const orderIds = orders.map(o => o.id);
            this.getItemsForOrders(orderIds, (itemErr, items) => {
                if (itemErr) return callback(itemErr);

                const itemsByOrder = {};
                items.forEach(it => {
                    if (!itemsByOrder[it.orderId]) itemsByOrder[it.orderId] = [];
                    itemsByOrder[it.orderId].push(it);
                });

                callback(null, orders, itemsByOrder);
            });
        });
    },

    updateOrderStatus(orderId, status, callback) {
        connection.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId], callback);
    }
};

module.exports = OrderModel;
