/**
 * Function-based Product model (MVC style)
 * Uses the application's MySQL connection from '../db'.
 *
 * Exports an object with methods:
 *  - getAllProducts(callback)
 *  - getProductById(productId, callback)
 *  - addProduct(product, callback)
 *  - updateProduct(productId, product, callback)
 *  - deleteProduct(productId, callback)
 *
 * SQL queries operate on a `students` table with fields:
 *   productId, productName, quantity, price, image
 */

const db = require('../db');

const ProductModel = {
	/**
	 * Get all products
	 * callback(err, results)
	 */
	getAllProducts(callback) {
		const sql = 'SELECT productId, productName, quantity, price, image FROM students';
		db.query(sql, (err, results) => {
			return callback(err, results);
		});
	},

	/**
	 * Get a single product by ID
	 * callback(err, product|null)
	 */
	getProductById(productId, callback) {
		const sql = 'SELECT productId, productName, quantity, price, image FROM students WHERE productId = ? LIMIT 1';
		db.query(sql, [productId], (err, results) => {
			if (err) return callback(err);
			const product = results && results.length ? results[0] : null;
			return callback(null, product);
		});
	},

	/**
	 * Add a new product
	 * product: { productName, quantity, price, image }
	 * callback(err, insertInfo)
	 */
	addProduct(product, callback) {
		const sql = 'INSERT INTO students (productName, quantity, price, image) VALUES (?, ?, ?, ?)';
		const params = [product.productName, product.quantity, product.price, product.image];
		db.query(sql, params, (err, result) => {
			if (err) return callback(err);
			// return insertId and affectedRows for convenience
			return callback(null, { insertId: result.insertId, affectedRows: result.affectedRows });
		});
	},

	/**
	 * Update an existing product by ID
	 * product: { productName, quantity, price, image }
	 * callback(err, updateInfo)
	 */
	updateProduct(productId, product, callback) {
		const sql = 'UPDATE students SET productName = ?, quantity = ?, price = ?, image = ? WHERE productId = ?';
		const params = [product.productName, product.quantity, product.price, product.image, productId];
		db.query(sql, params, (err, result) => {
			if (err) return callback(err);
			// return affectedRows for confirmation
			return callback(null, { affectedRows: result.affectedRows });
		});
	},

	/**
	 * Delete a product by ID
	 * callback(err, deleteInfo)
	 */
	deleteProduct(productId, callback) {
		const sql = 'DELETE FROM students WHERE productId = ?';
		db.query(sql, [productId], (err, result) => {
			if (err) return callback(err);
			return callback(null, { affectedRows: result.affectedRows });
		});
	}
};

module.exports = ProductModel;

