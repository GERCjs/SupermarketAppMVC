/**
 * Function-based Product model (MVC style)
 * Uses the application's MySQL connection from '../db'.
 *
 * Exports an object with methods:
 *  - getAllProducts(callback)
 *  - getProductById(id, callback)
 *  - addProduct(product, callback)
 *  - updateProduct(id, product, callback)
 *  - deleteProduct(id, callback)
 *
 * SQL queries operate on a `students` table with fields:
 *   id, productName, quantity, price, image
 */

const db = require('../db');

const ProductModel = {
	/**
	 * Get all products
	 * callback(err, results)
	 */
	getAllProducts(callback) {
		const sql = 'SELECT id, productName, quantity, price, image FROM products';
		db.query(sql, (err, results) => {
			return callback(err, results);
		});
	},

	/**
	 * Get a single product by ID
	 * callback(err, product|null)
	 */
	getProductById(id, callback) {
		const sql = 'SELECT id, productName, quantity, price, image FROM products WHERE id = ? LIMIT 1';
		db.query(sql, [id], (err, results) => {
			if (err) return callback(err);
			const product = results && results.length ? results[0] : null;
			return callback(null, product);
		});
	},

	/**
	 * Search products by name (case-insensitive)
	 * callback(err, results)
	 */
	searchProducts(term, callback) {
		const normalized = (term || '').trim().toLowerCase();
		const sql = `
			SELECT id, productName, quantity, price, image
			FROM products
			WHERE LOWER(productName) LIKE ?
		`;
		// Use prefix match so results refine as user types
		db.query(sql, [`${normalized}%`], (err, results) => callback(err, results));
	},

	/**
	 * Add a new product
	 * product: { productName, quantity, price, image }
	 * callback(err, insertInfo)
	 */
	addProduct(product, callback) {
		const sql = 'INSERT INTO products (productName, quantity, price, image) VALUES (?, ?, ?, ?)';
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
	updateProduct(id, product, callback) {
		const sql = 'UPDATE products SET productName = ?, quantity = ?, price = ?, image = ? WHERE id = ?';
		const params = [product.productName, product.quantity, product.price, product.image, id];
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
	deleteProduct(id, callback) {
		const sql = 'DELETE FROM products WHERE id = ?';
		db.query(sql, [id], (err, result) => {
			if (err) return callback(err);
			return callback(null, { affectedRows: result.affectedRows });
		});
	}
};

module.exports = ProductModel;

