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
 *  - getDistinctCategories(callback)
 *  - ensureCategoryColumn()
 *
 * SQL queries operate on a `students` table with fields:
 *   id, productName, quantity, price, image, category
 */

const db = require('../db');

const ProductModel = {
	ensureCategoryColumn() {
		const sql = "ALTER TABLE products ADD COLUMN category VARCHAR(100) NOT NULL DEFAULT 'General'";
		db.query(sql, (err) => {
			if (err) {
				// Ignore duplicate column error
				if (err.code !== 'ER_DUP_FIELDNAME') {
					console.error('Error ensuring category column:', err);
				}
			}
		});
	},

	/**
	 * Get all products
	 * callback(err, results)
	 */
	getAllProducts(callback) {
		const sql = 'SELECT id, productName, quantity, price, image, category FROM products';
		db.query(sql, (err, results) => {
			return callback(err, results);
		});
	},

	/**
	 * Get a single product by ID
	 * callback(err, product|null)
	 */
	getProductById(id, callback) {
		const sql = 'SELECT id, productName, quantity, price, image, category FROM products WHERE id = ? LIMIT 1';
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
	searchProducts(term, category, callback) {
		const normalized = (term || '').trim().toLowerCase();
		const clauses = [];
		const params = [];

		if (normalized) {
			clauses.push('LOWER(productName) LIKE ?');
			params.push(`${normalized}%`);
		}
		if (category && category.toLowerCase() !== 'all') {
			clauses.push('LOWER(category) = ?');
			params.push(category.toLowerCase());
		}

		const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
		const sql = `
			SELECT id, productName, quantity, price, image, category
			FROM products
			${where}
		`;
		db.query(sql, params, (err, results) => callback(err, results));
	},

	/**
	 * Add a new product
	 * product: { productName, quantity, price, image, category }
	 * callback(err, insertInfo)
	 */
	addProduct(product, callback) {
		const sql = 'INSERT INTO products (productName, quantity, price, image, category) VALUES (?, ?, ?, ?, ?)';
		const params = [product.productName, product.quantity, product.price, product.image, product.category];
		db.query(sql, params, (err, result) => {
			if (err) return callback(err);
			// return insertId and affectedRows for convenience
			return callback(null, { insertId: result.insertId, affectedRows: result.affectedRows });
		});
	},

	/**
	 * Update an existing product by ID
	 * product: { productName, quantity, price, image, category }
	 * callback(err, updateInfo)
	 */
	updateProduct(id, product, callback) {
		const sql = 'UPDATE products SET productName = ?, quantity = ?, price = ?, image = ?, category = ? WHERE id = ?';
		const params = [product.productName, product.quantity, product.price, product.image, product.category, id];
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
	},

	getDistinctCategories(callback) {
		const sql = 'SELECT DISTINCT category FROM products ORDER BY category';
		db.query(sql, callback);
	}
};

// Ensure category column exists on module load
ProductModel.ensureCategoryColumn();

module.exports = ProductModel;

