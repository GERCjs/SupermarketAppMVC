const User = require('../models/user');

const userController = {
    // Show registration form
    showRegister: (req, res) => {
        res.render('register', { 
            messages: req.flash('error'), 
            formData: req.flash('formData')[0] 
        });
    },

    // Handle user registration
    register: (req, res) => {
        const { username, email, password, address, contact, role } = req.body;

        // Check if user already exists
        User.getUserByEmail(email, (err, existingUser) => {
            if (err) {
                console.error('Error checking existing user:', err);
                req.flash('error', 'Server error during registration');
                return res.redirect('/register');
            }

            if (existingUser) {
                req.flash('error', 'Email already registered');
                req.flash('formData', req.body);
                return res.redirect('/register');
            }

            // Create new user
            User.createUser({ username, email, password, address, contact, role }, (err, result) => {
                if (err) {
                    console.error('Error creating user:', err);
                    req.flash('error', 'Error creating user account');
                    return res.redirect('/register');
                }

                req.flash('success', 'Registration successful! Please log in.');
                res.redirect('/login');
            });
        });
    },

    // Show login form
    showLogin: (req, res) => {
        res.render('login', { 
            messages: req.flash('success'), 
            errors: req.flash('error') 
        });
    },

    // Handle user login
    login: (req, res) => {
        const { email, password } = req.body;

        // Validate email and password
        if (!email || !password) {
            req.flash('error', 'All fields are required.');
            return res.redirect('/login');
        }

        User.authenticateUser(email, password, (err, user) => {
            if (err) {
                console.error('Error during authentication:', err);
                req.flash('error', 'Server error during login');
                return res.redirect('/login');
            }

            if (user) {
                // Successful login
                req.session.user = user;
                req.flash('success', 'Login successful!');
                
                // Redirect based on role
                if (user.role === 'user') {
                    res.redirect('/shopping');
                } else {
                    res.redirect('/inventory');
                }
            } else {
                // Invalid credentials
                req.flash('error', 'Invalid email or password.');
                res.redirect('/login');
            }
        });
    },

    // Show user profile
    showProfile: (req, res) => {
        const userId = req.session.user.id;
        
        User.getUserById(userId, (err, user) => {
            if (err) {
                console.error('Error fetching user profile:', err);
                req.flash('error', 'Error loading profile');
                return res.redirect('/shopping');
            }

            if (!user) {
                req.flash('error', 'User not found');
                return res.redirect('/shopping');
            }

            res.render('profile', { 
                user: user,
                messages: req.flash('success'),
                errors: req.flash('error')
            });
        });
    },

    // Update user profile
    updateProfile: (req, res) => {
        const userId = req.session.user.id;
        const { username, email, address, contact } = req.body;

        // Basic validation
        if (!username || !email || !address || !contact) {
            req.flash('error', 'All fields are required');
            return res.redirect('/profile');
        }

        if (contact.length !== 8 || !/^\d+$/.test(contact)) {
            req.flash('error', 'Contact number must be 8 digits');
            return res.redirect('/profile');
        }

        User.updateUser(userId, { username, email, address, contact }, (err, result) => {
            if (err) {
                console.error('Error updating profile:', err);
                req.flash('error', 'Error updating profile');
                return res.redirect('/profile');
            }

            // Update session user data
            req.session.user = { ...req.session.user, username, email, address, contact };
            req.flash('success', 'Profile updated successfully');
            res.redirect('/profile');
        });
    },

    // Show change password form
    showChangePassword: (req, res) => {
        res.render('change-password', {
            messages: req.flash('success'),
            errors: req.flash('error')
        });
    },

    // Handle password change
    changePassword: (req, res) => {
        const userId = req.session.user.id;
        const { currentPassword, newPassword, confirmPassword } = req.body;

        // Validation
        if (!currentPassword || !newPassword || !confirmPassword) {
            req.flash('error', 'All fields are required');
            return res.redirect('/change-password');
        }

        if (newPassword.length < 6) {
            req.flash('error', 'New password must be at least 6 characters long');
            return res.redirect('/change-password');
        }

        if (newPassword !== confirmPassword) {
            req.flash('error', 'New passwords do not match');
            return res.redirect('/change-password');
        }

        // Verify current password
        User.verifyPassword(userId, currentPassword, (err, isVerified) => {
            if (err) {
                console.error('Error verifying password:', err);
                req.flash('error', 'Server error during password verification');
                return res.redirect('/change-password');
            }

            if (!isVerified) {
                req.flash('error', 'Current password is incorrect');
                return res.redirect('/change-password');
            }

            // Update password
            User.updatePassword(userId, newPassword, (err, result) => {
                if (err) {
                    console.error('Error updating password:', err);
                    req.flash('error', 'Error updating password');
                    return res.redirect('/change-password');
                }

                req.flash('success', 'Password updated successfully');
                res.redirect('/profile');
            });
        });
    },

    // Handle user logout
    logout: (req, res) => {
        req.session.destroy((err) => {
            if (err) {
                console.error('Error during logout:', err);
            }
            res.redirect('/');
        });
    },

    // Admin: List all users (admin functionality)
    listUsers: (req, res) => {
        User.getAllUsers((err, users) => {
            if (err) {
                console.error('Error fetching users:', err);
                req.flash('error', 'Error loading users');
                return res.redirect('/inventory');
            }

            res.render('user-list', {
                users: users,
                user: req.session.user,
                messages: req.flash('success'),
                errors: req.flash('error')
            });
        });
    },

    // Admin: Delete user
    deleteUser: (req, res) => {
        const userId = req.params.id;

        // Prevent admin from deleting themselves
        if (parseInt(userId) === req.session.user.id) {
            req.flash('error', 'Cannot delete your own account');
            return res.redirect('/admin/users');
        }

        User.deleteUser(userId, (err, result) => {
            if (err) {
                console.error('Error deleting user:', err);
                req.flash('error', 'Error deleting user');
                return res.redirect('/admin/users');
            }

            req.flash('success', 'User deleted successfully');
            res.redirect('/admin/users');
        });
    }
};

module.exports = userController;