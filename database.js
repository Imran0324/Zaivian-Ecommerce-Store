// Database Utility Functions for Firebase Firestore
// This file provides helper functions for both admin panel and main site

// ============================================
// PRODUCT FUNCTIONS
// ============================================

/**
 * Load all products from Firestore
 * @param {Function} callback - Callback function to handle products
 */
function loadProductsFromFirebase(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('products').get()
        .then((querySnapshot) => {
            const products = [];
            querySnapshot.forEach((doc) => {
                const product = {
                    id: parseInt(doc.id) || doc.data().id,
                    ...doc.data()
                };
                products.push(product);
            });
            // Sort by ID
            products.sort((a, b) => a.id - b.id);
            callback(products);
        })
        .catch((error) => {
            console.error('Error loading products:', error);
            callback([]);
        });
}

/**
 * Listen to products changes in real-time
 * @param {Function} callback - Callback function for updates
 */
function listenToProducts(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('products').onSnapshot((querySnapshot) => {
        const products = [];
        querySnapshot.forEach((doc) => {
            const product = {
                id: parseInt(doc.id) || doc.data().id,
                ...doc.data()
            };
            products.push(product);
        });
        products.sort((a, b) => a.id - b.id);
        callback(products);
    }, (error) => {
        console.error('Error listening to products:', error);
        callback([]);
    });
}

/**
 * Save a product to Firestore
 * @param {Object} product - Product object
 * @returns {Promise}
 */
function saveProductToFirebase(product) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const productRef = window.db.collection('products').doc(String(product.id));
    return productRef.set(product);
}

/**
 * Update product stock
 * @param {Number} productId - Product ID
 * @param {Number} newStock - New stock value
 * @returns {Promise}
 */
function updateProductStock(productId, newStock) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const productRef = window.db.collection('products').doc(String(productId));
    return productRef.update({ stock: Math.max(0, newStock) }); // Ensure stock never goes below 0
}

/**
 * Deduct stock for multiple products (used when order is placed)
 * Uses Firestore transactions to ensure atomic updates and prevent race conditions
 * @param {Array} items - Array of order items with id and quantity
 * @returns {Promise}
 */
function deductStockForOrderItems(items) {
    if (!items || items.length === 0) {
        console.warn('⚠️ No items provided for stock deduction');
        return Promise.resolve();
    }

    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    console.log(`🔄 Starting stock deduction for ${items.length} item(s):`, items);

    const promises = [];

    items.forEach((item, index) => {
        // Validate item structure
        if (!item || item.id === undefined || item.id === null || item.quantity === undefined || item.quantity === null) {
            console.error(`❌ Invalid item at index ${index}:`, item);
            promises.push(Promise.reject(new Error(`Invalid item structure at index ${index}`)));
            return;
        }

        // Convert product ID to string for Firestore document ID
        const productIdNum = parseInt(item.id);
        const productId = isNaN(productIdNum) ? String(item.id) : String(productIdNum);
        const quantityToDeduct = parseInt(item.quantity) || 0;

        if (quantityToDeduct <= 0) {
            console.error(`❌ Invalid quantity for product ${productId}: ${quantityToDeduct}`);
            promises.push(Promise.reject(new Error(`Invalid quantity for product ${productId}`)));
            return;
        }

        console.log(`📦 Processing item ${index + 1}/${items.length}: Product ID ${productId} (original: ${item.id}), Quantity: ${quantityToDeduct}`);

        const productRef = window.db.collection('products').doc(productId);

        console.log(`🔐 Attempting stock transaction for product ${productId}, authenticated: ${window.auth?.currentUser ? 'yes' : 'no'}`);

        // Use Firestore transaction to ensure atomic stock deduction
        const promise = window.db.runTransaction((transaction) => {
            return transaction.get(productRef).then((productDoc) => {
                if (!productDoc.exists) {
                    throw new Error(`Product ${productId} not found in database`);
                }

                const product = productDoc.data();
                const currentStock = parseInt(product.stock) || 0;

                // Check if we have enough stock
                if (currentStock < quantityToDeduct) {
                    console.warn(`⚠️ Insufficient stock for product ${productId}: Have ${currentStock}, Need ${quantityToDeduct}`);
                }

                const newStock = Math.max(0, currentStock - quantityToDeduct);

                console.log(`🔄 Transaction: Product ${productId} - Current: ${currentStock}, Deducting: ${quantityToDeduct}, New: ${newStock}`);

                // Update the stock
                transaction.update(productRef, { stock: newStock });

                return { productId: productId, newStock: newStock, quantityDeducted: quantityToDeduct };
            });
        }).then((result) => {
            console.log(`✅ Stock deducted successfully for product ${result.productId}: ${result.newStock} remaining`);
            return result;
        }).catch((error) => {
            console.error(`❌ Error in stock transaction for product ${productId}:`, error);
            console.error(`   Error code: ${error.code}, Error message: ${error.message}`);
            if (error.code === 'PERMISSION_DENIED' || error.code === 'permission-denied') {
                console.error(`   ⚠️ Permission denied - check Firestore security rules for products/${productId}`);
            }
            throw error;
        });

        promises.push(promise);
    });

    // Wait for all stock deductions to complete
    console.log(`⏳ Waiting for ${promises.length} stock deduction(s) to complete...`);

    return Promise.allSettled(promises).then((results) => {
        const successful = results.filter(r => r.status === 'fulfilled').length;
        const failed = results.filter(r => r.status === 'rejected').length;

        console.log(`📊 Stock deduction results: ${successful} successful, ${failed} failed`);

        if (failed > 0) {
            const errors = results
                .filter(r => r.status === 'rejected')
                .map(r => r.reason?.message || r.reason);
            console.error('❌ Some stock deductions failed:', errors);

            // Still return successful results, but log errors
            const successfulResults = results
                .filter(r => r.status === 'fulfilled')
                .map(r => r.value);

            if (successfulResults.length > 0) {
                console.log(`✅ ${successfulResults.length} product(s) had stock deducted successfully`);
                return successfulResults;
            } else {
                throw new Error('All stock deductions failed: ' + errors.join('; '));
            }
        }

        const successfulResults = results.map(r => r.value);
        console.log(`✅ All ${successfulResults.length} stock deduction(s) completed successfully`);
        return successfulResults;
    });
}

/**
 * Restore stock for multiple products (used when order is cancelled)
 * Uses Firestore transactions to ensure atomic updates and prevent race conditions
 * @param {Array} items - Array of order items with id and quantity
 * @returns {Promise}
 */
function restoreStockForOrderItems(items) {
    if (!items || items.length === 0) {
        console.warn('⚠️ No items provided for stock restore');
        return Promise.resolve();
    }

    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    console.log(`🔄 Starting stock restore for ${items.length} item(s):`, items);

    const promises = [];

    items.forEach((item, index) => {
        if (!item || item.id === undefined || item.id === null || item.quantity === undefined || item.quantity === null) {
            console.error(`❌ Invalid item at index ${index} for restore:`, item);
            promises.push(Promise.reject(new Error(`Invalid item structure at index ${index}`)));
            return;
        }

        const productIdNum = parseInt(item.id);
        const productId = isNaN(productIdNum) ? String(item.id) : String(productIdNum);
        const quantityToRestore = parseInt(item.quantity) || 0;

        if (quantityToRestore <= 0) {
            console.error(`❌ Invalid quantity for product ${productId} restore: ${quantityToRestore}`);
            promises.push(Promise.reject(new Error(`Invalid quantity for product ${productId}`)));
            return;
        }

        console.log(`📦 Restoring item ${index + 1}/${items.length}: Product ID ${productId} (original: ${item.id}), Quantity: ${quantityToRestore}`);

        const productRef = window.db.collection('products').doc(productId);

        const promise = window.db.runTransaction((transaction) => {
            return transaction.get(productRef).then((productDoc) => {
                if (!productDoc.exists) {
                    throw new Error(`Product ${productId} not found in database`);
                }

                const product = productDoc.data();
                const currentStock = parseInt(product.stock) || 0;
                const newStock = currentStock + quantityToRestore;

                console.log(`🔄 Restore transaction: Product ${productId} - Current: ${currentStock}, Restoring: ${quantityToRestore}, New: ${newStock}`);

                transaction.update(productRef, { stock: newStock });

                return { productId: productId, newStock: newStock, quantityRestored: quantityToRestore };
            });
        }).then((result) => {
            console.log(`✅ Stock restored successfully for product ${result.productId}: ${result.newStock} total`);
            return result;
        }).catch((error) => {
            console.error(`❌ Error in stock restore transaction for product ${productId}:`, error);
            console.error(`   Error code: ${error.code}, Error message: ${error.message}`);
            if (error.code === 'PERMISSION_DENIED' || error.code === 'permission-denied') {
                console.error(`   ⚠️ Permission denied - check Firestore security rules for products/${productId}`);
            }
            throw error;
        });

        promises.push(promise);
    });

    console.log(`⏳ Waiting for ${promises.length} stock restore(s) to complete...`);

    return Promise.allSettled(promises).then((results) => {
        const successful = results.filter(r => r.status === 'fulfilled').length;
        const failed = results.filter(r => r.status === 'rejected').length;

        console.log(`📊 Stock restore results: ${successful} successful, ${failed} failed`);

        if (failed > 0) {
            const errors = results
                .filter(r => r.status === 'rejected')
                .map(r => r.reason?.message || r.reason);
            console.error('❌ Some stock restores failed:', errors);

            const successfulResults = results
                .filter(r => r.status === 'fulfilled')
                .map(r => r.value);

            if (successfulResults.length > 0) {
                console.log(`✅ ${successfulResults.length} product(s) had stock restored successfully`);
                return successfulResults;
            } else {
                throw new Error('All stock restores failed: ' + errors.join('; '));
            }
        }

        const successfulResults = results.map(r => r.value);
        console.log(`✅ All ${successfulResults.length} stock restore(s) completed successfully`);
        return successfulResults;
    });
}

/**
 * Delete a product from Firestore
 * @param {Number} productId - Product ID
 * @returns {Promise}
 */
function deleteProductFromFirebase(productId) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const productRef = window.db.collection('products').doc(String(productId));
    return productRef.delete();
}

// ============================================
// ORDER FUNCTIONS
// ============================================

/**
 * Save order to Firestore
 * @param {Object} orderData - Order object
 * @returns {Promise}
 */
function saveOrderToFirebase(orderData) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const orderRef = window.db.collection('orders').doc(orderData.id);
    return orderRef.set({
        ...orderData,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
}

/**
 * Load all orders from Firestore
 * @param {Function} callback - Callback function to handle orders
 */
function loadOrdersFromFirebase(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('orders')
        .orderBy('createdAt', 'desc')
        .get()
        .then((querySnapshot) => {
            const orders = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                orders.push({
                    id: doc.id,
                    ...data
                });
            });
            // Fallback sort if createdAt is not available
            orders.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || a.createdAt || a.date || 0;
                const dateB = b.createdAt?.toMillis?.() || b.createdAt || b.date || 0;
                return dateB - dateA;
            });
            callback(orders);
        })
        .catch((error) => {
            console.error('Error loading orders:', error);
            callback([]);
        });
}

/**
 * Listen to orders changes in real-time
 * @param {Function} callback - Callback function for updates
 */
function listenToOrders(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('orders')
        .orderBy('createdAt', 'desc')
        .onSnapshot((querySnapshot) => {
            const orders = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                orders.push({
                    id: doc.id,
                    ...data
                });
            });
            // Fallback sort if createdAt is not available
            orders.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || a.createdAt || a.date || 0;
                const dateB = b.createdAt?.toMillis?.() || b.createdAt || b.date || 0;
                return dateB - dateA;
            });
            callback(orders);
        }, (error) => {
            console.error('Error listening to orders:', error);
            callback([]);
        });
}

/**
 * Listen to new orders only (for admin notifications)
 * @param {Function} callback - Callback function for new orders
 */
function listenToNewOrders(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        return;
    }

    window.db.collection('orders')
        .orderBy('createdAt', 'desc')
        .onSnapshot((querySnapshot) => {
            querySnapshot.docChanges().forEach((change) => {
                if (change.type === 'added') {
                    const order = {
                        id: change.doc.id,
                        ...change.doc.data()
                    };
                    callback(order);
                }
            });
        }, (error) => {
            console.error('Error listening to new orders:', error);
        });
}

/**
 * Update order status (updates both main orders and userOrders)
 * @param {String} orderId - Order ID
 * @param {String} newStatus - New status (pending, completed, cancelled)
 * @returns {Promise}
 */
function updateOrderStatus(orderId, newStatus) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    const orderRef = window.db.collection('orders').doc(orderId);

    // First get the order to find userId and items
    return orderRef.get().then((orderDoc) => {
        if (!orderDoc.exists) {
            throw new Error('Order not found');
        }

        const order = orderDoc.data();
        const currentStatus = order.status || 'pending';

        // Prevent reverting cancelled orders
        if (currentStatus === 'cancelled' && newStatus !== 'cancelled') {
            throw new Error('Cannot change status of a cancelled order');
        }

        const userId = order.userId;
        const items = order.items || [];

        // Helper to perform the actual status update in both collections
        const performStatusUpdate = () => {
            const updates = {
                status: newStatus,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            const userOrderUpdates = {
                status: newStatus,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            // If this is a cancel and stock hasn't been restored yet, mark it
            if (newStatus === 'cancelled' && !order.stockRestored) {
                updates.stockRestored = true;
                userOrderUpdates.stockRestored = true;
            }

            // Update main orders collection
            const mainUpdatePromise = orderRef.update(updates);

            // Also update userOrders if userId exists
            let userUpdatePromise = Promise.resolve();
            if (userId) {
                const userOrderRef = window.db.collection('userOrders').doc(userId)
                    .collection('orders').doc(orderId);
                userUpdatePromise = userOrderRef.update(userOrderUpdates).catch((err) => {
                    // User order might not exist, that's okay
                    console.warn('Could not update userOrders (may not exist):', err);
                    return Promise.resolve();
                });
            }

            // Return promise that resolves when both are updated
            return Promise.all([mainUpdatePromise, userUpdatePromise]);
        };

        // If cancelling and stock not yet restored, restore stock first
        if (newStatus === 'cancelled' && !order.stockRestored && items.length > 0) {
            return restoreStockForOrderItems(items)
                .then(() => performStatusUpdate());
        }

        // Otherwise just update status
        return performStatusUpdate();
    }).catch((error) => {
        console.error('Error updating order status:', error);
        throw error;
    });
}

// ============================================
// SETTINGS FUNCTIONS

/**
 * Load payment settings from Firestore
 * @param {Function} callback - Callback function to handle payment settings
 */
function loadPaymentSettings(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback(null);
        return;
    }

    window.db.collection('settings').doc('payment').get()
        .then((doc) => {
            if (doc.exists) {
                callback(doc.data());
            } else {
                // Return default values if not set
                callback({
                    method: 'Zelle',
                    accountNumber: '732-789-7999',
                    accountName: 'Muhammad Imran Nazir',
                    instructions: 'Send payment to the above Zelle US account and click verify for confirmation.',
                    enableCOD: false
                });
            }
        })
        .catch((error) => {
            console.error('Error loading payment settings:', error);
            callback(null);
        });
}

/**
 * Save payment settings to Firestore
 * @param {Object} paymentData - Payment settings object
 * @returns {Promise} - Promise that resolves when saved
 */
function savePaymentSettings(paymentData) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    const paymentRef = window.db.collection('settings').doc('payment');

    return paymentRef.set({
        method: paymentData.method || 'Zelle',
        accountNumber: paymentData.accountNumber || '',
        accountName: paymentData.accountName || '',
        instructions: paymentData.instructions || '',
        enableCOD: paymentData.enableCOD !== undefined ? paymentData.enableCOD : false,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
}

// SETTINGS FUNCTIONS
// ============================================

/**
 * Get shipping fee from Firestore
 * @param {Function} callback - Callback function
 */
function getShippingFee(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback(300);
        return;
    }

    window.db.collection('settings').doc('shippingFee').get()
        .then((doc) => {
            const fee = doc.exists ? (doc.data().value || 10) : 10; // Default to 10
            callback(fee);
        })
        .catch((error) => {
            console.error('Error loading shipping fee:', error);
            callback(10); // Default fallback
        });
}

/**
 * Listen to shipping fee changes
 * @param {Function} callback - Callback function
 */
function listenToShippingFee(callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback(300);
        return;
    }

    window.db.collection('settings').doc('shippingFee').onSnapshot((doc) => {
        const fee = doc.exists ? (doc.data().value || 10) : 10;
        callback(fee);
    }, (error) => {
        console.error('Error listening to shipping fee:', error);
        callback(300);
    });
}

/**
 * Update shipping fee
 * @param {Number} fee - New shipping fee
 * @returns {Promise}
 */
function updateShippingFee(fee) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const shippingRef = window.db.collection('settings').doc('shippingFee');
    return shippingRef.set({ value: fee });
}

// ============================================
// AUTHENTICATION FUNCTIONS
// ============================================

/**
 * Sign in admin user
 * @param {String} email - Admin email
 * @param {String} password - Admin password
 * @returns {Promise}
 */
function signInAdmin(email, password) {
    return window.auth.signInWithEmailAndPassword(email, password);
}

/**
 * Sign out admin user
 * @returns {Promise}
 */
function signOutAdmin() {
    return window.auth.signOut();
}

/**
 * Get current authenticated user
 * @returns {Object|null} Current user or null
 */
function getCurrentUser() {
    return window.auth.currentUser;
}

/**
 * Listen to authentication state changes
 * @param {Function} callback - Callback function
 */
function onAuthStateChanged(callback) {
    window.auth.onAuthStateChanged(callback);
}

/**
 * Check if user is admin
 * @param {String} userId - User ID
 * @param {Function} callback - Callback function
 */
function checkAdminRole(userId, callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback(false);
        return;
    }

    if (!userId) {
        console.warn('No user ID provided for admin check');
        callback(false);
        return;
    }

    console.log('🔍 Checking admin role for user:', userId);

    // Method 1: Check admin/users/users/{userId} structure (subcollection - preferred)
    window.db.collection('admin').doc('users').collection('users').doc(userId).get()
        .then((doc) => {
            if (doc.exists) {
                const role = doc.data().role;
                console.log('✅ Found admin document (Method 1). Role:', role);
                if (role === 'admin') {
                    console.log('✅ User has admin privileges');
                    callback(true);
                    return Promise.resolve(null);
                } else {
                    console.warn('⚠️ User document exists but role is not "admin". Current role:', role);
                }
            }

            // Method 2: Check admin/users/{userId} structure (direct subcollection - YOUR CURRENT STRUCTURE!)
            // Based on your image: You have admin/users/{userId} subcollection with a document that has role: "admin"
            // The document ID in your image is "L8isbbL07hbgc49smcapHj2A39A2" which is your User UID
            console.log('🔍 Method 2: Checking admin/users/' + userId + ' subcollection...');
            return window.db.collection('admin').doc('users').collection(userId).get()
                .catch((err) => {
                    console.log('⚠️ Method 2: Subcollection check failed:', err.message);
                    return null;
                })
                .then((snapshot) => {
                    if (snapshot && !snapshot.empty) {
                        console.log(`✅ Method 2: Found ${snapshot.size} document(s) in admin/users/${userId} subcollection`);
                        // Check all documents in the subcollection
                        let found = false;
                        snapshot.forEach((doc) => {
                            const data = doc.data();
                            console.log(`   📄 Document ID: ${doc.id}, Data:`, data);
                            if (data.role === 'admin') {
                                console.log('✅ Found admin (Method 2 - admin/users/{userId} subcollection)');
                                callback(true);
                                found = true;
                            } else {
                                console.warn(`   ⚠️ Document ${doc.id} has role: "${data.role}" (expected "admin")`);
                            }
                        });
                        if (found) return Promise.resolve(null);
                    } else {
                        console.log(`⚠️ Method 2: No documents found in admin/users/${userId} subcollection`);
                    }

                    // Method 3: Check admin/users document with nested structure
                    return window.db.collection('admin').doc('users').get();
                });
        })
        .then((adminDoc) => {
            if (!adminDoc) return Promise.resolve(null); // Already found in method 2

            if (adminDoc && adminDoc.exists) {
                const adminData = adminDoc.data();
                // Check if userId exists as a field
                if (adminData[userId]) {
                    const userRole = adminData[userId].role || adminData[userId];
                    console.log('✅ Found admin in users document (Method 3). Role:', userRole);
                    if (userRole === 'admin') {
                        console.log('✅ User has admin privileges');
                        callback(true);
                        return Promise.resolve(null);
                    }
                }
            }

            // Method 4: Check if admin/users/{userId} exists as subcollection document
            return window.db.collection('admin').doc('users').collection(userId).limit(1).get()
                .catch(() => null)
                .then((snapshot) => {
                    if (snapshot && !snapshot.empty) {
                        const doc = snapshot.docs[0];
                        const data = doc.data();
                        if (data.role === 'admin') {
                            console.log('✅ Found admin (Method 4 - direct subcollection)');
                            callback(true);
                            return Promise.resolve(null);
                        }
                    }
                    // Method 5: Check simple admin/{userId} structure
                    return window.db.collection('admin').doc(userId).get();
                });
        })
        .then((simpleDoc) => {
            if (simpleDoc && simpleDoc.exists) {
                const role = simpleDoc.data().role;
                console.log('✅ Found admin in simple structure. Role:', role);
                if (role === 'admin') {
                    console.log('✅ User has admin privileges');
                    callback(true);
                    return;
                }
            }

            // No admin role found
            callback(false);
        })
        .catch((error) => {
            if (error.code === 'permission-denied') {
                console.warn('⚠️ Admin check: Permission denied.');
            }
            callback(false);
        });
}

/**
 * Sign up new user with email and password
 * @param {String} email - User email
 * @param {String} password - User password
 * @param {String} name - User display name
 * @returns {Promise}
 */
function signUpUser(email, password, name) {
    return window.auth.createUserWithEmailAndPassword(email, password)
        .then((userCredential) => {
            const user = userCredential.user;
            // Update user profile with display name
            return user.updateProfile({
                displayName: name
            }).then(() => {
                // Save user profile to Firestore (non-blocking - don't fail signup if this fails)
                if (window.db && typeof firebase !== 'undefined' && firebase.firestore) {
                    const userRef = window.db.collection('users').doc(user.uid);
                    return userRef.set({
                        email: email,
                        name: name,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }, { merge: true })
                        .then(() => {
                            console.log('✅ User profile saved to Firestore');
                            return userCredential;
                        })
                        .catch((error) => {
                            // Log error but don't fail signup - user is already created in Firebase Auth
                            console.warn('⚠️ Failed to save user profile to Firestore:', error);
                            console.warn('⚠️ User is still signed in - profile will be created on next login');
                            return userCredential; // Return success even if Firestore write fails
                        });
                } else {
                    console.warn('⚠️ Firestore not available - user profile not saved');
                    return userCredential;
                }
            });
        })
        .catch((error) => {
            console.error('❌ Signup error:', error);
            // Provide more user-friendly error messages
            if (error.code === 'auth/email-already-in-use') {
                throw new Error('This email is already registered. Please use login instead.');
            } else if (error.code === 'auth/invalid-email') {
                throw new Error('Invalid email address. Please check and try again.');
            } else if (error.code === 'auth/weak-password') {
                throw new Error('Password is too weak. Please use a stronger password.');
            } else if (error.code === 'auth/operation-not-allowed') {
                throw new Error('Email/password signup is not enabled. Please contact support.');
            } else {
                throw new Error(error.message || 'Failed to create account. Please try again.');
            }
        });
}

/**
 * Sign in user with email and password
 * @param {String} email - User email
 * @param {String} password - User password
 * @returns {Promise}
 */
function signInUser(email, password) {
    return window.auth.signInWithEmailAndPassword(email, password)
        .then((userCredential) => {
            const user = userCredential.user;
            // Ensure user exists in Firestore
            if (!window.db) {
                return userCredential;
            }
            const userRef = window.db.collection('users').doc(user.uid);
            return userRef.get().then((doc) => {
                if (!doc.exists) {
                    // User doesn't exist in Firestore - create profile
                    return userRef.set({
                        email: user.email,
                        name: user.displayName || user.email,
                        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }).then(() => userCredential);
                } else {
                    // Existing user - update last login
                    return userRef.update({
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }).then(() => userCredential);
                }
            });
        });
}

/**
 * Sign in with Google
 * Uses redirect method if popup is blocked or storage unavailable
 * @returns {Promise}
 */
function signInWithGoogle() {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('profile');
    provider.addScope('email');

    // Check if localStorage/sessionStorage AND cookies are available
    let storageAvailable = false;
    let cookiesAvailable = false;

    // Check localStorage
    try {
        const test = '__storage_test__';
        localStorage.setItem(test, test);
        localStorage.removeItem(test);
        storageAvailable = true;
    } catch (e) {
        storageAvailable = false;
    }

    // Check if cookies are available (by trying to set a test cookie)
    try {
        document.cookie = '__cookie_test__=1; path=/';
        cookiesAvailable = document.cookie.indexOf('__cookie_test__') !== -1;
        // Clean up test cookie
        document.cookie = '__cookie_test__=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    } catch (e) {
        cookiesAvailable = false;
    }

    // If storage or cookies are not available, use redirect method directly
    // This avoids showing error messages and provides a seamless experience
    if (!storageAvailable || !cookiesAvailable) {
        console.log('Storage or cookies not available, using redirect method...');
        // Use redirect method instead of popup
        return window.auth.signInWithRedirect(provider);
    }

    // Try popup first, fallback to redirect if it fails
    return window.auth.signInWithPopup(provider)
        .then((result) => {
            const user = result.user;
            // Save or update user profile in Firestore
            if (!window.db) {
                return result;
            }
            const userRef = window.db.collection('users').doc(user.uid);
            return userRef.get().then((doc) => {
                if (!doc.exists) {
                    // New user - create profile
                    return userRef.set({
                        email: user.email,
                        name: user.displayName || user.email,
                        photoURL: user.photoURL || '',
                        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }).then(() => result);
                } else {
                    // Existing user - update last login
                    const data = doc.data();
                    return userRef.update({
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                        photoURL: user.photoURL || data.photoURL || ''
                    }).then(() => result);
                }
            });
        })
        .catch((error) => {
            // If popup fails for any reason (blocked, storage error, network error, etc.), use redirect
            if (error.code === 'auth/popup-blocked' ||
                error.code === 'auth/popup-closed-by-user' ||
                error.code === 'auth/web-storage-unsupported' ||
                error.message.includes('storage') ||
                error.message.includes('cookie') ||
                error.message.includes('web storage')) {
                console.log('Popup failed, using redirect method automatically...');
                // Use redirect method as fallback
                return window.auth.signInWithRedirect(provider);
            }
            throw error;
        });
}

/**
 * Get redirect result for Google sign-in (call this on page load after redirect)
 * @returns {Promise}
 */
function getGoogleSignInResult() {
    return window.auth.getRedirectResult()
        .then((result) => {
            // Check if user exists (either via credential or user object directly)
            // Sometimes result.user exists even if result.credential doesn't
            const user = result.user;

            if (user) {
                console.log('✅ Google redirect sign-in detected, user:', user.email);
                // Save or update user profile in Firestore
                if (!window.db) {
                    return result;
                }
                const userRef = window.db.collection('users').doc(user.uid);
                return userRef.get().then((doc) => {
                    if (!doc.exists) {
                        // New user - create profile
                        console.log('📝 Creating new user profile for:', user.email);
                        return userRef.set({
                            email: user.email,
                            name: user.displayName || user.email,
                            photoURL: user.photoURL || '',
                            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                        }).then(() => {
                            console.log('✅ User profile created successfully');
                            return result;
                        }).catch((error) => {
                            console.error('❌ Error creating user profile:', error);
                            // Still return result even if profile save fails
                            return result;
                        });
                    } else {
                        // Existing user - update last login
                        console.log('📝 Updating existing user profile for:', user.email);
                        const data = doc.data();
                        return userRef.update({
                            updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                            photoURL: user.photoURL || data.photoURL || ''
                        }).then(() => {
                            console.log('✅ User profile updated successfully');
                            return result;
                        }).catch((error) => {
                            console.error('❌ Error updating user profile:', error);
                            // Still return result even if profile update fails
                            return result;
                        });
                    }
                });
            }

            // No user in result - no redirect happened or user cancelled
            console.log('ℹ️ No Google redirect result (normal if no sign-in occurred)');
            return result;
        })
        .catch((error) => {
            // Handle specific errors
            if (error.code === 'auth/operation-not-allowed') {
                console.error('❌ Google sign-in is not enabled in Firebase Console');
                console.error('   Please enable Google sign-in in Firebase Console → Authentication → Sign-in method');
            } else if (error.code === 'auth/unauthorized-domain') {
                console.error('❌ Unauthorized domain for Google sign-in');
                console.error('   Please add your domain to Firebase Console → Authentication → Settings → Authorized domains');
            } else if (error.code === 'auth/operation-not-supported-in-this-environment') {
                console.error('❌ Google sign-in is not supported when opening the file directly (file:// protocol).');
                console.info('💡 Please host your website on a local server or a platform like Netlify/GitHub Pages to use Google sign-in.');
            } else {
                console.error('❌ Error getting Google redirect result:', error);
            }
            // Return null so calling code knows no redirect happened
            return null;
        });
}

/**
 * Sign out current user
 * @returns {Promise}
 */
function signOutUser() {
    return window.auth.signOut();
}

/**
 * Get user profile from Firestore
 * @param {String} userId - User ID
 * @param {Function} callback - Callback function
 */
function getUserProfile(userId, callback) {
    if (!window.db) {
        console.error('Firestore not initialized');
        callback(null);
        return;
    }

    window.db.collection('users').doc(userId).get()
        .then((doc) => {
            if (doc.exists) {
                callback(doc.data());
            } else {
                callback(null);
            }
        })
        .catch((error) => {
            console.error('Error loading user profile:', error);
            callback(null);
        });
}

/**
 * Update user profile
 * @param {String} userId - User ID
 * @param {Object} profileData - Profile data to update
 * @returns {Promise}
 */
function updateUserProfile(userId, profileData) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }
    const userRef = window.db.collection('users').doc(userId);
    return userRef.update({
        ...profileData,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
}

/**
 * Ensure user exists in Firestore (create if doesn't exist, update if exists)
 * @param {Object} user - Firebase user object
 * @returns {Promise}
 */
function ensureUserInDatabase(user) {
    if (!user || !user.uid) return Promise.resolve();
    if (!window.db) return Promise.resolve();

    const userRef = window.db.collection('users').doc(user.uid);
    return userRef.get().then((doc) => {
        if (!doc.exists) {
            // User doesn't exist in Firestore - create profile
            return userRef.set({
                email: user.email || '',
                name: user.displayName || user.email || 'User',
                photoURL: user.photoURL || '',
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else {
            // Existing user - update last login and any missing fields
            const currentData = doc.data();
            const updates = {
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            // Update email if changed
            if (user.email && user.email !== currentData.email) {
                updates.email = user.email;
            }

            // Update name if changed
            if (user.displayName && user.displayName !== currentData.name) {
                updates.name = user.displayName;
            }

            // Update photo if changed
            if (user.photoURL && user.photoURL !== currentData.photoURL) {
                updates.photoURL = user.photoURL;
            }

            // Ensure createdAt exists (for old users)
            if (!currentData.createdAt) {
                updates.createdAt = firebase.firestore.FieldValue.serverTimestamp();
            }

            return userRef.update(updates);
        }
    }).catch((error) => {
        console.error('Error ensuring user in Firestore:', error);
        return Promise.resolve(); // Don't fail the auth flow
    });
}

/**
 * Mark user as having proceeded to checkout
 * @param {String} userId - User ID
 * @returns {Promise}
 */
function markUserProceededToCheckout(userId) {
    if (!userId) return Promise.resolve();
    if (!window.db) return Promise.resolve();

    const userRef = window.db.collection('users').doc(userId);
    return userRef.get().then((doc) => {
        const updates = {
            hasProceededToCheckout: true,
            lastCheckoutAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        // Increment order count
        if (doc.exists) {
            const currentData = doc.data();
            updates.orderCount = (currentData.orderCount || 0) + 1;
        } else {
            updates.orderCount = 1;
        }

        return userRef.update(updates);
    });
}

/**
 * Load all users from Firestore
 * @param {Function} callback - Callback function to handle users
 */
function loadUsersFromFirebase(callback) {
    if (!window.db) {
        console.error('Firestore not available');
        callback([]);
        return;
    }

    console.log('Loading users from Firestore...');

    window.db.collection('users').get()
        .then((querySnapshot) => {
            console.log('Users snapshot received:', !querySnapshot.empty);
            const users = [];

            querySnapshot.forEach((doc) => {
                const userData = doc.data();
                // Skip admin users in the admin Users list if they are explicitly marked
                if (userData && (userData.isAdmin === true || userData.role === 'admin')) {
                    return;
                }
                users.push({
                    uid: doc.id,
                    ...userData
                });
            });

            console.log('Loaded', users.length, 'users from Firestore');
            callback(users);
        })
        .catch((error) => {
            console.error('Error loading users:', error);
            console.error('Error code:', error.code);
            console.error('Error message:', error.message);
            callback([]);
        });
}

/**
 * Save order to Firestore with user ID
 * @param {Object} orderData - Order object (should include userId)
 * @returns {Promise}
 */
function saveUserOrderToFirebase(orderData) {
    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    // Save to general orders collection
    const orderRef = window.db.collection('orders').doc(orderData.id);

    // Also save to user-specific orders if userId is provided
    let userOrderPromise = Promise.resolve();
    if (orderData.userId) {
        const userOrderRef = window.db.collection('userOrders').doc(orderData.userId)
            .collection('orders').doc(orderData.id);
        userOrderPromise = userOrderRef.set({
            ...orderData,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    }

    // Save to general orders
    const generalOrderPromise = orderRef.set({
        ...orderData,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    return Promise.all([generalOrderPromise, userOrderPromise]);
}

/**
 * Load user orders from Firestore (real-time)
 * @param {String} userId - User ID
 * @param {Function} callback - Callback function
 */
function listenToUserOrders(userId, callback) {
    if (!userId) {
        callback([]);
        return;
    }

    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('userOrders').doc(userId)
        .collection('orders')
        .orderBy('createdAt', 'desc')
        .onSnapshot((querySnapshot) => {
            const orders = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                orders.push({
                    id: doc.id,
                    ...data
                });
            });
            // Fallback sort if createdAt is not available
            orders.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || a.createdAt || a.date || 0;
                const dateB = b.createdAt?.toMillis?.() || b.createdAt || b.date || 0;
                return dateB - dateA;
            });
            callback(orders);
        }, (error) => {
            if (error.code !== 'permission-denied' && error.code !== 'PERMISSION_DENIED') {
                console.error('Error loading user orders:', error);
            }
            callback([]);
        });
}

// ============================================
// FAVORITES FUNCTIONS
// ============================================

/**
 * Add product to user's favorites
 * @param {String} userId - User ID
 * @param {Number} productId - Product ID
 * @returns {Promise}
 */
function addToFavorites(userId, productId) {
    if (!userId || !productId) {
        return Promise.reject(new Error('User ID and Product ID are required'));
    }

    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    const favoriteRef = window.db.collection('users').doc(userId)
        .collection('favorites').doc(String(productId));

    return favoriteRef.set({
        productId: Number(productId),
        addedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
}

/**
 * Remove product from user's favorites
 * @param {String} userId - User ID
 * @param {Number} productId - Product ID
 * @returns {Promise}
 */
function removeFromFavorites(userId, productId) {
    if (!userId || !productId) {
        return Promise.reject(new Error('User ID and Product ID are required'));
    }

    if (!window.db) {
        return Promise.reject(new Error('Firestore not initialized'));
    }

    const favoriteRef = window.db.collection('users').doc(userId)
        .collection('favorites').doc(String(productId));

    return favoriteRef.delete();
}

/**
 * Get user's favorite products
 * @param {String} userId - User ID
 * @param {Function} callback - Callback function
 */
function getUserFavorites(userId, callback) {
    if (!userId) {
        callback([]);
        return;
    }

    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return;
    }

    window.db.collection('users').doc(userId)
        .collection('favorites')
        .orderBy('addedAt', 'desc')
        .get()
        .then((querySnapshot) => {
            const favorites = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                favorites.push({
                    productId: data.productId,
                    addedAt: data.addedAt
                });
            });
            callback(favorites);
        })
        .catch((error) => {
            console.error('Error loading favorites:', error);
            callback([]);
        });
}

/**
 * Listen to user's favorites in real-time
 * @param {String} userId - User ID
 * @param {Function} callback - Callback function
 * @returns {Function} Unsubscribe function
 */
function listenToUserFavorites(userId, callback) {
    if (!userId) {
        callback([]);
        return () => { };
    }

    if (!window.db) {
        console.error('Firestore not initialized');
        callback([]);
        return () => { };
    }

    const unsubscribe = window.db.collection('users').doc(userId)
        .collection('favorites')
        .orderBy('addedAt', 'desc')
        .onSnapshot((querySnapshot) => {
            const favorites = [];
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                favorites.push({
                    productId: data.productId,
                    addedAt: data.addedAt
                });
            });
            callback(favorites);
        }, (error) => {
            if (error.code !== 'permission-denied' && error.code !== 'PERMISSION_DENIED') {
                console.error('Error listening to favorites:', error);
            }
            callback([]);
        });

    return unsubscribe;
}

// ============================================
// INITIALIZATION FUNCTIONS
// ============================================

/**
 * Initialize default products if Firestore is empty
 */
function initializeDefaultProducts() {
    if (!window.db) {
        console.warn('Firestore not initialized, skipping product initialization');
        return;
    }

    window.db.collection('products').get()
        .then((querySnapshot) => {
            if (querySnapshot.empty) {
                const defaultProducts = [
                    {
                        id: 1,
                        name: "Elegant White Blouse",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#FFFFFF",
                        stock: 50,
                        sizes: {
                            "Bust": "36 inches",
                            "Waist": "30 inches",
                            "Length": "24 inches",
                            "Sleeve": "22 inches"
                        }
                    },
                    {
                        id: 2,
                        name: "Floral Summer Dress",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#FFB6C1",
                        stock: 45,
                        sizes: {
                            "Bust": "38 inches",
                            "Waist": "32 inches",
                            "Length": "38 inches",
                            "Hip": "40 inches"
                        }
                    },
                    {
                        id: 3,
                        name: "Casual Denim Shirt",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#4169E1",
                        stock: 40,
                        sizes: {
                            "Bust": "37 inches",
                            "Waist": "31 inches",
                            "Length": "26 inches",
                            "Sleeve": "23 inches"
                        }
                    },
                    {
                        id: 4,
                        name: "Classic Black T-Shirt",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#000000",
                        stock: 60,
                        sizes: {
                            "Bust": "34 inches",
                            "Waist": "28 inches",
                            "Length": "25 inches",
                            "Sleeve": "8 inches"
                        }
                    },
                    {
                        id: 5,
                        name: "Stylish Pink Top",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#FF69B4",
                        stock: 35,
                        sizes: {
                            "Bust": "36.5 inches",
                            "Waist": "30.5 inches",
                            "Length": "24.5 inches",
                            "Sleeve": "22.5 inches"
                        }
                    },
                    {
                        id: 6,
                        name: "Elegant Navy Dress",
                        price: 50,
                        image: "./images/images.jpg",
                        color: "#000080",
                        stock: 25,
                        sizes: {
                            "Bust": "35 inches",
                            "Waist": "29 inches",
                            "Length": "36 inches",
                            "Hip": "38 inches"
                        }
                    }
                ];

                // Save all default products
                const batch = window.db.batch();
                defaultProducts.forEach(product => {
                    const productRef = window.db.collection('products').doc(String(product.id));
                    batch.set(productRef, product);
                });

                return batch.commit().then(() => querySnapshot);
            }
            return querySnapshot;
        })
        .then((querySnapshot) => {
            if (querySnapshot.empty) {
                console.log('✅ Default products initialized successfully');
            }
        })
        .catch((error) => {
            console.error('❌ Could not auto-initialize products:', error);
            console.warn('⚠️ This is normal if security rules require auth. Please add products manually through admin panel or Firebase Console.');
            // Don't show error to user - this is expected if rules require auth
        });
}

/**
 * Initialize default settings if not exists
 */
function initializeDefaultSettings() {
    if (!window.db) {
        console.warn('Firestore not initialized, skipping settings initialization');
        return;
    }

    window.db.collection('settings').doc('shippingFee').get()
        .then((doc) => {
            if (!doc.exists) {
                return window.db.collection('settings').doc('shippingFee').set({
                    value: 10
                }).then(() => {
                    console.log('Default settings initialized');
                });
            }
        })
        .catch((error) => {
            console.warn('Could not auto-initialize settings (this is normal if security rules require auth). Settings will be created when admin first updates them.');
            // Don't show error to user - this is expected if rules require auth
        });
}

/**
 * Manual function to initialize products (can be called from browser console)
 * Usage: initializeProductsNow()
 */
function initializeProductsNow() {
    console.log('🔄 Initializing products...');
    if (!window.db) {
        console.error('Firestore not initialized');
        return Promise.resolve(false);
    }

    const defaultProducts = [
        {
            id: 1,
            name: "Elegant White Blouse",
            price: 50,
            image: "./images/images.jpg",
            color: "#FFFFFF",
            stock: 50,
            sizes: {
                "Bust": "36 inches",
                "Waist": "30 inches",
                "Length": "24 inches",
                "Sleeve": "22 inches"
            }
        },
        {
            id: 2,
            name: "Floral Summer Dress",
            price: 50,
            image: "./images/images.jpg",
            color: "#FFB6C1",
            stock: 45,
            sizes: {
                "Bust": "38 inches",
                "Waist": "32 inches",
                "Length": "38 inches",
                "Hip": "40 inches"
            }
        },
        {
            id: 3,
            name: "Casual Denim Shirt",
            price: 50,
            image: "./images/images.jpg",
            color: "#4169E1",
            stock: 40,
            sizes: {
                "Bust": "37 inches",
                "Waist": "31 inches",
                "Length": "26 inches",
                "Sleeve": "23 inches"
            }
        },
        {
            id: 4,
            name: "Classic Black Top",
            price: 50,
            image: "./images/images.jpg",
            color: "#000000",
            stock: 35,
            sizes: {
                "Bust": "39 inches",
                "Waist": "33 inches",
                "Length": "25 inches",
                "Sleeve": "24 inches"
            }
        },
        {
            id: 5,
            name: "Stylish Pink Blouse",
            price: 50,
            image: "./images/images.jpg",
            color: "#FF69B4",
            stock: 30,
            sizes: {
                "Bust": "36.5 inches",
                "Waist": "30.5 inches",
                "Length": "24.5 inches",
                "Sleeve": "22.5 inches"
            }
        },
        {
            id: 6,
            name: "Elegant Navy Dress",
            price: 50,
            image: "./images/images.jpg",
            color: "#000080",
            stock: 25,
            sizes: {
                "Bust": "35 inches",
                "Waist": "29 inches",
                "Length": "36 inches",
                "Hip": "38 inches"
            }
        }
    ];

    const batch = window.db.batch();
    defaultProducts.forEach(product => {
        const productRef = window.db.collection('products').doc(String(product.id));
        batch.set(productRef, product);
    });

    return batch.commit()
        .then(() => {
            console.log('✅ Products initialized successfully!');
            return true;
        })
        .catch((error) => {
            console.error('❌ Error initializing products:', error);
            console.log('💡 If you see a permission error, you may need to:');
            console.log('   1. Temporarily set permissive security rules in Firebase Console');
            console.log('   2. Or add products manually through Firebase Console');
            console.log('   3. Or login as admin and use the admin panel');
            return false;
        });
}

// Initialize on load
document.addEventListener('DOMContentLoaded', function () {
    // Wait for Firestore to be ready
    if (typeof window.db !== 'undefined' && typeof firebase !== 'undefined') {
        initializeDefaultProducts();
        initializeDefaultSettings();
    } else {
        // Retry after a short delay if Firestore isn't ready yet
        setTimeout(function () {
            if (typeof window.db !== 'undefined' && typeof firebase !== 'undefined') {
                initializeDefaultProducts();
                initializeDefaultSettings();
            }
        }, 500);
    }
});

