const cartModel = {
    ensureCart(session) {
        if (!session.cart) session.cart = [];
        return session.cart;
    },

    addItem(cart, product, quantity) {
        if (product.quantity <= 0) {
            return { error: `${product.productName} is out of stock` };
        }

        const existing = cart.find(i => i.id === product.id);
        const existingQty = existing ? existing.quantity : 0;
        const desiredQty = existingQty + quantity;
        const finalQty = Math.min(desiredQty, product.quantity);

        let warning;
        if (finalQty < desiredQty) {
            warning = `Only ${product.quantity} of ${product.productName} available`;
        }

        if (existing) {
            existing.quantity = finalQty;
        } else {
            cart.push({
                id: product.id,
                productName: product.productName,
                image: product.image,
                price: product.price,
                quantity: finalQty
            });
        }

        return { warning };
    },

    calculateTotal(cart) {
        return cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    },

    updateQuantity(cart, product, desiredQuantity) {
        const item = cart.find(i => i.id === product.id);
        if (!item) return {};

        if (product.quantity <= 0) {
            return {
                removed: true,
                error: `${product.productName} is no longer in stock and was removed from your cart`
            };
        }

        const safeQty = Math.min(Math.max(desiredQuantity, 1), product.quantity);
        let warning;
        if (desiredQuantity > product.quantity) {
            warning = `Only ${product.quantity} of ${product.productName} available`;
        }

        item.quantity = safeQty;
        return { warning };
    },

    removeItem(cart, productId) {
        return cart.filter(i => i.id !== productId);
    },

    clearCart() {
        return [];
    }
};

module.exports = cartModel;
