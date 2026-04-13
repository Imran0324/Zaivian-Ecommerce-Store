// Admin Panel JavaScript - Now using Firebase Authentication
// ONLY affects admin.html - Does NOT interfere with main website

// Helper to check if we're on admin page (has admin-specific elements)
function isOnAdminPage() {
    return document.getElementById('adminDashboard') !== null &&
        document.getElementById('loginScreen') !== null;
}

// Check if user is logged in (Firebase Auth)
// Only runs on admin page - doesn't interfere with main website
function checkAuth() {
    // Only run if we're on admin page - exit early if not
    if (!isOnAdminPage()) {
        return; // Don't do anything if not on admin page
    }

    // Check current user first
    if (typeof getCurrentUser === 'function') {
        const user = getCurrentUser();
        if (user) {
            // Check if user is admin
            if (typeof checkAdminRole === 'function') {
                checkAdminRole(user.uid, (isAdmin) => {
                    // Double check we're still on admin page
                    if (!isOnAdminPage()) return;

                    if (isAdmin) {
                        showDashboard();
                    } else {
                        // Don't sign out - just show login screen
                        // This prevents logging out from main website
                        showLogin();
                        const errorDiv = document.getElementById('loginError');
                        if (errorDiv && isOnAdminPage()) {
                            errorDiv.textContent = 'Access denied. Admin privileges required.';
                            errorDiv.style.display = 'block';
                        }
                    }
                });
            } else {
                if (isOnAdminPage()) showLogin();
            }
        } else {
            if (isOnAdminPage()) showLogin();
        }
    } else {
        if (isOnAdminPage()) showLogin();
    }

    // Listen for auth changes (but don't auto-signout non-admin users)
    // ONLY listen if on admin page
    // IMPORTANT: Firebase Auth is shared across all browser tabs/windows
    // When a regular user logs in on main website, this will fire here too
    // We just show login screen if non-admin user is logged in
    if (typeof onAuthStateChanged === 'function' && isOnAdminPage()) {
        onAuthStateChanged((user) => {
            // Only process if we're on admin page
            if (!isOnAdminPage()) return;

            if (user) {
                // Check if user is admin
                if (typeof checkAdminRole === 'function') {
                    checkAdminRole(user.uid, (isAdmin) => {
                        // Double check we're still on admin page
                        if (!isOnAdminPage()) return;

                        if (isAdmin) {
                            // Admin user logged in - show dashboard
                            showDashboard();
                        } else {
                            // Non-admin user logged in (probably from main website)
                            // Just show login screen - don't sign out or interfere
                            // This is expected behavior since Firebase Auth is shared
                            showLogin();
                            const errorDiv = document.getElementById('loginError');
                            if (errorDiv && isOnAdminPage()) {
                                // Clear any previous error message
                                errorDiv.textContent = '';
                                errorDiv.style.display = 'none';
                            }
                        }
                    });
                } else {
                    if (isOnAdminPage()) showLogin();
                }
            } else {
                // No user logged in - show login screen
                if (isOnAdminPage()) showLogin();
            }
        });
    }
}

// Functions for managing size-specific measurements
function addSizeMeasurement(size) {
    const container = document.getElementById(`sizeMeasurements${size}`);
    if (!container) return;

    const row = document.createElement('div');
    row.className = 'size-measurement-row';
    row.innerHTML = `
        <input type="text" class="size-measure-key" placeholder="Label" data-size="${size}">
        <input type="text" class="size-measure-value" placeholder="Value" data-size="${size}">
        <button type="button" onclick="removeSizeMeasurement(this)">
            <i class="fas fa-times"></i>
        </button>
    `;
    container.appendChild(row);
}

function removeSizeMeasurement(button) {
    const row = button.closest('.size-measurement-row');
    if (row && row.parentElement) {
        row.parentElement.removeChild(row);
    }
}

function clearAllSizeMeasurements() {
    ['S', 'M', 'L', 'XL'].forEach(size => {
        const container = document.getElementById(`sizeMeasurements${size}`);
        if (container) {
            container.innerHTML = '';
        }
    });
}


// Show login screen - ONLY on admin page
function showLogin() {
    if (!isOnAdminPage()) return; // Don't do anything if not on admin page
    const loginScreen = document.getElementById('loginScreen');
    const adminDashboard = document.getElementById('adminDashboard');
    if (loginScreen) loginScreen.style.display = 'flex';
    if (adminDashboard) adminDashboard.style.display = 'none';

    const errorDiv = document.getElementById('loginError');
    if (errorDiv) {
        errorDiv.textContent = '';
        errorDiv.style.display = 'none';
    }
}

// Show dashboard - ONLY on admin page
function showDashboard() {
    if (!isOnAdminPage()) return; // Don't do anything if not on admin page
    const loginScreen = document.getElementById('loginScreen');
    const adminDashboard = document.getElementById('adminDashboard');
    if (loginScreen) loginScreen.style.display = 'none';
    if (adminDashboard) {
        adminDashboard.style.display = 'flex';
        loadDashboard();
        // Start listening for new orders
        startOrderNotifications();
    }
}

// Handle login (Firebase Auth) - ONLY on admin page
const adminLoginForm = document.getElementById('loginForm');
if (adminLoginForm && isOnAdminPage()) {
    adminLoginForm.addEventListener('submit', async function (e) {
        // Only handle if on admin page
        if (!isOnAdminPage()) return;

        e.preventDefault();
        const email = document.getElementById('username')?.value.trim();
        const password = document.getElementById('password')?.value;
        const errorDiv = document.getElementById('loginError');

        if (!errorDiv || !isOnAdminPage()) return;

        // Clear previous errors
        errorDiv.textContent = '';
        errorDiv.style.display = 'none';

        if (typeof signInAdmin === 'function') {
            try {
                const userCredential = await signInAdmin(email, password);
                const user = userCredential.user;

                // Check if user is admin
                checkAdminRole(user.uid, (isAdmin) => {
                    // Double check we're still on admin page
                    if (!isOnAdminPage()) return;

                    if (isAdmin) {
                        errorDiv.textContent = '';
                        errorDiv.style.display = 'none';
                        showDashboard();
                    } else {
                        errorDiv.textContent = 'Access denied. Admin privileges required.';
                        errorDiv.style.display = 'block';
                        // Don't sign out - just show error (prevents logging out from main website)
                    }
                });
            } catch (error) {
                console.error('Login error:', error);
                if (errorDiv && isOnAdminPage()) {
                    errorDiv.textContent = error.message || 'Invalid email or password!';
                    errorDiv.style.display = 'block';
                }
            }
        } else {
            if (errorDiv && isOnAdminPage()) {
                errorDiv.textContent = 'Firebase not initialized. Please check configuration.';
                errorDiv.style.display = 'block';
            }
        }
    });
}

// Logout (Firebase Auth)
async function logout() {
    if (confirm('Are you sure you want to logout?')) {
        if (typeof signOutAdmin === 'function') {
            try {
                await signOutAdmin();
                showLogin();
                document.getElementById('loginForm').reset();
            } catch (error) {
                console.error('Logout error:', error);
                showNotification('Error logging out', 'error');
            }
        } else {
            showLogin();
            document.getElementById('loginForm').reset();
        }
    }
}

// Navigation
document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', function (e) {
        e.preventDefault();
        const section = this.getAttribute('data-section');
        switchSection(section);

        // Update active nav item
        document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
        this.classList.add('active');
    });
});

// Switch section
function switchSection(section) {
    document.querySelectorAll('.content-section').forEach(sec => {
        sec.classList.remove('active');
    });

    const activeSection = document.getElementById(section);
    if (activeSection) {
        activeSection.classList.add('active');
        updatePageTitle(section);

        // Load section data
        switch (section) {
            case 'dashboard':
                loadDashboard();
                break;
            case 'products':
                loadProducts();
                break;
            case 'orders':
                loadOrders();
                break;
            case 'payment-verifications':
                loadPaymentVerifications();
                break;
            case 'analytics':
                loadAnalytics();
                break;
            case 'users':
                loadUsers();
                break;
            case 'stock':
                loadStock();
                break;
            case 'settings':
                loadSettings();
                break;
        }
    }
}

// Update page title
function updatePageTitle(section) {
    const titles = {
        'dashboard': 'Dashboard',
        'products': 'Product Management',
        'orders': 'Order Management',
        'payment-verifications': 'Payment Verifications',
        'analytics': 'Analytics & Reports',
        'stock': 'Stock Management',
        'settings': 'Settings'
    };
    document.getElementById('pageTitle').textContent = titles[section] || 'Dashboard';
}

// Load dashboard (from Firebase)
function loadDashboard() {
    if (typeof loadProductsFromFirebase === 'function' && typeof loadOrdersFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            loadOrdersFromFirebase((orders) => {
                // Update stats
                document.getElementById('totalProducts').textContent = products.length;
                document.getElementById('totalOrders').textContent = orders.length;
                const pendingCount = orders.filter(o => o.status === 'pending').length;
                document.getElementById('pendingOrders').textContent = pendingCount;

                // Update order badge in sidebar
                updateOrderBadge(pendingCount);

                const totalRevenue = orders
                    .filter(o => o.status === 'completed')
                    .reduce((sum, o) => sum + (o.total || 0), 0);
                document.getElementById('totalRevenue').textContent = `$${totalRevenue.toLocaleString()}`;

                // Load recent orders
                loadRecentOrders(orders);

                // Load low stock alerts
                loadLowStockAlerts(products);
            });
        });
    } else {
        console.error('Firebase functions not available');
    }
}

// Update order badge in sidebar
function updateOrderBadge(count) {
    const orderBadge = document.getElementById('orderBadge');
    if (orderBadge) {
        if (count > 0) {
            orderBadge.textContent = count;
            orderBadge.style.display = 'inline-block';
        } else {
            orderBadge.textContent = '';
            orderBadge.style.display = 'none';
        }
    }
}

// Load recent orders
function loadRecentOrders(orders) {
    if (!orders) {
        if (typeof loadOrdersFromFirebase === 'function') {
            loadOrdersFromFirebase((loadedOrders) => {
                loadRecentOrders(loadedOrders);
            });
            return;
        } else {
            orders = [];
        }
    }

    const recentOrders = orders.slice(0, 5); // Get first 5 (already sorted newest first)
    const container = document.getElementById('recentOrders');

    if (recentOrders.length === 0) {
        container.innerHTML = '<p class="empty-message">No orders yet</p>';
        return;
    }

    container.innerHTML = recentOrders.map(order => {
        const orderDate = order.date || order.createdAt || new Date().toISOString();
        return `
        <div class="recent-order-item">
            <div class="order-info">
                <strong>Order #${String(order.id).slice(-6)}</strong>
                <span class="order-date">${formatDate(orderDate)}</span>
            </div>
            <div class="order-details">
                <span>${order.customer?.name || 'N/A'}</span>
                <span class="order-status ${order.status}">${order.status}</span>
                <span class="order-total">$${(order.total || 0).toLocaleString()}</span>
            </div>
        </div>
    `;
    }).join('');
}

// Load low stock alerts
function loadLowStockAlerts(products) {
    if (!products) {
        if (typeof loadProductsFromFirebase === 'function') {
            loadProductsFromFirebase((loadedProducts) => {
                loadLowStockAlerts(loadedProducts);
            });
            return;
        } else {
            products = [];
        }
    }

    const lowStock = products.filter(p => (p.stock || 0) <= 10);
    const container = document.getElementById('lowStockAlert');

    if (lowStock.length === 0) {
        container.innerHTML = '<p class="empty-message">All products have sufficient stock</p>';
        return;
    }

    container.innerHTML = lowStock.map(product => `
        <div class="low-stock-item">
            <span class="product-name">${product.name}</span>
            <span class="stock-amount ${product.stock === 0 ? 'out-of-stock' : 'low-stock'}">
                ${product.stock || 0} left
            </span>
        </div>
    `).join('');
}

// Load products (from Firebase)
function loadProducts() {
    if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            const tbody = document.getElementById('productsTableBody');

            if (products.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" class="empty-message">No products found. Add your first product!</td></tr>';
                return;
            }

            tbody.innerHTML = products.map(product => `
                <tr>
                    <td>${product.id}</td>
                    <td>${product.name}</td>
                    <td>$${(product.price || 0).toLocaleString()}</td>
                    <td>
                        <span class="stock-badge ${(product.stock || 0) > 10 ? 'in-stock' : (product.stock || 0) > 0 ? 'low-stock' : 'out-of-stock'}">
                            ${product.stock || 0}
                        </span>
                    </td>
                    <td>
                        <button class="btn-icon" onclick="editProduct(${product.id})" title="Edit">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-icon btn-danger" onclick="deleteProduct(${product.id})" title="Delete">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `).join('');
        });
    } else {
        console.error('Firebase functions not available');
    }
}

// Real-time order listener
let orderListenerActive = false;
let currentOrderFilter = 'all';

// Load orders (from Firebase) with real-time updates
function loadOrders(filter = 'all') {
    currentOrderFilter = filter;

    // Set up real-time listener if not already active
    if (!orderListenerActive && typeof listenToOrders === 'function') {
        orderListenerActive = true;
        listenToOrders((orders) => {
            updateOrdersDisplay(orders, filter);
        });
    } else if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            updateOrdersDisplay(orders, filter);
        });
    } else {
        console.error('Firebase functions not available');
    }
}

// Update orders display (used by both real-time listener and one-time load)
function updateOrdersDisplay(orders, filter = 'all') {
    // Update order badge with pending count
    const pendingCount = orders.filter(o => o.status === 'pending').length;
    updateOrderBadge(pendingCount);

    let filteredOrders = orders;

    if (filter !== 'all') {
        filteredOrders = orders.filter(o => {
            // Handle 'completed' filter to show both payment_verified and completed
            if (filter === 'completed') {
                return o.status === 'completed' || o.status === 'payment_verified';
            }
            return o.status === filter;
        });
    }

    const container = document.getElementById('ordersContainer');

    if (filteredOrders.length === 0) {
        container.innerHTML = '<p class="empty-message">No orders found</p>';
        return;
    }

    container.innerHTML = filteredOrders.map(order => {
        const orderDate = order.date || order.createdAt || new Date().toISOString();
        const customer = order.customer || {};
        return `
                <div class="order-card">
                    <div class="order-header">
                        <div class="order-id">
                            <strong>Order #${String(order.id).slice(-6)}</strong>
                            <span class="order-date">${formatDate(orderDate)}</span>
                        </div>
                        <div class="order-status-badge ${order.status || 'pending'}">
                            ${getStatusLabel(order.status || 'pending')}
                        </div>
                    </div>
                    <div class="order-body">
                        <div class="order-customer">
                            <h4><i class="fas fa-user"></i> Customer Details</h4>
                            <p><strong>Name:</strong> ${customer.name || 'N/A'}</p>
                            <p><strong>Email:</strong> ${customer.email || 'N/A'}</p>
                            <p><strong>Phone:</strong> ${customer.phone || 'N/A'}</p>
                            <p><strong>Address:</strong> ${customer.address || 'N/A'}</p>
                        </div>
                        <div class="order-items">
                            <h4><i class="fas fa-shopping-bag"></i> Order Items</h4>
                            <ul>
                                ${(order.items || []).map(item => `
                                    <li>${item.name} x${item.quantity} = $${((item.price || 0) * (item.quantity || 0)).toLocaleString()}</li>
                                `).join('')}
                            </ul>
                        </div>
                        <div class="order-payment">
                            <h4><i class="fas fa-credit-card"></i> Payment Details</h4>
                            <p><strong>Method:</strong> ${order.paymentMethod || 'N/A'}</p>
                            ${order.transactionId ? `<p><strong>Transaction ID:</strong> ${order.transactionId}</p>` : ''}
                            <p><strong>Products Total:</strong> $${(order.productsTotal || 0).toLocaleString()}</p>
                            <p><strong>Shipping:</strong> $${(order.shipping || 0).toLocaleString()}</p>
                            <p><strong>Total:</strong> $${(order.total || 0).toLocaleString()}</p>
                        </div>
                    </div>
                    <div class="order-actions">
                        ${order.status === 'pending' ? `
                            <button class="btn-danger" onclick="cancelOrder('${order.id}')">
                                <i class="fas fa-times"></i> Cancel Order
                            </button>
                            ${(order.paymentSent === true || (order.transactionId && order.transactionId.trim() !== '')) ? `
                                <span class="order-info-badge">
                                    <i class="fas fa-info-circle"></i> Payment Sent - Check Payment Verifications
                                </span>
                            ` : ''}
                        ` : ''}
                        ${order.status === 'payment_verified' ? `
                            <button class="btn-primary" onclick="markOrderComplete('${order.id}')">
                                <i class="fas fa-check-double"></i> Mark as Complete
                            </button>
                            <span class="order-verified-badge">
                                <i class="fas fa-check-circle"></i> Payment Verified
                            </span>
                        ` : ''}
                        ${order.status === 'completed' ? `
                            <span class="order-completed-badge">
                                <i class="fas fa-check-double"></i> Order Completed
                            </span>
                        ` : ''}
                        ${order.status === 'cancelled' ? `
                            <span class="order-cancelled-badge">
                                <i class="fas fa-ban"></i> Order Cancelled
                            </span>
                        ` : ''}
                    </div>
                </div>
            `;
    }).join('');
}

// Mark order as complete - changes status from payment_verified to completed (marks as shipped/delivered)
function markOrderComplete(orderId) {
    if (!confirm('Mark this order as complete (shipped/delivered)? Customer will see "Completed" status.')) {
        return;
    }

    if (typeof updateOrderStatus === 'function') {
        updateOrderStatus(orderId, 'completed')
            .then(() => {
                showNotification('Order marked as complete! Customer will see "Completed" status.', 'success');
                // Refresh orders section
                const currentSection = document.querySelector('.content-section.active');
                if (currentSection && currentSection.id === 'orders') {
                    const activeFilterBtn = document.querySelector('.filter-btn.active');
                    const filter = activeFilterBtn ? activeFilterBtn.getAttribute('data-filter') : 'all';
                    loadOrders(filter);
                }
            })
            .catch((error) => {
                console.error('Error marking order as complete:', error);
                showNotification('Error marking order as complete: ' + error.message, 'error');
            });
    } else {
        showNotification('Update function not available', 'error');
    }
}

// Verify payment - changes status from pending to payment_verified (used in Payment Verifications)
function verifyPayment(orderId) {
    if (!confirm('Are you sure you want to verify this payment? Customer will see "Payment Verified" status.')) {
        return;
    }

    if (typeof updateOrderStatus === 'function') {
        updateOrderStatus(orderId, 'payment_verified')
            .then(() => {
                showNotification('Payment verified successfully! Customer will see "Payment Verified" status.', 'success');
                // Refresh payment verifications to remove this order
                const currentSection = document.querySelector('.content-section.active');
                if (currentSection && currentSection.id === 'payment-verifications') {
                    loadPaymentVerifications();
                }
                // Refresh orders section if active
                if (currentSection && currentSection.id === 'orders') {
                    const activeFilterBtn = document.querySelector('.filter-btn.active');
                    const filter = activeFilterBtn ? activeFilterBtn.getAttribute('data-filter') : 'all';
                    loadOrders(filter);
                }
            })
            .catch((error) => {
                console.error('Error verifying payment:', error);
                showNotification('Error verifying payment: ' + error.message, 'error');
            });
    } else {
        showNotification('Update function not available', 'error');
    }
}

// Cancel order - changes status to cancelled (cannot be reverted)
function cancelOrder(orderId) {
    if (!confirm('Are you sure you want to cancel this order? This action cannot be undone.')) {
        return;
    }

    if (typeof updateOrderStatus === 'function') {
        updateOrderStatus(orderId, 'cancelled')
            .then(() => {
                showNotification('Order cancelled successfully. Stock has been restored.', 'success');
                // Real-time listener will automatically update the display
            })
            .catch((error) => {
                console.error('Error cancelling order:', error);
                showNotification('Error cancelling order: ' + error.message, 'error');
            });
    } else {
        showNotification('Update function not available', 'error');
    }
}

// Get status label for display
function getStatusLabel(status) {
    const statusLabels = {
        'pending': 'Pending',
        'payment_verified': 'Payment Verified',
        'completed': 'Completed',
        'cancelled': 'Cancelled'
    };
    return statusLabels[status] || status.charAt(0).toUpperCase() + status.slice(1);
}

// Filter orders
document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', function () {
        document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        this.classList.add('active');
        const filter = this.getAttribute('data-filter');
        loadOrders(filter);
    });
});

// Load payment verifications (grouped payment records for all payment-related orders)
function loadPaymentVerifications() {
    const container = document.getElementById('paymentVerificationsContainer');

    if (!container) {
        console.error('Payment verifications container not found');
        return;
    }

    // Show loading state
    container.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading payment verifications...</div>';

    if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            const allOrders = Array.isArray(orders) ? orders : [];

            // Filter orders where payment has been sent but not yet verified
            // Payment is considered sent if: 
            // 1. paymentSent is true, OR
            // 2. transactionId exists and is not empty, OR
            // 3. paymentMethod is not COD (Cash on Delivery)
            const hasPaymentInfo = (order) => {
                if (!order) return false;
                const hasPaymentSent = order.paymentSent === true;
                const hasTransactionId = order.transactionId && order.transactionId.trim() !== '';
                const isNotCOD = order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD';
                return hasPaymentSent || hasTransactionId || isNotCOD;
            };

            const paymentPendingOrders = allOrders.filter(order => {
                if (!order || order.status !== 'pending') return false;
                return hasPaymentInfo(order);
            });

            const paymentVerifiedOrders = allOrders.filter(order => {
                if (!order || order.status !== 'payment_verified') return false;
                return hasPaymentInfo(order);
            });

            const paymentCompletedOrders = allOrders.filter(order => {
                if (!order || order.status !== 'completed') return false;
                return hasPaymentInfo(order);
            });

            const totalPaymentRecords = paymentPendingOrders.length + paymentVerifiedOrders.length + paymentCompletedOrders.length;

            if (totalPaymentRecords === 0) {
                container.innerHTML = '<div class="empty-message"><i class="fas fa-check-circle"></i><p>No payment records found. Orders with payment sent will appear here.</p></div>';
                return;
            }

            const sortByDate = (list) => {
                list.sort((a, b) => {
                    const dateA = a.date || a.createdAt || new Date().toISOString();
                    const dateB = b.date || b.createdAt || new Date().toISOString();
                    return new Date(dateB) - new Date(dateA);
                });
            };

            sortByDate(paymentPendingOrders);
            sortByDate(paymentVerifiedOrders);
            sortByDate(paymentCompletedOrders);

            const renderPaymentCards = (ordersList, statusClass, statusLabel, showActions) => {
                if (!ordersList || ordersList.length === 0) return '';
                return ordersList.map(order => {
                    const orderDate = order.date || order.createdAt || new Date().toISOString();
                    const customer = order.customer || {};

                    return `
                        <div class="order-card payment-verified-card">
                            <div class="order-header">
                                <div class="order-id">
                                    <strong>Order #${String(order.id).slice(-6)}</strong>
                                    <span class="order-date">${formatDate(orderDate)}</span>
                                </div>
                                <div class="order-status-badge ${statusClass}">
                                    <i class="fas fa-credit-card"></i> ${statusLabel}
                                </div>
                            </div>
                            <div class="order-body">
                                <div class="order-payment">
                                    <h4><i class="fas fa-credit-card"></i> Payment Details</h4>
                                    <p><strong>Method:</strong> ${order.paymentMethod || 'N/A'}</p>
                                    ${order.transactionId ? `<p><strong>Transaction ID:</strong> ${order.transactionId}</p>` : ''}
                                    <p><strong>Products Total:</strong> $${(order.productsTotal || 0).toLocaleString()}</p>
                                    <p><strong>Shipping:</strong> $${(order.shipping || 0).toLocaleString()}</p>
                                    <p><strong>Total:</strong> $${(order.total || 0).toLocaleString()}</p>
                                    <p class="payment-sent-date"><strong>Payment Date:</strong> ${formatDate(orderDate)}</p>
                                </div>
                                <div class="order-customer">
                                    <h4><i class="fas fa-user"></i> Customer</h4>
                                    <p><strong>Name:</strong> ${customer.name || 'N/A'}</p>
                                    <p><strong>Email:</strong> ${customer.email || 'N/A'}</p>
                                    <p><strong>Phone:</strong> ${customer.phone || 'N/A'}</p>
                                    <p><strong>Address:</strong> ${customer.address || 'N/A'}</p>
                                </div>
                            </div>
                            ${showActions ? `
                            <div class="order-actions">
                                <button class="btn-success" onclick="verifyPayment('${order.id}')">
                                    <i class="fas fa-check-circle"></i> Verify Payment
                                </button>
                                <button class="btn-danger" onclick="cancelOrder('${order.id}')">
                                    <i class="fas fa-times"></i> Cancel Order
                                </button>
                            </div>
                            ` : ''}
                        </div>
                    `;
                }).join('');
            };

            let html = '';

            if (paymentPendingOrders.length > 0) {
                html += `
                    <div class="payment-section-group">
                        <h3 class="section-subtitle">Pending Payment Verifications</h3>
                        ${renderPaymentCards(paymentPendingOrders, 'pending', 'Payment Pending Verification', true)}
                    </div>
                `;
            }

            if (paymentVerifiedOrders.length > 0) {
                html += `
                    <div class="payment-section-group">
                        <h3 class="section-subtitle">Verified Payments</h3>
                        ${renderPaymentCards(paymentVerifiedOrders, 'payment_verified', 'Payment Verified', false)}
                    </div>
                `;
            }

            if (paymentCompletedOrders.length > 0) {
                html += `
                    <div class="payment-section-group">
                        <h3 class="section-subtitle">Completed Payments</h3>
                        ${renderPaymentCards(paymentCompletedOrders, 'completed', 'Payment & Order Completed', false)}
                    </div>
                `;
            }

            container.innerHTML = html;
        });
    } else {
        console.error('loadOrdersFromFirebase function not available');
        container.innerHTML = '<div class="empty-message"><p>Error: Firebase functions not available. Please refresh the page.</p></div>';
    }
}

// Load users (Firebase)
function loadUsers() {
    console.log('loadUsers called');
    const container = document.getElementById('usersContainer');

    if (!container) {
        console.error('Users container not found');
        return;
    }

    // Show loading state
    container.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading users...</div>';

    if (typeof loadUsersFromFirebase === 'function') {
        console.log('loadUsersFromFirebase function exists, calling...');
        loadUsersFromFirebase((users) => {
            console.log('loadUsersFromFirebase callback received', users ? users.length : 0, 'users');

            if (!users || users.length === 0) {
                container.innerHTML = '<div class="empty-message"><i class="fas fa-users"></i><p>No users found. Users will appear here after they sign up or log in.</p></div>';
                return;
            }

            // Sort users by createdAt (newest first)
            users.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || a.createdAt || 0;
                const dateB = b.createdAt?.toMillis?.() || b.createdAt || 0;
                return dateB - dateA;
            });

            container.innerHTML = users.map(user => {
                let createdAt = 'N/A';
                if (user.createdAt) {
                    if (typeof user.createdAt.toDate === 'function') {
                        createdAt = user.createdAt.toDate().toLocaleString();
                    } else {
                        const createdDate = new Date(user.createdAt);
                        if (!isNaN(createdDate.getTime())) {
                            createdAt = createdDate.toLocaleString();
                        }
                    }
                }
                const hasOrders = user.hasProceededToCheckout ? 'Yes' : 'No';
                const orderCount = user.orderCount || 0;

                return `
                    <div class="user-card">
                        <div class="user-header">
                            <div class="user-avatar">
                                <i class="fas fa-user"></i>
                            </div>
                            <div class="user-info">
                                <h3>${user.name || user.email || 'Unknown User'}</h3>
                                <p class="user-email">${user.email || 'N/A'}</p>
                            </div>
                        </div>
                        <div class="user-details">
                            <div class="user-detail-item">
                                <i class="fas fa-calendar"></i>
                                <span><strong>Joined:</strong> ${createdAt}</span>
                            </div>
                            <div class="user-detail-item">
                                <i class="fas fa-shopping-cart"></i>
                                <span><strong>Proceeded to Checkout:</strong> ${hasOrders}</span>
                            </div>
                            <div class="user-detail-item">
                                <i class="fas fa-shopping-bag"></i>
                                <span><strong>Total Orders:</strong> ${orderCount}</span>
                            </div>
                            <div class="user-detail-item">
                                <i class="fas fa-id-card"></i>
                                <span><strong>User ID:</strong> ${user.uid || 'N/A'}</span>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');
        });
    } else {
        console.error('loadUsersFromFirebase function not available');
        container.innerHTML = '<div class="empty-message"><p>Error: Firebase functions not available. Please refresh the page.</p></div>';
    }
}

let stockListenerInitialized = false;

// Load stock (Firebase)
function loadStock() {
    const tbody = document.getElementById('stockTableBody');
    if (!tbody) {
        return;
    }

    const renderStockTable = (products) => {
        if (!products || products.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="empty-message">No products found</td></tr>';
            return;
        }

        tbody.innerHTML = products.map(product => {
            const stock = product.stock || 0;
            let status = 'in-stock';
            let statusText = 'In Stock';
            if (stock === 0) {
                status = 'out-of-stock';
                statusText = 'Out of Stock';
            } else if (stock <= 10) {
                status = 'low-stock';
                statusText = 'Low Stock';
            }

            return `
                <tr>
                    <td>${product.id}</td>
                    <td>${product.name}</td>
                    <td>${stock}</td>
                    <td><span class="stock-badge ${status}">${statusText}</span></td>
                    <td>
                        <button class="btn-primary btn-sm" onclick="openStockModal(${product.id})">
                            <i class="fas fa-edit"></i> Update
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    };

    if (typeof listenToProducts === 'function') {
        if (!stockListenerInitialized) {
            stockListenerInitialized = true;
            listenToProducts((products) => {
                renderStockTable(products);
            });
        }
    } else if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            renderStockTable(products);
        });
    } else {
        console.error('Firebase functions not available');
    }
}

// Load settings (Firebase)
function loadSettings() {
    if (typeof getShippingFee === 'function') {
        getShippingFee((fee) => {
            document.getElementById('shippingFee').value = fee;
        });
    } else {
        document.getElementById('shippingFee').value = 10;
    }
}

// Product Management (Firebase)
function openProductModal(productId = null) {
    const modal = document.getElementById('productModal');
    const form = document.getElementById('productForm');
    const title = document.getElementById('productModalTitle');

    if (productId) {
        if (typeof loadProductsFromFirebase === 'function') {
            loadProductsFromFirebase((products) => {
                // Convert productId to number for comparison
                const productIdNum = typeof productId === 'string' ? parseInt(productId) : productId;
                const product = products.find(p => p.id === productIdNum || p.id === productId);
                if (product) {
                    title.textContent = 'Edit Product';
                    document.getElementById('productId').value = product.id;
                    document.getElementById('productName').value = product.name || '';
                    document.getElementById('productPrice').value = product.price || 0;
                    document.getElementById('productStock').value = product.stock || 0;
                    document.getElementById('productColor').value = product.color || '#000000';

                    // Handle images - support both old single image and new images array
                    const imagesContainer = document.getElementById('imagesContainer');
                    if (imagesContainer) {
                        imagesContainer.innerHTML = '';
                        let images = [];

                        // Check if product has images array (new format) or single image (old format)
                        if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                            images = product.images;
                        } else if (product.image) {
                            // Backward compatibility: convert single image to array
                            images = [product.image];
                        } else {
                            images = ['./images/images.jpg'];
                        }

                        // Create input rows for each image
                        images.forEach((img, index) => {
                            const imageRow = createImageInputRow(img, index === 0);
                            imagesContainer.appendChild(imageRow);
                        });
                        // Update remove buttons visibility
                        updateRemoveButtons();
                    }

                    // Set available sizes checkboxes
                    const availableSizes = product.availableSizes || ['S', 'M', 'L', 'XL'];
                    document.getElementById('sizeS').checked = availableSizes.includes('S');
                    document.getElementById('sizeM').checked = availableSizes.includes('M');
                    document.getElementById('sizeL').checked = availableSizes.includes('L');
                    document.getElementById('sizeXL').checked = availableSizes.includes('XL');

                    // Clear and load size-specific measurements
                    clearAllSizeMeasurements();
                    if (product.sizes) {
                        ['S', 'M', 'L', 'XL'].forEach(size => {
                            if (product.sizes[size] && typeof product.sizes[size] === 'object') {
                                const container = document.getElementById(`sizeMeasurements${size}`);
                                if (container) {
                                    Object.entries(product.sizes[size]).forEach(([key, value]) => {
                                        const row = document.createElement('div');
                                        row.className = 'size-measurement-row';
                                        row.innerHTML = `
                                            <input type="text" class="size-measure-key" placeholder="Label (e.g., Chest)" data-size="${size}" value="${key}">
                                            <input type="text" class="size-measure-value" placeholder="Value (e.g., 38 inches)" data-size="${size}" value="${value}">
                                            <button type="button" onclick="removeSizeMeasurement(this)">
                                                <i class="fas fa-times"></i>
                                            </button>
                                        `;
                                        container.appendChild(row);
                                    });
                                }
                            }
                        });
                    }

                    modal.style.display = 'block';
                }
            });
        }
    } else {
        title.textContent = 'Add New Product';
        form.reset();
        document.getElementById('productId').value = '';
        // Reset images container to single default image
        const imagesContainer = document.getElementById('imagesContainer');
        if (imagesContainer) {
            imagesContainer.innerHTML = '';
            const imageRow = createImageInputRow('./images/images.jpg', true);
            imagesContainer.appendChild(imageRow);
        }
        // Clear size-specific measurements
        clearAllSizeMeasurements();
        modal.style.display = 'block';
    }
}

function closeProductModal() {
    document.getElementById('productModal').style.display = 'none';
    document.getElementById('productForm').reset();
    // Reset images container
    const imagesContainer = document.getElementById('imagesContainer');
    if (imagesContainer) {
        imagesContainer.innerHTML = '';
        const imageRow = createImageInputRow('./images/images.jpg', true);
        imagesContainer.appendChild(imageRow);
    }
}

// Helper functions for managing image inputs
function createImageInputRow(imageUrl = '', isRequired = false) {
    const row = document.createElement('div');
    row.className = 'image-input-row';

    // URL text input
    const urlInput = document.createElement('input');
    urlInput.type = 'text';
    urlInput.className = 'product-image-input';
    urlInput.placeholder = 'Paste image URL or click Upload';
    urlInput.value = imageUrl;
    if (isRequired) urlInput.required = true;

    // Hidden file input
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', () => uploadImageToCloudinary(fileInput, urlInput));

    // Upload button
    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'btn-upload-image';
    uploadBtn.title = 'Upload image from computer';
    uploadBtn.innerHTML = '<i class="fas fa-upload"></i>';
    uploadBtn.addEventListener('click', () => fileInput.click());

    // Remove button
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-remove-image';
    removeBtn.onclick = function () { removeImageRow(this); };
    removeBtn.innerHTML = '<i class="fas fa-times"></i>';
    if (isRequired) removeBtn.style.display = 'none';

    row.appendChild(urlInput);
    row.appendChild(fileInput);
    row.appendChild(uploadBtn);
    row.appendChild(removeBtn);
    return row;
}

function addImageRow() {
    const container = document.getElementById('imagesContainer');
    if (container) {
        const imageRow = createImageInputRow('', false);
        container.appendChild(imageRow);
        // Show remove buttons if more than one image
        updateRemoveButtons();
    }
}

function removeImageRow(button) {
    const container = document.getElementById('imagesContainer');
    if (container && container.children.length > 1) {
        button.closest('.image-input-row').remove();
        updateRemoveButtons();
    }
}

function updateRemoveButtons() {
    const container = document.getElementById('imagesContainer');
    if (container) {
        const rows = container.querySelectorAll('.image-input-row');
        rows.forEach((row, index) => {
            const removeBtn = row.querySelector('.btn-remove-image');
            if (removeBtn) {
                // Hide remove button if only one image, show if more than one
                removeBtn.style.display = rows.length > 1 ? 'block' : 'none';
            }
        });
    }
}

// Upload image to Cloudinary and populate URL field
async function uploadImageToCloudinary(fileInput, urlInput) {
    const file = fileInput.files[0];
    if (!file) return;

    const CLOUD_NAME = 'djxycuebj';
    const UPLOAD_PRESET = 'zaivian_products'; // Create this unsigned preset in Cloudinary dashboard

    // Show uploading state
    const row = urlInput.closest('.image-input-row');
    const uploadBtn = row ? row.querySelector('.btn-upload-image') : null;
    const originalBtnHtml = uploadBtn ? uploadBtn.innerHTML : '';
    if (uploadBtn) {
        uploadBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>';
        uploadBtn.disabled = true;
    }
    urlInput.placeholder = 'Uploading...';
    urlInput.disabled = true;

    try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', UPLOAD_PRESET);
        formData.append('folder', 'zaivian/products');

        const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
            method: 'POST',
            body: formData
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.error?.message || `Upload failed (${response.status})`);
        }

        const data = await response.json();
        urlInput.value = data.secure_url;
        showNotification('Image uploaded successfully!', 'success');
    } catch (error) {
        console.error('Cloudinary upload error:', error);
        showNotification('Upload failed: ' + error.message, 'error');
    } finally {
        if (uploadBtn) {
            uploadBtn.innerHTML = originalBtnHtml;
            uploadBtn.disabled = false;
        }
        urlInput.placeholder = 'Paste image URL or click Upload';
        urlInput.disabled = false;
        fileInput.value = ''; // reset file input
    }
}

// Handle product form submission (Firebase)
document.getElementById('productForm').addEventListener('submit', async function (e) {
    e.preventDefault();

    const productId = document.getElementById('productId').value;
    const name = document.getElementById('productName').value.trim();
    const price = parseInt(document.getElementById('productPrice').value);
    const stock = parseInt(document.getElementById('productStock').value);
    const color = document.getElementById('productColor').value;

    // Collect all image URLs
    const imageInputs = document.querySelectorAll('.product-image-input');
    const images = Array.from(imageInputs)
        .map(input => input.value.trim())
        .filter(img => img.length > 0);

    // Validate images
    if (images.length === 0) {
        showNotification('Please enter at least one image URL', 'error');
        if (imageInputs[0]) imageInputs[0].focus();
        return;
    }

    const sizes = {};

    // Collect size-specific measurements
    const sizeSpecificMeasurements = {};
    ['S', 'M', 'L', 'XL'].forEach(size => {
        const container = document.getElementById(`sizeMeasurements${size}`);
        if (container) {
            const rows = container.querySelectorAll('.size-measurement-row');
            if (rows.length > 0) {
                sizeSpecificMeasurements[size] = {};
                rows.forEach(row => {
                    const keyInput = row.querySelector('.size-measure-key');
                    const valueInput = row.querySelector('.size-measure-value');
                    if (keyInput && valueInput) {
                        const key = keyInput.value.trim();
                        const value = valueInput.value.trim();
                        if (key && value) {
                            sizeSpecificMeasurements[size][key] = value;
                        }
                    }
                });
            }
        }
    });

    // Merge size-specific measurements into sizes object
    if (Object.keys(sizeSpecificMeasurements).length > 0) {
        Object.assign(sizes, sizeSpecificMeasurements);
    }

    // Collect available sizes
    const availableSizes = [];
    if (document.getElementById('sizeS').checked) availableSizes.push('S');
    if (document.getElementById('sizeM').checked) availableSizes.push('M');
    if (document.getElementById('sizeL').checked) availableSizes.push('L');
    if (document.getElementById('sizeXL').checked) availableSizes.push('XL');

    // Validate at least one size is selected
    if (availableSizes.length === 0) {
        showNotification('Please select at least one available size', 'error');
        return;
    }

    // Validate required fields
    if (!name || !price || isNaN(price) || isNaN(stock) || !color || images.length === 0) {
        showNotification('Please fill in all required fields', 'error');
        return;
    }

    // Validate that size-specific measurements are provided
    if (Object.keys(sizeSpecificMeasurements).length === 0) {
        showNotification('Please add size-specific measurements for at least one size', 'error');
        return;
    }

    let finalProductId = productId;

    if (!productId) {
        // Get new ID for new product
        if (typeof loadProductsFromFirebase === 'function') {
            loadProductsFromFirebase((products) => {
                const newId = products.length > 0 ? Math.max(...products.map(p => p.id)) + 1 : 1;
                const newProduct = {
                    id: newId,
                    name,
                    price,
                    stock,
                    color,
                    images: images, // Array of images
                    image: images[0], // Keep for backward compatibility
                    sizes,
                    availableSizes
                };

                console.log('Saving new product:', newProduct); // Debug log

                saveProductToFirebase(newProduct).then(() => {
                    closeProductModal();
                    loadProducts();
                    loadDashboard();
                    showNotification('Product saved successfully!', 'success');
                }).catch((error) => {
                    console.error('Error saving product:', error);
                    showNotification('Error saving product: ' + error.message, 'error');
                });
            });
        }
        return;
    } else {
        // Update existing product
        const updatedProduct = {
            id: parseInt(productId),
            name,
            price,
            stock,
            color,
            images: images, // Array of images
            image: images[0], // Keep for backward compatibility
            sizes,
            availableSizes
        };

        console.log('Updating product:', updatedProduct); // Debug log

        if (typeof saveProductToFirebase === 'function') {
            try {
                await saveProductToFirebase(updatedProduct);
                closeProductModal();
                loadProducts();
                loadDashboard();
                showNotification('Product saved successfully!', 'success');
            } catch (error) {
                console.error('Error saving product:', error);
                showNotification('Error saving product: ' + error.message, 'error');
            }
        } else {
            showNotification('Firebase not available', 'error');
        }
    }
});

// Edit product (Firebase)
function editProduct(productId) {
    if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            const product = products.find(p => p.id === productId);
            if (product) {
                openProductModal(productId);
            } else {
                showNotification('Product not found', 'error');
            }
        });
    } else {
        openProductModal(productId);
    }
}

// Delete product (Firebase)
function deleteProduct(productId) {
    if (confirm('Are you sure you want to delete this product?')) {
        if (typeof deleteProductFromFirebase === 'function') {
            deleteProductFromFirebase(productId).then(() => {
                loadProducts();
                loadDashboard();
                showNotification('Product deleted successfully!', 'success');
            }).catch((error) => {
                console.error('Error deleting product:', error);
                showNotification('Error deleting product', 'error');
            });
        } else {
            showNotification('Firebase not available', 'error');
        }
    }
}

// Stock Management (Firebase)
function openStockModal(productId) {
    if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            const product = products.find(p => p.id === productId);
            if (product) {
                document.getElementById('stockProductId').value = product.id;
                document.getElementById('stockProductName').value = product.name;
                document.getElementById('stockCurrent').value = product.stock || 0;
                document.getElementById('stockNew').value = product.stock || 0;
                document.getElementById('stockModal').style.display = 'block';
            }
        });
    }
}

function closeStockModal() {
    document.getElementById('stockModal').style.display = 'none';
    document.getElementById('stockForm').reset();
}

// Handle stock form submission (Firebase)
document.getElementById('stockForm').addEventListener('submit', function (e) {
    e.preventDefault();

    const productId = parseInt(document.getElementById('stockProductId').value);
    const newStock = parseInt(document.getElementById('stockNew').value);

    if (typeof updateProductStock === 'function') {
        updateProductStock(productId, newStock).then(() => {
            closeStockModal();
            loadStock();
            loadDashboard();
            showNotification('Stock updated successfully!', 'success');
        }).catch((error) => {
            console.error('Error updating stock:', error);
            showNotification('Error updating stock', 'error');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
});

// Settings (Firestore)
function updateShippingFeeAdmin() {
    const fee = parseInt(document.getElementById('shippingFee').value);
    if (fee && fee >= 0) {
        // Use the function from database.js which handles Firestore
        if (typeof window.updateShippingFee === 'function') {
            window.updateShippingFee(fee).then(() => {
                showNotification('Shipping fee updated successfully!', 'success');
            }).catch((error) => {
                console.error('Error updating shipping fee:', error);
                showNotification('Error updating shipping fee', 'error');
            });
        } else {
            showNotification('Firestore functions not available', 'error');
        }
    } else {
        showNotification('Please enter a valid shipping fee!', 'error');
    }
}

// Export JSON (existing function)
function exportData() {
    if (typeof loadProductsFromFirebase === 'function' && typeof loadOrdersFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            loadOrdersFromFirebase((orders) => {
                const handleUsersAndSettings = (users) => {
                    const finalUsers = Array.isArray(users) ? users : [];

                    const hasPaymentInfo = (order) => {
                        if (!order) return false;
                        const hasPaymentSent = order.paymentSent === true;
                        const hasTransactionId = order.transactionId && order.transactionId.trim() !== '';
                        const isNotCOD = order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD';
                        return hasPaymentSent || hasTransactionId || isNotCOD;
                    };

                    const buildAndExport = (paymentSettings, shippingFee) => {
                        const paymentOrders = Array.isArray(orders) ? orders.filter(hasPaymentInfo) : [];

                        const data = {
                            products: products,
                            orders: orders,
                            payments: paymentOrders,
                            users: finalUsers,
                            settings: {
                                payment: paymentSettings || null,
                                shippingFee: typeof shippingFee === 'number' ? shippingFee : null
                            },
                            exportDate: new Date().toISOString()
                        };

                        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `zavian-data-${Date.now()}.json`;
                        a.click();
                        URL.revokeObjectURL(url);

                        showNotification('Data exported successfully!', 'success');
                    };

                    const loadShippingAndExport = (paymentSettings) => {
                        if (typeof getShippingFee === 'function') {
                            getShippingFee((fee) => {
                                buildAndExport(paymentSettings, fee);
                            });
                        } else {
                            buildAndExport(paymentSettings, null);
                        }
                    };

                    if (typeof loadPaymentSettings === 'function') {
                        loadPaymentSettings((paymentSettings) => {
                            loadShippingAndExport(paymentSettings || null);
                        });
                    } else {
                        loadShippingAndExport(null);
                    }
                };

                if (typeof loadUsersFromFirebase === 'function') {
                    loadUsersFromFirebase((users) => {
                        handleUsersAndSettings(users || []);
                    });
                } else {
                    handleUsersAndSettings([]);
                }
            });
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Users to CSV
function exportUsersCSV() {
    if (typeof loadUsersFromFirebase === 'function') {
        loadUsersFromFirebase((users) => {
            const allUsers = Array.isArray(users) ? users : [];
            if (allUsers.length === 0) {
                showNotification('No users to export', 'info');
                return;
            }

            const csvData = allUsers.map(user => {
                let createdAt = 'N/A';
                const created = user.createdAt;
                if (created) {
                    if (typeof created.toDate === 'function') {
                        createdAt = created.toDate().toLocaleString();
                    } else {
                        const d = new Date(created);
                        if (!isNaN(d.getTime())) {
                            createdAt = d.toLocaleString();
                        }
                    }
                }

                return {
                    'User ID': user.uid || user.id || 'N/A',
                    'Name': user.name || user.displayName || 'N/A',
                    'Email': user.email || 'N/A',
                    'Phone': user.phone || 'N/A',
                    'Address': user.address || 'N/A',
                    'Created At': createdAt
                };
            });

            const headers = ['User ID', 'Name', 'Email', 'Phone', 'Address', 'Created At'];
            const csv = arrayToCSV(csvData, headers);

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `zavian-users-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);

            showNotification('Users exported to CSV successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Payments (orders with payment info) to CSV
function exportPaymentsCSV() {
    if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            const allOrders = Array.isArray(orders) ? orders : [];

            const hasPaymentInfo = (order) => {
                if (!order) return false;
                const hasPaymentSent = order.paymentSent === true;
                const hasTransactionId = order.transactionId && order.transactionId.trim() !== '';
                const isNotCOD = order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD';
                return hasPaymentSent || hasTransactionId || isNotCOD;
            };

            const paymentOrders = allOrders.filter(hasPaymentInfo);

            if (paymentOrders.length === 0) {
                showNotification('No payment records to export', 'info');
                return;
            }

            const csvData = paymentOrders.map(order => {
                const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';

                return {
                    'Order ID': order.id || 'N/A',
                    'Date': orderDate,
                    'Customer Name': order.customer?.name || 'N/A',
                    'Email': order.customer?.email || 'N/A',
                    'Payment Method': order.paymentMethod || 'N/A',
                    'Transaction ID': order.transactionId || 'N/A',
                    'Products Total': `$${(order.productsTotal || 0).toLocaleString()}`,
                    'Shipping': `$${(order.shipping || 0).toLocaleString()}`,
                    'Total': `$${(order.total || 0).toLocaleString()}`,
                    'Status': order.status || 'pending'
                };
            });

            const headers = ['Order ID', 'Date', 'Customer Name', 'Email', 'Payment Method', 'Transaction ID', 'Products Total', 'Shipping', 'Total', 'Status'];
            const csv = arrayToCSV(csvData, headers);

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `zavian-payments-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);

            showNotification('Payments exported to CSV successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// ============================================
// CSV EXPORT FUNCTIONS
// ============================================

// Convert array to CSV
function arrayToCSV(data, headers) {
    const csvRows = [];

    // Add headers
    if (headers && headers.length > 0) {
        csvRows.push(headers.join(','));
    }

    // Add data rows
    data.forEach(row => {
        const values = headers.map(header => {
            const value = row[header] || '';
            // Escape commas and quotes in values
            if (typeof value === 'string' && (value.includes(',') || value.includes('"') || value.includes('\n'))) {
                return `"${value.replace(/"/g, '""')}"`;
            }
            return value;
        });
        csvRows.push(values.join(','));
    });

    return csvRows.join('\n');
}

// Export Orders to CSV
function exportOrdersCSV() {
    if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            if (orders.length === 0) {
                showNotification('No orders to export', 'info');
                return;
            }

            const csvData = orders.map(order => {
                const items = (order.items || []).map(item => `${item.name} x${item.quantity}`).join('; ');
                const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';

                return {
                    'Order ID': order.id || 'N/A',
                    'Date': orderDate,
                    'Customer Name': order.customer?.name || 'N/A',
                    'Email': order.customer?.email || 'N/A',
                    'Phone': order.customer?.phone || 'N/A',
                    'Address': order.customer?.address || 'N/A',
                    'Items': items,
                    'Products Total': `$${(order.productsTotal || 0).toLocaleString()}`,
                    'Shipping': `$${(order.shipping || 0).toLocaleString()}`,
                    'Total': `$${(order.total || 0).toLocaleString()}`,
                    'Payment Method': order.paymentMethod || 'N/A',
                    'Transaction ID': order.transactionId || 'N/A',
                    'Status': order.status || 'pending'
                };
            });

            const headers = ['Order ID', 'Date', 'Customer Name', 'Email', 'Phone', 'Address', 'Items', 'Products Total', 'Shipping', 'Total', 'Payment Method', 'Transaction ID', 'Status'];
            const csv = arrayToCSV(csvData, headers);

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `zavian-orders-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);

            showNotification('Orders exported to CSV successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Products to CSV
function exportProductsCSV() {
    if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            if (products.length === 0) {
                showNotification('No products to export', 'info');
                return;
            }

            const csvData = products.map(product => {
                const sizes = product.sizes ? Object.entries(product.sizes).map(([key, value]) => `${key}: ${value}`).join('; ') : 'N/A';

                return {
                    'ID': product.id || 'N/A',
                    'Name': product.name || 'N/A',
                    'Price': `$${(product.price || 0).toLocaleString()}`,
                    'Stock': product.stock || 0,
                    'Color': product.color || 'N/A',
                    'Sizes': sizes,
                    'Image': product.image || 'N/A'
                };
            });

            const headers = ['ID', 'Name', 'Price', 'Stock', 'Color', 'Sizes', 'Image'];
            const csv = arrayToCSV(csvData, headers);

            const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `zavian-products-${Date.now()}.csv`;
            a.click();
            URL.revokeObjectURL(url);

            showNotification('Products exported to CSV successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export All Data to CSV (orders, products, users, payments)
function exportAllCSV() {
    // Use existing individual exporters so each type has its own file
    try {
        exportOrdersCSV();
        setTimeout(() => {
            exportProductsCSV();
        }, 400);
        setTimeout(() => {
            if (typeof exportUsersCSV === 'function') {
                exportUsersCSV();
            }
        }, 800);
        setTimeout(() => {
            if (typeof exportPaymentsCSV === 'function') {
                exportPaymentsCSV();
            }
        }, 1200);
        showNotification('All data export (CSV) started. Check your downloads.', 'success');
    } catch (e) {
        console.error('Error exporting all data to CSV:', e);
        showNotification('Error exporting all data to CSV', 'error');
    }
}

// ============================================
// PDF EXPORT FUNCTIONS
// ============================================

// Export Orders to PDF
function exportOrdersPDF() {
    if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            if (orders.length === 0) {
                showNotification('No orders to export', 'info');
                return;
            }

            if (typeof window.jspdf === 'undefined') {
                showNotification('PDF library not loaded. Please refresh the page.', 'error');
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            // Title
            doc.setFontSize(18);
            doc.text('Zavian - Orders Report', 14, 20);

            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            doc.text(`Total Orders: ${orders.length}`, 14, 35);

            // Prepare table data
            const tableData = orders.map(order => {
                const items = (order.items || []).map(item => `${item.name} x${item.quantity}`).join(', ');
                const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';

                return [
                    String(order.id || 'N/A').substring(0, 10),
                    orderDate,
                    (order.customer?.name || 'N/A').substring(0, 20),
                    `$${(order.total || 0).toLocaleString()}`,
                    order.status || 'pending',
                    items.substring(0, 30)
                ];
            });

            // Add table
            doc.autoTable({
                head: [['Order ID', 'Date', 'Customer', 'Total', 'Status', 'Items']],
                body: tableData,
                startY: 40,
                styles: { fontSize: 8 },
                headStyles: { fillColor: [52, 152, 219] },
                margin: { top: 40 }
            });

            // Save PDF
            doc.save(`zavian-orders-${Date.now()}.pdf`);
            showNotification('Orders exported to PDF successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Products to PDF
function exportProductsPDF() {
    if (typeof loadProductsFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            if (products.length === 0) {
                showNotification('No products to export', 'info');
                return;
            }

            if (typeof window.jspdf === 'undefined') {
                showNotification('PDF library not loaded. Please refresh the page.', 'error');
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            // Title
            doc.setFontSize(18);
            doc.text('Zavian - Products Catalog', 14, 20);

            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            doc.text(`Total Products: ${products.length}`, 14, 35);

            // Prepare table data
            const tableData = products.map(product => [
                product.id || 'N/A',
                (product.name || 'N/A').substring(0, 25),
                `$${(product.price || 0).toLocaleString()}`,
                product.stock || 0,
                product.color || 'N/A'
            ]);

            // Add table
            doc.autoTable({
                head: [['ID', 'Name', 'Price', 'Stock', 'Color']],
                body: tableData,
                startY: 40,
                styles: { fontSize: 8 },
                headStyles: { fillColor: [52, 152, 219] },
                margin: { top: 40 }
            });

            // Save PDF
            doc.save(`zavian-products-${Date.now()}.pdf`);
            showNotification('Products exported to PDF successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Users to PDF
function exportUsersPDF() {
    if (typeof loadUsersFromFirebase === 'function') {
        loadUsersFromFirebase((users) => {
            const allUsers = Array.isArray(users) ? users : [];
            if (allUsers.length === 0) {
                showNotification('No users to export', 'info');
                return;
            }

            if (typeof window.jspdf === 'undefined') {
                showNotification('PDF library not loaded. Please refresh the page.', 'error');
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.text('Zavian - Users Report', 14, 20);
            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            doc.text(`Total Users: ${allUsers.length}`, 14, 35);

            const tableData = allUsers.map(user => {
                let createdAt = 'N/A';
                const created = user.createdAt;
                if (created) {
                    if (typeof created.toDate === 'function') {
                        createdAt = created.toDate().toLocaleString();
                    } else {
                        const d = new Date(created);
                        if (!isNaN(d.getTime())) {
                            createdAt = d.toLocaleString();
                        }
                    }
                }

                return [
                    (user.uid || user.id || 'N/A').substring(0, 18),
                    (user.name || user.displayName || 'N/A').substring(0, 20),
                    (user.email || 'N/A').substring(0, 25),
                    createdAt
                ];
            });

            doc.autoTable({
                head: [['User ID', 'Name', 'Email', 'Created At']],
                body: tableData,
                startY: 40,
                styles: { fontSize: 8 },
                headStyles: { fillColor: [52, 152, 219] },
                margin: { top: 40 }
            });

            doc.save(`zavian-users-${Date.now()}.pdf`);
            showNotification('Users exported to PDF successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export Payments to PDF
function exportPaymentsPDF() {
    if (typeof loadOrdersFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            const allOrders = Array.isArray(orders) ? orders : [];

            const hasPaymentInfo = (order) => {
                if (!order) return false;
                const hasPaymentSent = order.paymentSent === true;
                const hasTransactionId = order.transactionId && order.transactionId.trim() !== '';
                const isNotCOD = order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD';
                return hasPaymentSent || hasTransactionId || isNotCOD;
            };

            const paymentOrders = allOrders.filter(hasPaymentInfo);

            if (paymentOrders.length === 0) {
                showNotification('No payment records to export', 'info');
                return;
            }

            if (typeof window.jspdf === 'undefined') {
                showNotification('PDF library not loaded. Please refresh the page.', 'error');
                return;
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.text('Zavian - Payments Report', 14, 20);
            doc.setFontSize(10);
            doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 30);
            doc.text(`Total Payment Records: ${paymentOrders.length}`, 14, 35);

            const tableData = paymentOrders.map(order => {
                const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';

                return [
                    String(order.id || 'N/A').substring(0, 10),
                    orderDate,
                    (order.customer?.name || 'N/A').substring(0, 20),
                    order.paymentMethod || 'N/A',
                    (order.total || 0).toLocaleString(),
                    order.status || 'pending'
                ];
            });

            doc.autoTable({
                head: [['Order ID', 'Date', 'Customer', 'Method', 'Total', 'Status']],
                body: tableData,
                startY: 40,
                styles: { fontSize: 8 },
                headStyles: { fillColor: [52, 152, 219] },
                margin: { top: 40 }
            });

            doc.save(`zavian-payments-${Date.now()}.pdf`);
            showNotification('Payments exported to PDF successfully!', 'success');
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

// Export All Data to PDF (orders, products, payments, users)
function exportAllPDF() {
    if (typeof loadProductsFromFirebase === 'function' && typeof loadOrdersFromFirebase === 'function') {
        loadProductsFromFirebase((products) => {
            loadOrdersFromFirebase((orders) => {
                const buildAndExport = (users) => {
                    const allUsers = Array.isArray(users) ? users : [];

                    const hasPaymentInfo = (order) => {
                        if (!order) return false;
                        const hasPaymentSent = order.paymentSent === true;
                        const hasTransactionId = order.transactionId && order.transactionId.trim() !== '';
                        const isNotCOD = order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD';
                        return hasPaymentSent || hasTransactionId || isNotCOD;
                    };

                    const paymentOrders = Array.isArray(orders) ? orders.filter(hasPaymentInfo) : [];

                    if (typeof window.jspdf === 'undefined') {
                        showNotification('PDF library not loaded. Please refresh the page.', 'error');
                        return;
                    }

                    const { jsPDF } = window.jspdf;
                    const doc = new jsPDF();

                    // Title Page
                    doc.setFontSize(20);
                    doc.text('Zavian', 105, 50, { align: 'center' });
                    doc.setFontSize(16);
                    doc.text('Complete Data Export', 105, 65, { align: 'center' });
                    doc.setFontSize(12);
                    doc.text(`Generated: ${new Date().toLocaleString()}`, 105, 80, { align: 'center' });

                    // Orders Page
                    doc.addPage();
                    doc.setFontSize(18);
                    doc.text('Orders Report', 14, 20);
                    doc.setFontSize(10);
                    doc.text(`Total Orders: ${orders.length}`, 14, 30);

                    if (orders.length > 0) {
                        const ordersTable = orders.map(order => {
                            const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';
                            return [
                                String(order.id || 'N/A').substring(0, 10),
                                orderDate,
                                (order.customer?.name || 'N/A').substring(0, 20),
                                `$${(order.total || 0).toLocaleString()}`,
                                order.status || 'pending'
                            ];
                        });

                        doc.autoTable({
                            head: [['Order ID', 'Date', 'Customer', 'Total', 'Status']],
                            body: ordersTable,
                            startY: 35,
                            styles: { fontSize: 8 },
                            headStyles: { fillColor: [52, 152, 219] }
                        });
                    }

                    // Products Page
                    doc.addPage();
                    doc.setFontSize(18);
                    doc.text('Products Catalog', 14, 20);
                    doc.setFontSize(10);
                    doc.text(`Total Products: ${products.length}`, 14, 30);

                    if (products.length > 0) {
                        const productsTable = products.map(product => [
                            product.id || 'N/A',
                            (product.name || 'N/A').substring(0, 25),
                            `$${(product.price || 0).toLocaleString()}`,
                            product.stock || 0,
                            product.color || 'N/A'
                        ]);

                        doc.autoTable({
                            head: [['ID', 'Name', 'Price', 'Stock', 'Color']],
                            body: productsTable,
                            startY: 35,
                            styles: { fontSize: 8 },
                            headStyles: { fillColor: [52, 152, 219] }
                        });
                    }

                    // Payments Page
                    doc.addPage();
                    doc.setFontSize(18);
                    doc.text('Payments Report', 14, 20);
                    doc.setFontSize(10);
                    doc.text(`Total Payment Records: ${paymentOrders.length}`, 14, 30);

                    if (paymentOrders.length > 0) {
                        const paymentsTable = paymentOrders.map(order => {
                            const orderDate = order.date ? new Date(order.date).toLocaleDateString() : 'N/A';
                            return [
                                String(order.id || 'N/A').substring(0, 10),
                                orderDate,
                                (order.customer?.name || 'N/A').substring(0, 20),
                                order.paymentMethod || 'N/A',
                                (order.total || 0).toLocaleString(),
                                order.status || 'pending'
                            ];
                        });

                        doc.autoTable({
                            head: [['Order ID', 'Date', 'Customer', 'Method', 'Total', 'Status']],
                            body: paymentsTable,
                            startY: 35,
                            styles: { fontSize: 8 },
                            headStyles: { fillColor: [52, 152, 219] }
                        });
                    }

                    // Users Page
                    doc.addPage();
                    doc.setFontSize(18);
                    doc.text('Users Report', 14, 20);
                    doc.setFontSize(10);
                    doc.text(`Total Users: ${allUsers.length}`, 14, 30);

                    if (allUsers.length > 0) {
                        const usersTable = allUsers.map(user => {
                            let createdAt = 'N/A';
                            const created = user.createdAt;
                            if (created) {
                                if (typeof created.toDate === 'function') {
                                    createdAt = created.toDate().toLocaleString();
                                } else {
                                    const d = new Date(created);
                                    if (!isNaN(d.getTime())) {
                                        createdAt = d.toLocaleString();
                                    }
                                }
                            }

                            return [
                                (user.uid || user.id || 'N/A').substring(0, 18),
                                (user.name || user.displayName || 'N/A').substring(0, 20),
                                (user.email || 'N/A').substring(0, 25),
                                createdAt
                            ];
                        });

                        doc.autoTable({
                            head: [['User ID', 'Name', 'Email', 'Created At']],
                            body: usersTable,
                            startY: 35,
                            styles: { fontSize: 8 },
                            headStyles: { fillColor: [52, 152, 219] }
                        });
                    }

                    // Save PDF
                    doc.save(`zavian-complete-export-${Date.now()}.pdf`);
                    showNotification('All data exported to PDF successfully!', 'success');
                };

                if (typeof loadUsersFromFirebase === 'function') {
                    loadUsersFromFirebase((users) => {
                        buildAndExport(users || []);
                    });
                } else {
                    buildAndExport([]);
                }
            });
        });
    } else {
        showNotification('Firebase not available', 'error');
    }
}

function clearAllData() {
    if (confirm('WARNING: This will delete ALL orders, user orders, and reset products to default. Are you sure?')) {
        if (confirm('This action cannot be undone. Are you absolutely sure?')) {
            if (typeof window.db !== 'undefined') {
                console.log('🔄 Starting data reset...');

                // Delete all orders from main orders collection
                window.db.collection('orders').get()
                    .then((ordersSnapshot) => {
                        if (ordersSnapshot.empty) {
                            console.log('No orders to delete');
                            return Promise.resolve();
                        }

                        console.log(`Deleting ${ordersSnapshot.size} orders...`);
                        const batch = window.db.batch();
                        let batchCount = 0;
                        const batches = [batch];

                        ordersSnapshot.forEach((doc) => {
                            if (batchCount >= 500) { // Firestore batch limit is 500
                                batchCount = 0;
                                batches.push(window.db.batch());
                            }
                            batches[batches.length - 1].delete(doc.ref);
                            batchCount++;
                        });

                        // Commit all batches
                        return Promise.all(batches.map(b => b.commit()));
                    })
                    .then(() => {
                        console.log('✅ Orders deleted');
                        // Try to delete userOrders - this may fail due to security rules
                        return window.db.collection('userOrders').get()
                            .then((userOrdersSnapshot) => {
                                if (userOrdersSnapshot.empty) {
                                    console.log('No userOrders to delete');
                                    return Promise.resolve();
                                }

                                console.log(`Deleting userOrders for ${userOrdersSnapshot.size} users...`);
                                const deletePromises = [];

                                userOrdersSnapshot.forEach((userDoc) => {
                                    // Delete all orders for each user
                                    const userOrdersPromise = userDoc.ref.collection('orders').get()
                                        .then((ordersSnapshot) => {
                                            if (ordersSnapshot.empty) {
                                                return Promise.resolve();
                                            }

                                            const batch = window.db.batch();
                                            ordersSnapshot.forEach((orderDoc) => {
                                                batch.delete(orderDoc.ref);
                                            });
                                            return batch.commit();
                                        })
                                        .catch((error) => {
                                            // Silently continue if permission denied
                                            console.warn('Could not delete userOrders for user:', userDoc.id);
                                            return Promise.resolve();
                                        });
                                    deletePromises.push(userOrdersPromise);
                                });

                                return Promise.allSettled(deletePromises);
                            })
                            .catch((error) => {
                                // Silently continue if permission denied
                                console.warn('Could not access userOrders collection:', error.message);
                                return Promise.resolve();
                            });
                    })
                    .then(() => {
                        console.log('✅ UserOrders deleted (or skipped)');
                        // Reset products to default
                        const defaultProducts = [
                            {
                                id: 1,
                                name: "Elegant White Blouse",
                                price: 2999,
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
                                price: 3299,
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
                                price: 3199,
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
                                price: 3399,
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
                                price: 3099,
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
                                price: 2899,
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

                        // Save default products using batch
                        const productBatch = window.db.batch();
                        defaultProducts.forEach(product => {
                            const productRef = window.db.collection('products').doc(String(product.id));
                            productBatch.set(productRef, product);
                        });

                        return productBatch.commit();
                    })
                    .then(() => {
                        console.log('✅ Products reset to default');
                        loadProducts();
                        loadOrders();
                        loadStock();
                        loadDashboard();
                        showNotification('All data cleared and reset to default!', 'success');
                    })
                    .catch((error) => {
                        console.error('❌ Error during data reset:', error);
                        console.error('Error code:', error.code);
                        console.error('Error message:', error.message);

                        if (error.code === 'permission-denied') {
                            showNotification('Permission denied. Check Firestore security rules allow admin to write.', 'error');
                        } else {
                            showNotification('Error resetting data: ' + error.message, 'error');
                        }
                    });
            } else {
                showNotification('Firestore not available', 'error');
            }
        }
    }
}

// Data Management Functions - Now using Firebase
// These functions are replaced by Firebase functions in database.js

// Utility Functions
function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existing = document.querySelector('.admin-notification');
    if (existing) existing.remove();

    const notification = document.createElement('div');
    notification.className = `admin-notification ${type}`;
    notification.textContent = message;
    document.body.appendChild(notification);

    // Play notification sound (optional)
    playNotificationSound();

    // Update browser tab title if order notification
    if (type === 'order') {
        updateTabTitle('🔔 New Order!');
        // Reset title after 5 seconds
        setTimeout(() => {
            updateTabTitle('Admin Panel - Zavian');
        }, 5000);
    }

    setTimeout(() => {
        notification.style.opacity = '0';
        setTimeout(() => notification.remove(), 300);
    }, type === 'order' ? 5000 : 3000); // Show for 5 seconds for order notifications
}

// Play notification sound
function playNotificationSound() {
    try {
        // Create a simple beep sound using Web Audio API
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.value = 800; // Frequency in Hz
        oscillator.type = 'sine';

        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);

        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.2);
    } catch (error) {
        // Silently fail if audio context is not available
        console.log('Audio notification not available');
    }
}

// Update browser tab title
function updateTabTitle(title) {
    document.title = title;
}

// Start listening for new orders
function startOrderNotifications() {
    if (typeof listenToNewOrders === 'function') {
        // Track orders we've already notified about
        const notifiedOrders = new Set();

        // Load existing orders first to avoid notifying about old orders
        if (typeof loadOrdersFromFirebase === 'function') {
            loadOrdersFromFirebase((existingOrders) => {
                existingOrders.forEach(order => {
                    notifiedOrders.add(order.id);
                });

                // Update badge with initial pending count
                const pendingCount = existingOrders.filter(o => o.status === 'pending').length;
                updateOrderBadge(pendingCount);

                // Listen to all order changes (not just new ones) to update badge and UI
                if (typeof listenToOrders === 'function') {
                    listenToOrders((allOrders) => {
                        const pendingCount = allOrders.filter(o => o.status === 'pending').length;
                        updateOrderBadge(pendingCount);

                        // Refresh Orders and Dashboard sections in real-time when status changes
                        const currentSection = document.querySelector('.content-section.active');
                        if (currentSection) {
                            if (currentSection.id === 'orders') {
                                const activeFilterBtn = document.querySelector('.filter-btn.active');
                                const filter = activeFilterBtn ? activeFilterBtn.getAttribute('data-filter') : 'all';
                                loadOrders(filter);
                            } else if (currentSection.id === 'dashboard') {
                                loadDashboard();
                            }
                        }
                    });
                }

                // Now listen for new orders
                listenToNewOrders((newOrder) => {
                    // Only notify if we haven't notified about this order before
                    if (!notifiedOrders.has(newOrder.id)) {
                        notifiedOrders.add(newOrder.id);

                        // Show notification
                        const customerName = newOrder.customer?.name || 'Customer';
                        const orderTotal = newOrder.total || 0;
                        showNotification(
                            `🛒 New Order! ${customerName} - $${orderTotal.toLocaleString()}`,
                            'order'
                        );

                        // Update badge immediately
                        if (typeof loadOrdersFromFirebase === 'function') {
                            loadOrdersFromFirebase((allOrders) => {
                                const pendingCount = allOrders.filter(o => o.status === 'pending').length;
                                updateOrderBadge(pendingCount);
                            });
                        }

                        // Refresh dashboard and orders if on orders page
                        const currentSection = document.querySelector('.content-section.active');
                        if (currentSection && currentSection.id === 'orders') {
                            loadOrders();
                        }
                        if (currentSection && currentSection.id === 'dashboard') {
                            loadDashboard();
                        }
                    }
                });
            });
        }
    } else {
        console.warn('listenToNewOrders function not available');
    }
}

// Close modals when clicking outside
window.addEventListener('click', function (e) {
    const productModal = document.getElementById('productModal');
    const stockModal = document.getElementById('stockModal');

    if (e.target === productModal) {
        closeProductModal();
    }
    if (e.target === stockModal) {
        closeStockModal();
    }
});

// Analytics Functions (Firebase)
function loadAnalytics() {
    const period = document.getElementById('analyticsPeriod')?.value || 'all';

    if (typeof loadOrdersFromFirebase === 'function' && typeof loadProductsFromFirebase === 'function') {
        loadOrdersFromFirebase((orders) => {
            loadProductsFromFirebase((products) => {
                renderAnalytics(orders, products, period);
            });
        });
    } else {
        console.error('Firebase functions not available');
    }
}

function renderAnalytics(orders, products, period) {

    // Filter orders by period
    const filteredOrders = filterOrdersByPeriod(orders || [], period);
    const completedOrders = filteredOrders.filter(o => o.status === 'completed');

    // Revenue Overview
    const totalRevenue = completedOrders.reduce((sum, o) => sum + o.total, 0);
    const avgOrderValue = completedOrders.length > 0 ? totalRevenue / completedOrders.length : 0;
    const totalItemsSold = completedOrders.reduce((sum, o) => {
        return sum + o.items.reduce((itemSum, item) => itemSum + item.quantity, 0);
    }, 0);

    document.getElementById('analyticsTotalRevenue').textContent = `$${totalRevenue.toLocaleString()}`;
    document.getElementById('analyticsCompletedOrders').textContent = completedOrders.length;
    document.getElementById('analyticsAvgOrder').textContent = `$${Math.round(avgOrderValue).toLocaleString()}`;
    document.getElementById('analyticsItemsSold').textContent = totalItemsSold;

    // Payment Methods Chart
    renderPaymentMethodsChart(completedOrders);

    // Order Status Chart
    renderOrderStatusChart(filteredOrders);

    // Best Selling Products
    renderBestSellingProducts(completedOrders, products);

    // Sales Trend
    renderSalesTrend(completedOrders);

    // Customer Analytics
    renderCustomerAnalytics(filteredOrders);

    // Daily Revenue
    renderDailyRevenue(completedOrders);
}

function filterOrdersByPeriod(orders, period) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (period) {
        case 'today':
            return orders.filter(o => {
                const orderDate = new Date(o.date);
                return orderDate >= today;
            });
        case 'week':
            const weekAgo = new Date(today);
            weekAgo.setDate(weekAgo.getDate() - 7);
            return orders.filter(o => new Date(o.date) >= weekAgo);
        case 'month':
            const monthAgo = new Date(today);
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            return orders.filter(o => new Date(o.date) >= monthAgo);
        case 'year':
            const yearAgo = new Date(today);
            yearAgo.setFullYear(yearAgo.getFullYear() - 1);
            return orders.filter(o => new Date(o.date) >= yearAgo);
        default:
            return orders;
    }
}

function renderPaymentMethodsChart(orders) {
    const paymentMethods = {};
    orders.forEach(order => {
        paymentMethods[order.paymentMethod] = (paymentMethods[order.paymentMethod] || 0) + 1;
    });

    const container = document.getElementById('paymentMethodsChart');
    if (Object.keys(paymentMethods).length === 0) {
        container.innerHTML = '<p class="empty-message">No payment data available</p>';
        return;
    }

    const total = Object.values(paymentMethods).reduce((sum, val) => sum + val, 0);
    const colors = ['#3498db', '#27ae60', '#e74c3c', '#f39c12'];
    let colorIndex = 0;

    container.innerHTML = Object.entries(paymentMethods)
        .map(([method, count]) => {
            const percentage = ((count / total) * 100).toFixed(1);
            const color = colors[colorIndex++ % colors.length];
            return `
                <div class="chart-item">
                    <div class="chart-label">
                        <span class="chart-color" style="background: ${color}"></span>
                        <span>${method}</span>
                    </div>
                    <div class="chart-bar-container">
                        <div class="chart-bar" style="width: ${percentage}%; background: ${color}"></div>
                        <span class="chart-value">${count} (${percentage}%)</span>
                    </div>
                </div>
            `;
        }).join('');
}

function renderOrderStatusChart(orders) {
    const statusCount = {};
    orders.forEach(order => {
        statusCount[order.status] = (statusCount[order.status] || 0) + 1;
    });

    const container = document.getElementById('orderStatusChart');
    if (Object.keys(statusCount).length === 0) {
        container.innerHTML = '<p class="empty-message">No order data available</p>';
        return;
    }

    const total = Object.values(statusCount).reduce((sum, val) => sum + val, 0);
    const statusColors = {
        'pending': '#f39c12',
        'completed': '#27ae60',
        'cancelled': '#e74c3c'
    };

    container.innerHTML = Object.entries(statusCount)
        .map(([status, count]) => {
            const percentage = ((count / total) * 100).toFixed(1);
            const color = statusColors[status] || '#95a5a6';
            return `
                <div class="chart-item">
                    <div class="chart-label">
                        <span class="chart-color" style="background: ${color}"></span>
                        <span>${status.charAt(0).toUpperCase() + status.slice(1)}</span>
                    </div>
                    <div class="chart-bar-container">
                        <div class="chart-bar" style="width: ${percentage}%; background: ${color}"></div>
                        <span class="chart-value">${count} (${percentage}%)</span>
                    </div>
                </div>
            `;
        }).join('');
}

function renderBestSellingProducts(orders, products) {
    const productSales = {};

    (orders || []).forEach(order => {
        if (order.status === 'completed') {
            (order.items || []).forEach(item => {
                if (!productSales[item.id]) {
                    productSales[item.id] = {
                        name: item.name,
                        quantity: 0,
                        revenue: 0
                    };
                }
                productSales[item.id].quantity += item.quantity || 0;
                productSales[item.id].revenue += (item.price || 0) * (item.quantity || 0);
            });
        }
    });

    const container = document.getElementById('bestSellingProducts');
    if (Object.keys(productSales).length === 0) {
        container.innerHTML = '<p class="empty-message">No sales data available</p>';
        return;
    }

    const sortedProducts = Object.entries(productSales)
        .sort((a, b) => b[1].quantity - a[1].quantity)
        .slice(0, 10);

    const maxQuantity = Math.max(...sortedProducts.map(p => p[1].quantity));

    container.innerHTML = sortedProducts.map(([id, data], index) => {
        const percentage = maxQuantity > 0 ? (data.quantity / maxQuantity) * 100 : 0;
        return `
            <div class="product-sale-item">
                <div class="product-sale-rank">#${index + 1}</div>
                <div class="product-sale-info">
                    <div class="product-sale-name">${data.name}</div>
                    <div class="product-sale-details">
                        <span>Sold: ${data.quantity} units</span>
                        <span>Revenue: $${data.revenue.toLocaleString()}</span>
                    </div>
                    <div class="product-sale-bar">
                        <div class="product-sale-bar-fill" style="width: ${percentage}%"></div>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

function renderSalesTrend(orders) {
    // Group orders by month
    const monthlySales = {};
    orders.forEach(order => {
        const date = new Date(order.date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        if (!monthlySales[monthKey]) {
            monthlySales[monthKey] = 0;
        }
        monthlySales[monthKey] += order.total;
    });

    const container = document.getElementById('salesTrendChart');
    if (Object.keys(monthlySales).length === 0) {
        container.innerHTML = '<p class="empty-message">No sales trend data available</p>';
        return;
    }

    const sortedMonths = Object.keys(monthlySales).sort();
    const maxRevenue = Math.max(...Object.values(monthlySales));

    container.innerHTML = `
        <div class="trend-chart-container">
            ${sortedMonths.map(month => {
        const revenue = monthlySales[month];
        const percentage = maxRevenue > 0 ? (revenue / maxRevenue) * 100 : 0;
        const monthName = new Date(month + '-01').toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        return `
                    <div class="trend-item">
                        <div class="trend-label">${monthName}</div>
                        <div class="trend-bar-container">
                            <div class="trend-bar" style="height: ${percentage}%"></div>
                        </div>
                        <div class="trend-value">$${revenue.toLocaleString()}</div>
                    </div>
                `;
    }).join('')}
        </div>
    `;
}

function renderCustomerAnalytics(orders) {
    const customers = new Set();
    const customerOrders = {};
    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    orders.forEach(order => {
        const customerKey = order.customer.email || order.customer.phone;
        customers.add(customerKey);

        if (!customerOrders[customerKey]) {
            customerOrders[customerKey] = [];
        }
        customerOrders[customerKey].push(order);
    });

    const newCustomers = Array.from(customers).filter(key => {
        const firstOrder = customerOrders[key][0];
        return new Date(firstOrder.date) >= thirtyDaysAgo;
    }).length;

    const repeatCustomers = Array.from(customers).filter(key => customerOrders[key].length > 1).length;

    document.getElementById('totalCustomers').textContent = customers.size;
    document.getElementById('newCustomers').textContent = newCustomers;
    document.getElementById('repeatCustomers').textContent = repeatCustomers;
}

function renderDailyRevenue(orders) {
    // Get last 7 days
    const dailyRevenue = {};
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
        const date = new Date(now);
        date.setDate(date.getDate() - i);
        const dateKey = date.toISOString().split('T')[0];
        dailyRevenue[dateKey] = 0;
    }

    orders.forEach(order => {
        const orderDate = new Date(order.date).toISOString().split('T')[0];
        if (dailyRevenue.hasOwnProperty(orderDate)) {
            dailyRevenue[orderDate] += order.total;
        }
    });

    const container = document.getElementById('dailyRevenueChart');
    const maxRevenue = Math.max(...Object.values(dailyRevenue), 1);

    container.innerHTML = `
        <div class="trend-chart-container">
            ${Object.entries(dailyRevenue).map(([date, revenue]) => {
        const percentage = maxRevenue > 0 ? (revenue / maxRevenue) * 100 : 0;
        const dateObj = new Date(date);
        const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
        const dayNum = dateObj.getDate();
        return `
                    <div class="trend-item">
                        <div class="trend-label">${dayName}<br>${dayNum}</div>
                        <div class="trend-bar-container">
                            <div class="trend-bar" style="height: ${percentage}%"></div>
                        </div>
                        <div class="trend-value">$${revenue.toLocaleString()}</div>
                    </div>
                `;
    }).join('')}
        </div>
    `;
}

// Mobile Menu Toggle
function initMobileMenu() {
    const mobileMenuToggle = document.getElementById('mobileMenuToggle');
    const sidebar = document.getElementById('sidebar');
    const sidebarOverlay = document.getElementById('sidebarOverlay');

    if (mobileMenuToggle && sidebar) {
        // Toggle sidebar
        mobileMenuToggle.addEventListener('click', function () {
            sidebar.classList.toggle('mobile-open');
            if (sidebarOverlay) {
                sidebarOverlay.classList.toggle('active');
            }
        });

        // Close sidebar when clicking overlay
        if (sidebarOverlay) {
            sidebarOverlay.addEventListener('click', function () {
                sidebar.classList.remove('mobile-open');
                sidebarOverlay.classList.remove('active');
            });
        }

        // Close sidebar when clicking nav items on mobile
        const navItems = document.querySelectorAll('.nav-item');
        navItems.forEach(item => {
            item.addEventListener('click', function () {
                if (window.innerWidth <= 768) {
                    sidebar.classList.remove('mobile-open');
                    if (sidebarOverlay) {
                        sidebarOverlay.classList.remove('active');
                    }
                }
            });
        });

        // Close sidebar on window resize if it becomes desktop
        window.addEventListener('resize', function () {
            if (window.innerWidth > 768) {
                sidebar.classList.remove('mobile-open');
                if (sidebarOverlay) {
                    sidebarOverlay.classList.remove('active');
                }
            }
        });
    }
}

// Initialize - ONLY if on admin page
if (isOnAdminPage()) {
    checkAuth();
}

// Initialize mobile menu after DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMobileMenu);
} else {
    initMobileMenu();
}


