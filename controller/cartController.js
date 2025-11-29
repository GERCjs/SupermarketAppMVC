const Product = require('../models/supermarket');
const cartModel = require('../models/cartModel');

const cartController = {
    addToCart(req, res) {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10) || 1;

        Product.getProductById(productId, (err, product) => {
            if (err || !product) return res.status(404).send('Product not found');

            const cart = cartModel.ensureCart(req.session);
            const result = cartModel.addItem(cart, product, quantity);

            if (result.error) {
                req.flash('error', result.error);
                return res.redirect('/shopping');
            } else if (result.warning) {
                req.flash('error', result.warning);
            }

            res.redirect('/cart');
        });
    },

    viewCart(req, res) {
        const cart = cartModel.ensureCart(req.session);
        const total = cartModel.calculateTotal(cart);
        res.render('cart', {
            cart,
            total,
            user: req.session.user,
            errors: req.flash('error'),
            messages: req.flash('success')
        });
    },

    updateCart(req, res) {
        const productId = parseInt(req.params.id, 10);
        const quantity = parseInt(req.body.quantity, 10);

        const cart = cartModel.ensureCart(req.session);
        Product.getProductById(productId, (err, product) => {
            if (err || !product) {
                req.flash('error', 'Product not found');
                return res.redirect('/cart');
            }

            const updateResult = cartModel.updateQuantity(cart, product, quantity);

            if (updateResult.removed) {
                req.session.cart = cartModel.removeItem(cart, productId);
                req.flash('error', updateResult.error);
                return res.redirect('/cart');
            }

            if (updateResult.warning) req.flash('error', updateResult.warning);
            return res.redirect('/cart');
        });
    },

    removeItem(req, res) {
        const id = parseInt(req.params.id, 10);
        const cart = cartModel.ensureCart(req.session);
        req.session.cart = cartModel.removeItem(cart, id);
        res.redirect('/cart');
    },

    clearCart(req, res) {
        req.session.cart = cartModel.clearCart();
        res.redirect('/cart');
    }
};

module.exports = cartController;
