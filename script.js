// Product data - Now loaded from Firebase Realtime Database
let products = [];

// Shipping fee - Now loaded from Firebase
let SHIPPING_FEE = 10;

// Load products from Firebase (with real-time updates)
function loadProductsFromFirebase() {
    if (typeof listenToProducts === 'function') {
        listenToProducts((firebaseProducts) => {
            products = firebaseProducts;
            displayProducts();
            // Update cart items and stock if needed based on new product data
            syncCartWithProducts();
            // Update stock for any products in cart
            updateCartUI();
            handleProductDeepLink();
        });
    } else {
        // Fallback if Firebase not loaded yet
        console.warn('Firebase not loaded, using fallback');
        setTimeout(loadProductsFromFirebase, 500);
    }
}

function syncCartWithProducts() {
    if (!cart || cart.length === 0 || !products || products.length === 0) return;

    let cartChanged = false;
    const updatedCart = cart.filter(item => {
        const product = products.find(p => String(p.id) === String(item.id));
        
        if (!product) {
            // Product no longer exists in database, remove from cart
            cartChanged = true;
            return false;
        }

        // If product price changed, update it in cart
        if (item.price !== product.price) {
            item.price = product.price;
            cartChanged = true;
        }

        return true;
    });

    if (cartChanged) {
        cart = updatedCart;
        saveCart();
    }
}

function handleProductDeepLink() {
    const hash = window.location.hash;
    if (!hash || !hash.startsWith('#product=')) return;

    const idPart = decodeURIComponent(hash.substring('#product='.length));
    if (!idPart) return;

    const product = products.find(p => String(p.id) === String(idPart));
    if (!product) return;

    const card = document.getElementById(`product-card-${product.id}`);
    if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    openProductModal(product.id);
}

// Load shipping fee from Firebase (with real-time updates)
function loadShippingFeeFromFirebase() {
    if (typeof listenToShippingFee === 'function') {
        listenToShippingFee((fee) => {
            SHIPPING_FEE = fee;
            updateCartUI();
            // Patch only the shipping labels in existing cards — no full re-render
            document.querySelectorAll('.shipping-info span').forEach(el => {
                el.textContent = `Shipping: $${SHIPPING_FEE.toLocaleString()}`;
            });
        });
    } else {
        // Fallback if Firebase not loaded yet
        setTimeout(loadShippingFeeFromFirebase, 500);
    }
}

// Load payment settings from Firebase (with real-time updates)
function loadPaymentSettingsFromFirebase() {
    if (typeof loadPaymentSettings === 'function') {
        loadPaymentSettings((paymentData) => {
            if (paymentData) {
                // Update payment method name
                const methodNameEl = document.getElementById('paymentMethodName');
                if (methodNameEl) {
                    methodNameEl.textContent = paymentData.method || 'Zelle';
                }

                // Update account number
                const accountNumberEl = document.getElementById('paymentAccountNumber');
                if (accountNumberEl) {
                    accountNumberEl.textContent = paymentData.accountNumber || '732-789-7999';
                }

                // Update instructions
                const instructionsEl = document.getElementById('paymentInstructions');
                if (instructionsEl) {
                    instructionsEl.textContent = paymentData.instructions || 'Send payment to the above Zelle US account and click verify for confirmation.';
                }

            }
        });
    } else {
        // Fallback if Firebase not loaded yet
        setTimeout(loadPaymentSettingsFromFirebase, 500);
    }
}

// Function to get hue rotation for different colors
function getHueRotation(color) {
    const colorMap = {
        '#000000': '0deg',      // Black - no rotation
        '#808080': '0deg',      // Gray - no rotation  
        '#000080': '240deg',    // Navy Blue
        '#800000': '340deg',    // Maroon
        '#228B22': '120deg',    // Forest Green
        '#FFFFFF': '0deg'       // White - no rotation
    };
    return colorMap[color] || '0deg';
}

// Shopping cart (stays in localStorage - user-specific, doesn't need Firebase)
let cart = JSON.parse(localStorage.getItem('zavianCart')) || [];

// Throttling for WhatsApp functions
let lastWhatsAppCall = 0;
const WHATSAPP_THROTTLE_TIME = 2000; // 2 seconds

// Flag to prevent window click handler from closing nayapay modal
// when it is being opened by verifyPayment()
let isOpeningNayapayModal = false;

// Current authenticated user
let currentUser = null;

// Track last login time to prevent sync from interfering
let lastLoginTime = 0;

// Cache admin role per session so we never run 5 Firestore reads more than once
// Values: null = not checked yet, true = is admin, false = is not admin
let adminRoleCache = null;

/**
 * Cached wrapper around checkAdminRole.
 * Calls checkAdminRole only once per session; returns cached result instantly after.
 * Cache is cleared on logout so the next login re-checks correctly.
 */
function checkAdminRoleCached(uid, callback) {
    if (adminRoleCache !== null) {
        // Already know the answer — return immediately, zero Firestore reads
        callback(adminRoleCache);
        return;
    }
    if (typeof checkAdminRole !== 'function') {
        callback(false);
        return;
    }
    checkAdminRole(uid, (isAdmin) => {
        adminRoleCache = isAdmin; // Cache for the rest of the session
        callback(isAdmin);
    });
}

// User favorites
let userFavorites = [];
let favoritesUnsubscribe = null;

// Current product being shared
let currentShareProduct = null;

// DOM elements
const productsGrid = document.getElementById('productsGrid');
const cartModal = document.getElementById('cartModal');
const cartItems = document.getElementById('cartItems');
const cartTotal = document.getElementById('cartTotal');
const cartCount = document.querySelector('.cart-count');
const contactForm = document.getElementById('contactForm');

// Initialize the website
document.addEventListener('DOMContentLoaded', function () {
    // Wait for Firestore to be ready, then load data
    if (typeof window.db !== 'undefined' && typeof firebase !== 'undefined') {
        loadProductsFromFirebase();
        loadShippingFeeFromFirebase();
        loadPaymentSettingsFromFirebase();
    } else {
        // Retry if Firestore not loaded yet
        setTimeout(() => {
            if (typeof window.db !== 'undefined' && typeof firebase !== 'undefined') {
                loadProductsFromFirebase();
                loadShippingFeeFromFirebase();
                loadPaymentSettingsFromFirebase();
            } else {
                console.error('Firestore not initialized. Please check firebase-config.js');
                // Fallback: show empty state
                if (productsGrid) {
                    productsGrid.innerHTML = '<p style="text-align: center; padding: 2rem; color: #666;">Loading products...</p>';
                }
            }
        }, 1000);
    }

    updateCartUI();
    setupEventListeners();
    initPaymentSection();
});

// Handle URL hash changes (e.g., #product=123)
window.addEventListener('hashchange', handleProductDeepLink);

// Display products
function displayProducts() {
    if (!productsGrid) return;

    productsGrid.innerHTML = '';

    if (!products || products.length === 0) {
        productsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; text-align: center; padding: 4rem 2rem;">
                <i class="fas fa-box-open" style="font-size: 4rem; color: #ccc; margin-bottom: 1rem;"></i>
                <h3 style="color: #666; margin-bottom: 0.5rem;">No Products Available</h3>
                <p style="color: #999; margin-bottom: 1.5rem;">Products are not loaded yet. Please check:</p>
                <div style="text-align: left; max-width: 500px; margin: 0 auto; background: #f5f5f5; padding: 1.5rem; border-radius: 8px;">
                    <p style="margin-bottom: 0.5rem;"><strong>Option 1:</strong> Open browser console (F12) and run:</p>
                    <code style="background: #fff; padding: 0.5rem; border-radius: 4px; display: block; margin-bottom: 1rem; font-size: 0.875rem;">initializeProductsNow()</code>
                    <p style="margin-bottom: 0.5rem;"><strong>Option 2:</strong> Add products via Firebase Console or Admin Panel</p>
                    <p style="margin-bottom: 0.5rem;"><strong>Option 3:</strong> Check security rules allow reading products</p>
                </div>
            </div>
        `;
        return;
    }

    products.forEach(product => {
        createProductCard(product);
    });

    // Update contact form options with loaded products
    updateContactFormProducts();
}

// Update contact form product options dynamically
function updateContactFormProducts() {
    const hoodieSelect = document.getElementById('hoodie');
    if (!hoodieSelect || !products || products.length === 0) return;

    // Clear existing options and set default
    hoodieSelect.innerHTML = '<option value="">Select a product</option>';

    // Add dynamically loaded products
    products.forEach(product => {
        if (product && product.name) {
            const option = document.createElement('option');
            option.value = product.name;
            option.textContent = product.name;
            hoodieSelect.appendChild(option);
        }
    });
}

/**
 * Optimize Cloudinary image URLs for faster delivery.
 * Injects f_auto (WebP/AVIF), q_auto (smart compression), and a width cap.
 * A 3MB raw JPEG becomes ~150-300KB with identical visual quality.
 * Returns the original URL unchanged if it is not a Cloudinary URL.
 */
function optimizeCloudinaryUrl(url, width) {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('res.cloudinary.com')) return url;
    // Already has transformations — don't double-apply
    if (url.includes('/f_auto') || url.includes('f_auto,')) return url;
    // Insert transforms right after /upload/
    const transforms = `f_auto,q_auto:good,w_${width || 800},c_limit/`;
    return url.replace('/upload/', `/upload/${transforms}`);
}

// Create a single product card
function createProductCard(product) {
    const productCard = document.createElement('div');
    productCard.className = 'product-card animate-in'; // Add animate-in immediately so products are visible
    productCard.id = `product-card-${product.id}`;
    productCard.style.cursor = 'pointer';

    // Create size options HTML
    const sizeOptionsHTML = Object.entries(product.sizes)
        .map(([key, value]) => `
            <div class="size-item">
                <span>${key}:</span>
                <span>${value}</span>
            </div>
        `).join('');

    const stockStatus = product.stock > 0 ?
        `<span class="stock-badge in-stock"><i class="fas fa-check-circle"></i><span>In Stock (${product.stock})</span></span>` :
        `<span class="stock-badge out-of-stock"><i class="fas fa-times-circle"></i><span>Out of Stock</span></span>`;

    // Get first image - support both old (image) and new (images array) formats
    const productImages = product.images && Array.isArray(product.images) && product.images.length > 0
        ? product.images
        : (product.image ? [product.image] : ['./images/images.jpg']);
    // Optimize thumbnail — card is small, w_600 is plenty and compresses heavily
    const firstImage = optimizeCloudinaryUrl(productImages[0], 600);
    const imageCount = productImages.length;

    // Check if product is in favorites
    const isFavorite = userFavorites.some(fav => fav.productId === product.id);
    const favoriteClass = isFavorite ? 'active' : '';

    productCard.innerHTML = `
        <div class="product-image" onclick="openProductModal(${product.id})" style="background-image: url('${firstImage}'); filter: hue-rotate(${getHueRotation(product.color)});">
            <div class="product-overlay"></div>
            ${imageCount > 1 ? `<div class="image-count-badge"><i class="fas fa-images"></i><span>${imageCount}</span></div>` : ''}
            <div class="product-actions-top">
                <button class="favorite-btn ${favoriteClass}" id="favorite-btn-${product.id}" onclick="toggleFavorite(${product.id}); event.stopPropagation();" title="${isFavorite ? 'Remove from favorites' : 'Add to favorites'}">
                    <i class="${isFavorite ? 'fas' : 'far'} fa-heart"></i>
                </button>
                <button class="share-btn" onclick="openShareModal(${product.id}); event.stopPropagation();" title="Share product">
                    <i class="fas fa-share-alt"></i>
                </button>
            </div>
        </div>
        <div class="product-info">
            <h3 class="product-name" onclick="openProductModal(${product.id})">${product.name}</h3>
            <p class="product-price">$${product.price.toLocaleString()}</p>
            <p class="shipping-info">
                <i class="fas fa-shipping-fast"></i>
                <span>Shipping: $${SHIPPING_FEE.toLocaleString()}</span>
            </p>
            <div class="stock-info">${stockStatus}</div>
            <button class="view-details-btn" onclick="openProductModal(${product.id}); event.stopPropagation();">
                <i class="fas fa-eye"></i> Click to view details
            </button>
            <button class="add-to-cart" id="add-to-cart-${product.id}" onclick="addToCart(${product.id}); event.stopPropagation();" ${product.stock <= 0 ? 'disabled' : ''}>
                <i class="fas fa-shopping-cart"></i> ${product.stock <= 0 ? 'Out of Stock' : 'Add to Cart'}
            </button>
        </div>
    `;

    // Add click event to entire card
    productCard.addEventListener('click', (e) => {
        // Don't open modal if clicking on buttons
        if (!e.target.closest('.add-to-cart') && !e.target.closest('.view-details-btn') &&
            !e.target.closest('.favorite-btn') && !e.target.closest('.share-btn')) {
            openProductModal(product.id);
        }
    });

    productsGrid.appendChild(productCard);
}

// Update a single product card's stock display (optimized)
function updateProductCardStock(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    const productCard = document.getElementById(`product-card-${productId}`);
    if (!productCard) return;

    // Update stock badge
    const stockInfo = productCard.querySelector('.stock-info');
    if (stockInfo) {
        const stockStatus = product.stock > 0 ?
            `<span class="stock-badge in-stock">
                <i class="fas fa-check-circle"></i>
                <span>In Stock (${product.stock})</span>
            </span>` :
            `<span class="stock-badge out-of-stock">
                <i class="fas fa-times-circle"></i>
                <span>Out of Stock</span>
            </span>`;
        stockInfo.innerHTML = stockStatus;
    }

    // Update add to cart button
    const addToCartBtn = document.getElementById(`add-to-cart-${productId}`);
    if (addToCartBtn) {
        if (product.stock <= 0) {
            addToCartBtn.disabled = true;
            addToCartBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Out of Stock';
        } else {
            addToCartBtn.disabled = false;
            addToCartBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Add to Cart';
        }
    }
}

// Animate the add-to-cart button and cart icon on success
function pulseCartBtn(productId) {
    // Animate the card button
    const cardBtn = document.getElementById(`add-to-cart-${productId}`);
    if (cardBtn) {
        cardBtn.classList.remove('cart-btn-pop');
        // Trigger reflow to restart animation
        void cardBtn.offsetWidth;
        cardBtn.classList.add('cart-btn-pop');
        setTimeout(() => cardBtn.classList.remove('cart-btn-pop'), 700);
    }
    // Animate the modal button if open
    const modalBtn = document.getElementById('addToCartDetailBtn');
    if (modalBtn) {
        modalBtn.classList.remove('cart-btn-pop');
        void modalBtn.offsetWidth;
        modalBtn.classList.add('cart-btn-pop');
        setTimeout(() => modalBtn.classList.remove('cart-btn-pop'), 700);
    }
    // Jiggle the navbar cart icon
    const cartIcon = document.querySelector('.cart-icon');
    if (cartIcon) {
        cartIcon.classList.remove('cart-icon-jiggle');
        void cartIcon.offsetWidth;
        cartIcon.classList.add('cart-icon-jiggle');
        setTimeout(() => cartIcon.classList.remove('cart-icon-jiggle'), 800);
    }
}

// Add to cart function
function addToCart(productId, selectedSize) {
    // Validate size is provided
    if (!selectedSize) {
        showNotification('Please select a size before adding to cart!', 'error');
        return;
    }

    const product = products.find(p => String(p.id) === String(productId));

    // Check if product exists and has stock
    if (!product) {
        showNotification('Product not found!', 'error');
        return;
    }

    if (product.stock <= 0) {
        showNotification('This product is out of stock!', 'error');
        return;
    }

    // Sync auth state first to ensure currentUser is up to date
    if (typeof syncAuthState === 'function') {
        syncAuthState();
    }

    // Check if user is authenticated - try multiple ways to get user
    let user = currentUser;
    if (!user && typeof getCurrentUser === 'function') {
        user = getCurrentUser();
        if (user) {
            currentUser = user; // Update currentUser if we got it from getCurrentUser
        }
    }

    if (!user) {
        showNotification('Please login to add items to cart!', 'error');
        // Open login modal after a short delay
        setTimeout(() => {
            openLoginModal();
        }, 500);
        return;
    }

    // Deduct stock immediately when item is added to cart
    if (typeof deductStockForOrderItems === 'function') {
        // Ensure user is authenticated in Firebase before attempting stock deduction
        if (typeof window !== 'undefined' && window.auth && !window.auth.currentUser) {
            console.warn('⚠️ User not authenticated in Firebase, syncing auth state...');
            if (typeof syncAuthState === 'function') {
                syncAuthState(true);
            }
            setTimeout(() => {
                if (window.auth && window.auth.currentUser) {
                    performAddToCart(productId, selectedSize, product);
                } else {
                    showNotification('Authentication required. Please refresh the page and try again.', 'error');
                }
            }, 500);
            return;
        }

        performAddToCart(productId, selectedSize, product);
    } else {
        // Fallback for offline or if functions not loaded
        completeAddToCart(productId, selectedSize, product);
        showNotification('Item added to cart!', 'success');
    }
}

function performAddToCart(productId, selectedSize, product) {
    const itemsToDeduct = [{
        id: productId,
        quantity: 1
    }];

    deductStockForOrderItems(itemsToDeduct)
        .then((results) => {
            console.log('✅ Stock deducted for cart item:', results);
            // Real-time listener listenToProducts will update the local 'products' array
            // and trigger displayProducts() which calls updateCartUI().
            // But we still update the local cart state here.
            completeAddToCart(productId, selectedSize, product);
            showNotification('Item added to cart!', 'success');
        })
        .catch((error) => {
            console.error('❌ Error deducting stock for cart item:', error);
            let errorMessage = 'Failed to add item to cart. Please try again.';
            if (error.code === 'PERMISSION_DENIED' || error.code === 'permission-denied') {
                errorMessage = 'Authentication error. Please refresh the page and try again.';
            } else if (error.message && error.message.includes('not found')) {
                errorMessage = 'Product not found in database.';
            }
            showNotification(errorMessage, 'error');
        });
}

function completeAddToCart(productId, selectedSize, product) {
    // Find existing item with same product ID AND size
    const existingItem = cart.find(item => String(item.id) === String(productId) && item.size === selectedSize);

    if (existingItem) {
        existingItem.quantity += 1;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            price: product.price,
            quantity: 1,
            image: product.images && product.images.length > 0 ? product.images[0] : (product.image || './images/images.jpg'),
            size: selectedSize
        });
    }

    updateCartUI();
    saveCart();
    pulseCartBtn(productId);
}

// Helper function to attempt stock deduction
function attemptStockDeduction(itemsToDeduct, hadExistingItem, previousQuantity, productId) {
    deductStockForOrderItems(itemsToDeduct)
        .then((results) => {
            console.log('✅ Stock deducted for cart item:', results);
            // Update local product stock for immediate UI update
            if (results && results.length > 0) {
                const result = results[0];
                if (result && result.productId) {
                    const productIdNum = parseInt(result.productId);
                    const productToUpdate = products.find(p =>
                        p.id === productIdNum ||
                        p.id === result.productId ||
                        String(p.id) === String(result.productId)
                    );
                    if (productToUpdate) {
                        productToUpdate.stock = result.newStock;
                        updateProductCardStock(productIdNum || result.productId);
                    }
                }
            }
            // Show success message after stock is successfully deducted
            showNotification('Item added to cart!', 'success');
        })
        .catch((error) => {
            console.error('❌ Error deducting stock for cart item:', error);
            rollbackCartItem(hadExistingItem, previousQuantity, productId);

            // Provide more specific error message
            let errorMessage = 'Failed to add item to cart. Please try again.';
            if (error.code === 'PERMISSION_DENIED' || error.code === 'permission-denied') {
                errorMessage = 'Authentication error. Please refresh the page and try again.';
            } else if (error.message && error.message.includes('not found')) {
                errorMessage = 'Product not found in database. Please refresh the page.';
            }
            showNotification(errorMessage, 'error');
        });
}

// Helper function to rollback cart item on error
function rollbackCartItem(hadExistingItem, previousQuantity, productId) {
    if (hadExistingItem) {
        const item = cart.find(item => item.id === productId);
        if (item) {
            item.quantity = previousQuantity;
            if (item.quantity <= 0) {
                const index = cart.findIndex(item => item.id === productId);
                if (index > -1) cart.splice(index, 1);
            }
        }
    } else {
        const index = cart.findIndex(item => item.id === productId);
        if (index > -1) cart.splice(index, 1);
    }
    updateCartUI();
    saveCart();
}

// Update cart UI
function updateCartUI() {
    // Update cart count
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    if (cartCount) cartCount.textContent = totalItems;

    // Update cart items display
    if (cart.length === 0) {
        if (cartItems) cartItems.innerHTML = '<p style="text-align: center; color: #666; padding: 2rem;">Your cart is empty</p>';
        const cartTotalContainer = document.querySelector('.cart-total');
        if (cartTotalContainer) {
            cartTotalContainer.innerHTML = '<h4>Total: $<span id="cartTotal">0</span></h4>';
        }
        return;
    }

    if (cartItems) cartItems.innerHTML = '';
    let subtotal = 0;

    cart.forEach(item => {
        // Sync item price and stock from the global products array (which is updated in real-time)
        const product = products.find(p => String(p.id) === String(item.id));
        if (product) {
            item.price = product.price; // Keep price in sync
        }

        subtotal += item.price * item.quantity;

        const cartItem = document.createElement('div');
        cartItem.className = 'cart-item';
        const sizeDisplay = item.size ? `<span class="cart-item-size-badge">${item.size}</span>` : '';
        cartItem.innerHTML = `
            <div class="item-info">
                <h4>${item.name} ${sizeDisplay}</h4>
                <p>$${item.price.toLocaleString()} each</p>
            </div>
            <div class="item-controls">
                <div class="quantity-controls">
                    <button class="quantity-btn" onclick="updateQuantity(${item.id}, -1, '${item.size || ''}')">-</button>
                    <span style="margin: 0 1rem; font-weight: bold;">${item.quantity}</span>
                    <button class="quantity-btn" onclick="updateQuantity(${item.id}, 1, '${item.size || ''}')">+</button>
                </div>
                <button class="remove-btn" onclick="removeFromCart(${item.id}, '${item.size || ''}')">Remove</button>
            </div>
        `;

        if (cartItems) cartItems.appendChild(cartItem);
    });

    // Calculate totals
    const productsTotal = subtotal; // Sum of all products
    const shipping = cart.length > 0 ? SHIPPING_FEE : 0;
    const total = productsTotal + shipping; // Total = Products + Shipping

    // Update cart total display with breakdown
    const cartTotalContainer = document.querySelector('.cart-total');
    if (cartTotalContainer) {
        cartTotalContainer.innerHTML = `
            <div style="text-align: right; padding: 1rem 0;">
                <p style="margin: 0.5rem 0; color: #666; font-size: 0.9rem;">Products: $${productsTotal.toLocaleString()}</p>
                <p style="margin: 0.5rem 0; color: #666; font-size: 0.9rem;">Shipping: $${shipping.toLocaleString()}</p>
                <h4 style="margin: 0.5rem 0; font-size: 1.2rem; color: var(--primary-color); font-weight: bold;">Total: $<span id="cartTotal">${total.toLocaleString()}</span></h4>
            </div>
        `;
    }

    // Also update the cartTotal element if it exists separately
    const cartTotalEl = document.getElementById('cartTotal');
    if (cartTotalEl) {
        cartTotalEl.textContent = total.toLocaleString();
    }
}

// Update quantity
function updateQuantity(productId, change, size) {
    const item = cart.find(item => String(item.id) === String(productId) && item.size === size);
    const product = products.find(p => String(p.id) === String(productId));

    if (item && product) {
        if (change > 0) {
            // --- Increasing quantity: check stock then deduct from Firebase ---
            if (product.stock <= 0) {
                showNotification(`No more stock available!`, 'error');
                return;
            }

            // Deduct 1 unit from Firebase stock
            if (typeof deductStockForOrderItems === 'function') {
                deductStockForOrderItems([{ id: productId, quantity: 1 }])
                    .then(() => {
                        item.quantity += 1;
                        updateCartUI();
                        saveCart();
                        showNotification('Quantity updated', 'success');
                    })
                    .catch((error) => {
                        console.error('❌ Error deducting stock for quantity increase:', error);
                        showNotification('Failed to update quantity. Please try again.', 'error');
                    });
            } else {
                // Offline fallback
                item.quantity += 1;
                updateCartUI();
                saveCart();
            }
        } else {
            // --- Decreasing quantity: restore 1 unit back to Firebase ---
            const newQuantity = item.quantity + change;
            
            if (newQuantity <= 0) {
                removeFromCart(productId, size);
                return;
            }

            if (typeof restoreStockForOrderItems === 'function') {
                restoreStockForOrderItems([{ id: productId, quantity: 1 }])
                    .then(() => {
                        item.quantity = newQuantity;
                        updateCartUI();
                        saveCart();
                        showNotification('Quantity updated', 'success');
                    })
                    .catch((error) => {
                        console.error('❌ Error restoring stock for quantity decrease:', error);
                        showNotification('Failed to update quantity.', 'error');
                    });
            } else {
                // Offline fallback
                item.quantity = newQuantity;
                updateCartUI();
                saveCart();
            }
        }
    }
}

// Remove from cart
function removeFromCart(productId, size) {
    const itemToRemove = cart.find(item => String(item.id) === String(productId) && item.size === size);

    if (itemToRemove) {
        if (typeof restoreStockForOrderItems === 'function') {
            const itemsToRestore = [{ id: productId, quantity: itemToRemove.quantity }];
            restoreStockForOrderItems(itemsToRestore)
                .then(() => {
                    cart = cart.filter(item => !(String(item.id) === String(productId) && item.size === size));
                    updateCartUI();
                    saveCart();
                    showNotification('Item removed from cart', 'info');
                })
                .catch((error) => {
                    console.error('❌ Error restoring stock for removed cart item:', error);
                    showNotification('Failed to remove item. Please try again.', 'error');
                });
        } else {
            // Offline fallback
            cart = cart.filter(item => !(String(item.id) === String(productId) && item.size === size));
            updateCartUI();
            saveCart();
            showNotification('Item removed from cart', 'info');
        }
    }
}

// Clear cart after payment (without restoring stock)
function clearCartAfterPayment() {
    // Stock is already deducted, so we just clear the cart without restoring stock
    cart = [];
    saveCart();
    updateCartUI();
}

// Save cart to localStorage
function saveCart() {
    localStorage.setItem('zavianCart', JSON.stringify(cart));
}

// Deduct stock for order items
function deductStockForOrder(orderItems) {
    if (!orderItems || orderItems.length === 0) {
        console.warn('⚠️ No items to deduct stock for');
        return Promise.resolve();
    }

    console.log('🔄 Deducting stock for', orderItems.length, 'item(s):', orderItems);

    // Validate items structure
    const validItems = orderItems.filter(item => {
        if (!item || !item.id || item.quantity === undefined || item.quantity === null) {
            console.warn('⚠️ Invalid item structure:', item);
            return false;
        }
        return true;
    });

    if (validItems.length === 0) {
        console.error('❌ No valid items to deduct stock for');
        showNotification('Error: Invalid order items. Stock not deducted.', 'error');
        return Promise.resolve();
    }

    if (validItems.length !== orderItems.length) {
        console.warn('⚠️ Some items were invalid. Processing', validItems.length, 'valid items out of', orderItems.length);
    }

    if (typeof deductStockForOrderItems === 'function') {
        // Use the database function to deduct stock (with atomic transactions)
        return deductStockForOrderItems(validItems)
            .then((results) => {
                console.log('✅ Stock deducted successfully for all items:', results);
                // Don't show notification here - it will be shown in saveOrder flow
                // Real-time listener will update automatically, but also update UI immediately for responsiveness
                results.forEach(result => {
                    if (result && result.productId) {
                        // Try to find product by both string and number ID
                        const productIdNum = parseInt(result.productId);
                        const product = products.find(p => p.id === productIdNum || p.id === result.productId || String(p.id) === String(result.productId));
                        if (product) {
                            // Update local product stock for immediate UI update
                            product.stock = result.newStock;
                            // Stock will be updated by real-time listener, but update UI immediately
                            updateProductCardStock(productIdNum || result.productId);
                        } else {
                            console.warn('⚠️ Product not found in local array for immediate UI update:', result.productId);
                        }
                    }
                });
                return results;
            })
            .catch((error) => {
                console.error('❌ Error deducting stock:', error);
                showNotification('Warning: Stock may not have been deducted. Please check manually in admin panel.', 'error');
                throw error;
            });
    } else if (typeof updateProductStock === 'function') {
        // Fallback: deduct stock one by one (non-atomic, may have race conditions)
        console.warn('⚠️ Using fallback stock deduction method (non-atomic)');
        const promises = orderItems.map(item => {
            const product = products.find(p => p.id === item.id);
            if (product) {
                const currentStock = product.stock || 0;
                const quantity = item.quantity || 0;
                const newStock = Math.max(0, currentStock - quantity);

                console.log(`🔄 Fallback: Deducting ${quantity} from product ${item.id}: ${currentStock} → ${newStock}`);

                return updateProductStock(item.id, newStock)
                    .then(() => {
                        console.log(`✅ Stock deducted for product ${item.id}: ${newStock} remaining`);
                        product.stock = newStock;
                        updateProductCardStock(item.id);
                    })
                    .catch((error) => {
                        console.error(`❌ Error deducting stock for product ${item.id}:`, error);
                        throw error;
                    });
            } else {
                console.warn(`⚠️ Product ${item.id} not found in local products array`);
                return Promise.resolve();
            }
        });
        return Promise.all(promises);
    } else {
        console.error('❌ Stock deduction functions not available');
        showNotification('Error: Stock deduction functions not available', 'error');
        return Promise.reject(new Error('Stock deduction functions not available'));
    }
}

// Save order to Firebase
function saveOrder(orderData) {
    console.log('💾 Saving order:', orderData.id, 'with', orderData.items.length, 'item(s)');

    // Use user-specific order saving if user is authenticated
    const saveFunction = (orderData.userId && typeof saveUserOrderToFirebase === 'function')
        ? saveUserOrderToFirebase
        : (typeof saveOrderToFirebase === 'function')
            ? saveOrderToFirebase
            : null;

    if (saveFunction) {
        saveFunction(orderData)
            .then(() => {
                console.log('✅ Order saved to Firebase:', orderData.id);

                // Note: Stock is already deducted when items are added to cart (in addToCart function)
                // So we don't need to deduct again when order is placed to avoid double deduction
                console.log('✅ Order saved. Stock was already deducted when items were added to cart.');
                return Promise.resolve();
            })
            .then(() => {
                // If user is logged in, show profile and load orders in real-time
                if (orderData.userId && currentUser && currentUser.uid === orderData.userId) {
                    console.log('🔄 User is logged in, showing profile and loading orders');

                    // Load orders to show the new order immediately
                    if (typeof loadUserOrders === 'function') {
                        loadUserOrders(currentUser.uid);
                    }

                    // Show profile section after a short delay to ensure order is saved
                    setTimeout(() => {
                        if (typeof showProfile === 'function') {
                            showProfile();
                        }
                    }, 500);

                    showNotification('Order placed successfully! Check your profile for order details.', 'success');
                } else if (orderData.userId) {
                    // User ID exists but currentUser might not be set yet
                    // Try to get current user and show profile
                    if (typeof getCurrentUser === 'function') {
                        const user = getCurrentUser();
                        if (user && user.uid === orderData.userId) {
                            currentUser = user;
                            if (typeof loadUserOrders === 'function') {
                                loadUserOrders(user.uid);
                            }
                            setTimeout(() => {
                                if (typeof showProfile === 'function') {
                                    showProfile();
                                }
                            }, 500);
                            showNotification('Order placed successfully! Check your profile for order details.', 'success');
                        }
                    }
                }
            })
            .catch((error) => {
                console.error('❌ Error saving order to Firebase:', error);
                showNotification('Error saving order. Please try again.', 'error');
                // Don't deduct stock if order save failed
                // Fallback to localStorage if Firebase fails
                const orders = JSON.parse(localStorage.getItem('zavianOrders') || '[]');
                orders.push(orderData);
                localStorage.setItem('zavianOrders', JSON.stringify(orders));
            });
    } else {
        // Fallback to localStorage if Firebase not available
        const orders = JSON.parse(localStorage.getItem('zavianOrders') || '[]');
        orders.push(orderData);
        localStorage.setItem('zavianOrders', JSON.stringify(orders));
        // Note: Stock won't be deducted if Firebase is not available
        console.warn('⚠️ Firebase not available - stock not deducted');
    }
}

// Product Modal Functions
let currentProductId = null;

// Product image carousel state
let currentProductImages = [];
let currentImageIndex = 0;
let currentProductColor = '#000000';

// Update product image carousel
function updateProductImageCarousel(images, color) {
    currentProductImages = images;
    currentImageIndex = 0;
    currentProductColor = color;

    const modalImageContainer = document.querySelector('.product-detail-image');
    const imageCarouselControls = document.getElementById('imageCarouselControls');
    const imageThumbnails = document.getElementById('imageThumbnails');
    const productModalImage = document.getElementById('productModalImage');

    if (images.length === 0) {
        // No images - show placeholder
        modalImageContainer.style.backgroundImage = 'none';
        if (productModalImage) productModalImage.style.display = 'block';
        if (imageCarouselControls) imageCarouselControls.style.display = 'none';
        if (imageThumbnails) imageThumbnails.style.display = 'none';
        return;
    }

    // Show first image — optimized at 1200px max width
    modalImageContainer.style.backgroundImage = `url('${optimizeCloudinaryUrl(images[0], 1200)}')`;
    modalImageContainer.style.backgroundSize = 'contain';
    modalImageContainer.style.backgroundPosition = 'center';
    modalImageContainer.style.filter = `hue-rotate(${getHueRotation(color)})`;
    if (productModalImage) productModalImage.style.display = 'none';

    // Show/hide controls based on number of images
    if (images.length > 1) {
        if (imageCarouselControls) imageCarouselControls.style.display = 'flex';
        if (imageThumbnails) {
            imageThumbnails.style.display = 'flex';
            // Create thumbnails
            imageThumbnails.innerHTML = images.map((img, index) => `
                <div class="thumbnail-item ${index === 0 ? 'active' : ''}" onclick="goToImage(${index})">
                    <img src="${optimizeCloudinaryUrl(img, 200)}" alt="Thumbnail ${index + 1}">
                </div>
            `).join('');
        }
    } else {
        if (imageCarouselControls) imageCarouselControls.style.display = 'none';
        if (imageThumbnails) imageThumbnails.style.display = 'none';
    }
}

// Change product image
function changeProductImage(direction) {
    if (currentProductImages.length <= 1) return;

    if (direction !== 0) {
        currentImageIndex += direction;

        if (currentImageIndex < 0) {
            currentImageIndex = currentProductImages.length - 1;
        } else if (currentImageIndex >= currentProductImages.length) {
            currentImageIndex = 0;
        }
    }

    const modalImageContainer = document.querySelector('.product-detail-image');
    modalImageContainer.style.backgroundImage = `url('${optimizeCloudinaryUrl(currentProductImages[currentImageIndex], 1200)}')`;
    modalImageContainer.style.backgroundSize = 'contain';
    modalImageContainer.style.backgroundPosition = 'center';
    modalImageContainer.style.filter = `hue-rotate(${getHueRotation(currentProductColor)})`;

    // Update active thumbnail
    const thumbnails = document.querySelectorAll('.thumbnail-item');
    thumbnails.forEach((thumb, index) => {
        thumb.classList.toggle('active', index === currentImageIndex);
    });
}

// Go to specific image
function goToImage(index) {
    if (index < 0 || index >= currentProductImages.length) return;
    currentImageIndex = index;
    changeProductImage(0);
}

function openProductModal(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    currentProductId = productId;

    // Update modal content
    document.getElementById('productModalTitle').textContent = product.name;
    document.getElementById('productModalName').textContent = product.name;
    document.getElementById('productModalPrice').textContent = product.price.toLocaleString();

    // Update shipping info in modal
    const shippingInfo = document.getElementById('productModalShipping');
    if (shippingInfo) {
        shippingInfo.innerHTML = `
            <i class="fas fa-shipping-fast"></i>
            <span>Shipping: $${SHIPPING_FEE.toLocaleString()}</span>
        `;
    }

    // Update stock display
    const stockStatus = product.stock > 0 ?
        `<span class="stock-badge in-stock">
            <i class="fas fa-check-circle"></i>
            <span>In Stock (${product.stock})</span>
        </span>` :
        `<span class="stock-badge out-of-stock">
            <i class="fas fa-times-circle"></i>
            <span>Out of Stock</span>
        </span>`;
    document.getElementById('productModalStock').innerHTML = stockStatus;

    // Get product images - support both old (image) and new (images array) formats
    const productImages = product.images && Array.isArray(product.images) && product.images.length > 0
        ? product.images
        : (product.image ? [product.image] : ['./images/images.jpg']);

    // Update modal image carousel
    updateProductImageCarousel(productImages, product.color);

    // Update sizes - only show general measurements (filter out size-specific objects)
    const sizesContainer = document.getElementById('productModalSizes');
    const sizeOptionsHTML = Object.entries(product.sizes)
        .filter(([key, value]) => typeof value === 'string') // Only show string values, not objects
        .map(([key, value]) => `
            <div class="size-item">
                <span>${key}:</span>
                <span>${value}</span>
            </div>
        `).join('');
    sizesContainer.innerHTML = sizeOptionsHTML;

    // Render available sizes for selection
    const sizeOptionsContainer = document.getElementById('productSizeOptions');
    const availableSizes = product.availableSizes || ['S', 'M', 'L', 'XL'];

    let selectedSize = null;

    sizeOptionsContainer.innerHTML = availableSizes.map(size =>
        `<button type="button" class="size-option-btn" data-size="${size}">${size}</button>`
    ).join('');

    // Add click handlers for size selection
    const sizeButtons = sizeOptionsContainer.querySelectorAll('.size-option-btn');
    sizeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            // Remove selected class from all buttons
            sizeButtons.forEach(b => b.classList.remove('selected'));
            // Add selected class to clicked button
            btn.classList.add('selected');
            // Store selected size
            selectedSize = btn.dataset.size;
            // Hide error message
            document.getElementById('sizeError').style.display = 'none';

            // Update size chart display based on selected size
            updateSizeChartForSize(product, selectedSize);
        });
    });

    // Function to update size chart based on selected size
    function updateSizeChartForSize(product, size) {
        const sizesContainer = document.getElementById('productModalSizes');

        // Check if product has size-specific measurements
        // Format: sizes.S, sizes.M, sizes.L, sizes.XL for size-specific
        // Or just sizes.Chest, sizes.Length for general measurements

        if (product.sizes && product.sizes[size]) {
            // Size-specific measurements exist
            const sizeMeasurements = product.sizes[size];
            if (typeof sizeMeasurements === 'object') {
                const sizeHTML = Object.entries(sizeMeasurements)
                    .map(([key, value]) => `
                        <div class="size-item">
                            <span>${key}:</span>
                            <span>${value}</span>
                        </div>
                    `).join('');
                sizesContainer.innerHTML = `<div class="size-chart-header">Measurements for Size ${size}</div>` + sizeHTML;
            }
        } else {
            // Show general measurements with selected size indicator
            const sizeOptionsHTML = Object.entries(product.sizes)
                .filter(([key]) => !['S', 'M', 'L', 'XL'].includes(key)) // Exclude size keys
                .map(([key, value]) => `
                    <div class="size-item">
                        <span>${key}:</span>
                        <span>${value}</span>
                    </div>
                `).join('');
            sizesContainer.innerHTML = `<div class="size-chart-header">Measurements (Size ${size} selected)</div>` + sizeOptionsHTML;
        }
    }

    // Update add to cart button
    const addToCartBtn = document.getElementById('addToCartDetailBtn');
    const buyNowBtn = document.querySelector('.buy-now-btn');

    if (product.stock <= 0) {
        addToCartBtn.disabled = true;
        addToCartBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Out of Stock';
        if (buyNowBtn) buyNowBtn.disabled = true;
    } else {
        addToCartBtn.disabled = false;
        addToCartBtn.innerHTML = '<i class="fas fa-shopping-cart"></i> Add to Cart';
        if (buyNowBtn) buyNowBtn.disabled = false;
    }

    addToCartBtn.onclick = () => {
        if (product.stock > 0) {
            // Validate size selection
            if (!selectedSize) {
                const sizeError = document.getElementById('sizeError');
                sizeError.style.display = 'block';
                sizeOptionsContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
                return;
            }
            addToCart(productId, selectedSize);
            closeProductModal();
        }
    };

    // Show modal
    document.getElementById('productModal').style.display = 'block';
}

function closeProductModal() {
    document.getElementById('productModal').style.display = 'none';
    currentProductId = null;
    // Reset carousel state
    currentProductImages = [];
    currentImageIndex = 0;
}

// ============================================
// FAVORITES FUNCTIONS
// ============================================

// Toggle favorite
function toggleFavorite(productId) {
    // Check if user is authenticated
    let user = currentUser;
    if (!user && typeof getCurrentUser === 'function') {
        user = getCurrentUser();
        if (user) {
            currentUser = user;
        }
    }

    if (!user) {
        showNotification('Please login to add favorites!', 'error');
        setTimeout(() => {
            openLoginModal();
        }, 500);
        return;
    }

    const isFavorite = userFavorites.some(fav => fav.productId === productId);

    if (isFavorite) {
        // Remove from favorites
        if (typeof removeFromFavorites === 'function') {
            removeFromFavorites(user.uid, productId)
                .then(() => {
                    showNotification('Removed from favorites', 'info');
                    // Update UI immediately
                    updateFavoriteButton(productId, false);
                })
                .catch((error) => {
                    console.error('Error removing from favorites:', error);
                    showNotification('Failed to remove from favorites', 'error');
                });
        }
    } else {
        // Add to favorites
        if (typeof addToFavorites === 'function') {
            addToFavorites(user.uid, productId)
                .then(() => {
                    showNotification('Added to favorites!', 'success');
                    // Update UI immediately
                    updateFavoriteButton(productId, true);
                })
                .catch((error) => {
                    console.error('Error adding to favorites:', error);
                    showNotification('Failed to add to favorites', 'error');
                });
        }
    }
}

// Update favorite button UI
function updateFavoriteButton(productId, isFavorite) {
    const favoriteBtn = document.getElementById(`favorite-btn-${productId}`);
    if (favoriteBtn) {
        const icon = favoriteBtn.querySelector('i');
        if (isFavorite) {
            favoriteBtn.classList.add('active');
            if (icon) {
                icon.className = 'fas fa-heart';
            }
            favoriteBtn.title = 'Remove from favorites';
        } else {
            favoriteBtn.classList.remove('active');
            if (icon) {
                icon.className = 'far fa-heart';
            }
            favoriteBtn.title = 'Add to favorites';
        }
    }
}

// Load user favorites
function loadUserFavorites(userId) {
    if (!userId) {
        userFavorites = [];
        return;
    }

    // Unsubscribe from previous listener if exists
    if (favoritesUnsubscribe) {
        favoritesUnsubscribe();
    }

    if (typeof listenToUserFavorites === 'function') {
        favoritesUnsubscribe = listenToUserFavorites(userId, (favorites) => {
            userFavorites = favorites;
            // Update all favorite buttons
            displayProducts(); // Refresh product cards to show correct favorite states
            // Update favorites in profile if visible
            displayFavoritesInProfile();
        });
    }
}

// Display favorites in profile
function displayFavoritesInProfile() {
    const favoritesContainer = document.getElementById('userFavoritesList');
    if (!favoritesContainer) return;

    if (!userFavorites || userFavorites.length === 0) {
        favoritesContainer.innerHTML = '<p style="text-align: center; color: #666; padding: 2rem;">No favorites yet</p>';
        return;
    }

    favoritesContainer.innerHTML = '';

    userFavorites.forEach(favorite => {
        const product = products.find(p => p.id === favorite.productId);
        if (!product) return;

        const favoriteCard = document.createElement('div');
        favoriteCard.className = 'favorite-product-card';
        favoriteCard.innerHTML = `
            <div class="favorite-product-image" style="background-image: url('${product.image || product.images?.[0] || './images/images.jpg'}'); filter: hue-rotate(${getHueRotation(product.color)});"></div>
            <div class="favorite-product-info">
                <h4>${product.name}</h4>
                <p class="favorite-product-price">$${product.price.toLocaleString()}</p>
                <div class="favorite-product-actions">
                    <button class="btn-view" data-product-id="${product.id}" data-action="view">
                        <i class="fas fa-eye"></i> View
                    </button>
                    <button class="btn-remove" data-product-id="${product.id}" data-action="remove">
                        <i class="fas fa-heart-broken"></i> Remove
                    </button>
                </div>
            </div>
        `;
        favoritesContainer.appendChild(favoriteCard);
    });

    // Set up event delegation for favorite buttons (only once)
    // Remove any existing listener first to prevent duplicates
    const existingListener = favoritesContainer._favoriteClickListener;
    if (existingListener) {
        favoritesContainer.removeEventListener('click', existingListener);
    }

    // Create new listener
    const clickListener = function (e) {
        const button = e.target.closest('button[data-product-id]');
        if (!button) return;

        const productId = parseInt(button.getAttribute('data-product-id'));
        const action = button.getAttribute('data-action');

        if (action === 'view') {
            openProductModal(productId);
        } else if (action === 'remove') {
            toggleFavorite(productId);
        }
    };

    // Store listener reference and add it
    favoritesContainer._favoriteClickListener = clickListener;
    favoritesContainer.addEventListener('click', clickListener);
}

// ============================================
// SHARE FUNCTIONS
// ============================================

// Open share modal
function openShareModal(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    currentShareProduct = product;

    // Update share product info
    const shareProductInfo = document.getElementById('shareProductInfo');
    if (shareProductInfo) {
        shareProductInfo.innerHTML = `
            <div class="share-product-preview">
                <div class="share-product-image" style="background-image: url('${product.image || product.images?.[0] || './images/images.jpg'}'); filter: hue-rotate(${getHueRotation(product.color)});"></div>
                <div class="share-product-details">
                    <h4>${product.name}</h4>
                    <p class="share-product-price">$${product.price.toLocaleString()}</p>
                </div>
            </div>
        `;
    }

    document.getElementById('shareModal').style.display = 'block';
}

// Close share modal
function closeShareModal() {
    document.getElementById('shareModal').style.display = 'none';
    currentShareProduct = null;
}

// Share to WhatsApp
function shareToWhatsApp() {
    if (!currentShareProduct) return;

    const productUrl = `${window.location.origin}${window.location.pathname}#product=${currentShareProduct.id}`;
    const message = `🛍️ ${currentShareProduct.name}\n💰 Price: $${currentShareProduct.price}\n\n🔗 ${productUrl}`;
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;

    window.open(whatsappUrl, '_blank');
    closeShareModal();
}

// Share to Facebook
function shareToFacebook() {
    if (!currentShareProduct) return;

    const productUrl = `${window.location.origin}${window.location.pathname}#product=${currentShareProduct.id}`;
    const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(productUrl)}`;

    window.open(facebookUrl, '_blank', 'width=600,height=400');
    closeShareModal();
}

// Share to Twitter
function shareToTwitter() {
    if (!currentShareProduct) return;

    const productUrl = `${window.location.origin}${window.location.pathname}#product=${currentShareProduct.id}`;
    const text = `Check out ${currentShareProduct.name} - $${currentShareProduct.price}`;
    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(productUrl)}`;

    window.open(twitterUrl, '_blank', 'width=600,height=400');
    closeShareModal();
}

// Copy product link
function copyProductLink() {
    if (!currentShareProduct) return;

    const productUrl = `${window.location.origin}${window.location.pathname}#product=${currentShareProduct.id}`;

    // Create temporary input to copy text
    const tempInput = document.createElement('input');
    tempInput.value = productUrl;
    document.body.appendChild(tempInput);
    tempInput.select();

    try {
        document.execCommand('copy');
        showNotification('Link copied to clipboard!', 'success');
        closeShareModal();
    } catch (err) {
        console.error('Failed to copy link:', err);
        showNotification('Failed to copy link', 'error');
    }

    document.body.removeChild(tempInput);
}

// ============================================
// SIZE CHART FUNCTIONS
// ============================================

// Open size chart modal
function openSizeChartModal(productId) {
    const product = products.find(p => p.id === productId);
    if (!product || !product.sizes) return;

    displaySizeChart(product.sizes, product.name);
    document.getElementById('sizeChartModal').style.display = 'block';
}

// Close size chart modal
function closeSizeChartModal() {
    document.getElementById('sizeChartModal').style.display = 'none';
}

// Display size chart
function displaySizeChart(sizes, productName) {
    const sizeChartContent = document.getElementById('sizeChartContent');
    if (!sizeChartContent) return;

    if (!sizes || Object.keys(sizes).length === 0) {
        sizeChartContent.innerHTML = '<p style="text-align: center; color: #666;">No size information available</p>';
        return;
    }

    // Check if we have size-specific measurements (S, M, L, XL as objects)
    const hasSizeSpecific = ['S', 'M', 'L', 'XL'].some(size => sizes[size] && typeof sizes[size] === 'object');

    if (hasSizeSpecific) {
        // Display size-specific measurements in a table
        const availableSizes = ['S', 'M', 'L', 'XL'].filter(size => sizes[size] && typeof sizes[size] === 'object');

        // Get all unique measurement keys
        const measurementKeys = new Set();
        availableSizes.forEach(size => {
            Object.keys(sizes[size]).forEach(key => measurementKeys.add(key));
        });

        let tableHTML = `
            <div class="size-chart-header">
                <h4>${productName || 'Product'} - Size Measurements</h4>
            </div>
            <table class="size-chart-table">
                <thead>
                    <tr>
                        <th>Measurement</th>
                        ${availableSizes.map(size => `<th>${size}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
        `;

        measurementKeys.forEach(measurement => {
            tableHTML += `<tr><td><strong>${measurement}</strong></td>`;
            availableSizes.forEach(size => {
                const value = sizes[size][measurement] || '-';
                tableHTML += `<td>${value}</td>`;
            });
            tableHTML += `</tr>`;
        });

        tableHTML += `
                </tbody>
            </table>
            <div class="size-chart-note">
                <p><i class="fas fa-info-circle"></i> All measurements are approximate and may vary slightly.</p>
            </div>
        `;

        sizeChartContent.innerHTML = tableHTML;
    } else {
        // Display general measurements (fallback for old products)
        let tableHTML = `
            <div class="size-chart-header">
                <h4>${productName || 'Product'} - Size Measurements</h4>
            </div>
            <table class="size-chart-table">
                <thead>
                    <tr>
                        <th>Measurement</th>
                        <th>Size</th>
                    </tr>
                </thead>
                <tbody>
        `;

        // Filter out size-specific objects and only show string values
        Object.entries(sizes)
            .filter(([key, value]) => typeof value === 'string')
            .forEach(([key, value]) => {
                tableHTML += `
                    <tr>
                        <td><strong>${key}</strong></td>
                        <td>${value}</td>
                    </tr>
                `;
            });

        tableHTML += `
                </tbody>
            </table>
            <div class="size-chart-note">
                <p><i class="fas fa-info-circle"></i> All measurements are approximate and may vary slightly.</p>
            </div>
        `;

        sizeChartContent.innerHTML = tableHTML;
    }
}

function closeCartModal() {
    document.getElementById('cartModal').style.display = 'none';
}

function buyNow() {
    if (currentProductId) {
        addToCart(currentProductId);
        closeProductModal();
        proceedToCheckout();
    }
}

// Setup event listeners
function setupEventListeners() {
    let closeMobileMenuHandler = null;

    // Cart modal
    const cartIcon = document.querySelector('.cart-icon');

    cartIcon.addEventListener('click', () => {
        cartModal.style.display = 'block';
        // Close mobile menu if open
        if (typeof closeMobileMenuHandler === 'function') {
            closeMobileMenuHandler();
        } else {
            const navMenu = document.getElementById('navMenu');
            if (navMenu) navMenu.classList.remove('active');
        }
    });

    // Close modals when clicking outside
    window.addEventListener('click', (e) => {
        if (e.target === cartModal) {
            closeCartModal();
        }
        if (e.target === document.getElementById('productModal')) {
            closeProductModal();
        }
        // Only close nayapay modal if we are NOT in the middle of opening it.
        // isOpeningNayapayModal prevents the same click that triggered verifyPayment()
        // from immediately closing the modal via event bubbling.
        if (!isOpeningNayapayModal && e.target === document.getElementById('nayapayContactModal')) {
            closeNayapayModal();
        }
    });

    // Setup Nayapay contact form
    initPaymentSection();

    // Mobile navigation toggle
    const navToggle = document.getElementById('navToggle');
    const navMenu = document.getElementById('navMenu');
    const navOverlay = document.getElementById('navOverlay');

    // Mobile back button logic
    const navCloseBtn = document.querySelector('.nav-close-btn');

    if (navToggle && navMenu) {
        const mobileNavQuery = window.matchMedia('(max-width: 1024px)');

        const updateMenuAriaState = (isOpen) => {
            if (!navMenu) return;
            const shouldHide = mobileNavQuery.matches ? !isOpen : false;
            if (shouldHide) {
                // Remove focus from any focused element inside the menu before hiding
                const focusedElement = navMenu.querySelector(':focus');
                if (focusedElement) {
                    focusedElement.blur();
                }
                navMenu.setAttribute('inert', '');
                navMenu.setAttribute('aria-hidden', 'true');
            } else {
                navMenu.removeAttribute('inert');
                navMenu.setAttribute('aria-hidden', 'false');
            }
        };

        const openMenu = () => {
            navMenu.classList.add('active');
            document.body.classList.add('nav-open');
            navToggle.classList.add('is-active');
            navToggle.setAttribute('aria-expanded', 'true');
            if (navOverlay) navOverlay.classList.add('visible');
            updateMenuAriaState(true);
        };

        const closeMenu = () => {
            navMenu.classList.remove('active');
            document.body.classList.remove('nav-open');
            navToggle.classList.remove('is-active');
            navToggle.setAttribute('aria-expanded', 'false');
            if (navOverlay) navOverlay.classList.remove('visible');
            updateMenuAriaState(false);
        };

        closeMobileMenuHandler = closeMenu;

        navToggle.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();

            if (navMenu.classList.contains('active')) {
                closeMenu();
            } else {
                openMenu();
            }
        });

        if (navOverlay) {
            navOverlay.addEventListener('click', closeMenu);
        }

        if (navCloseBtn) {
            navCloseBtn.addEventListener('click', (e) => {
                e.preventDefault();
                closeMenu();
            });
        }

        document.addEventListener('click', (e) => {
            if (navMenu.classList.contains('active') &&
                !navToggle.contains(e.target) &&
                !navMenu.contains(e.target)) {
                closeMenu();
            }
        });

        const menuLinks = navMenu.querySelectorAll('a');
        menuLinks.forEach(link => {
            link.addEventListener('click', closeMenu);
        });

        const handleViewportChange = (event) => {
            if (!event.matches) {
                closeMenu();
            } else {
                updateMenuAriaState(navMenu.classList.contains('active'));
            }
        };

        updateMenuAriaState(false);

        if (typeof mobileNavQuery.addEventListener === 'function') {
            mobileNavQuery.addEventListener('change', handleViewportChange);
        } else if (typeof mobileNavQuery.addListener === 'function') {
            mobileNavQuery.addListener(handleViewportChange);
        }
    }

    // Contact form with improved handling
    if (contactForm) {
        // Remove any existing event listeners
        contactForm.removeEventListener('submit', handleContactForm);
        // Add fresh event listener
        contactForm.addEventListener('submit', handleContactForm);
    }

    // Smooth scrolling for navigation
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const href = this.getAttribute('href');
            // Ignore non-section anchors like "#" and the profile link (handled separately)
            if (!href || href === '#' || href === '#profile') {
                return;
            }
            const target = document.querySelector(href);
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });

                // Close mobile menu after navigation
                if (typeof closeMobileMenuHandler === 'function' && navMenu && navMenu.classList.contains('active')) {
                    closeMobileMenuHandler();
                }
            }
        });
    });
}

// Scroll to products section
// Hero Slideshow Functionality
let currentSlideIndex = 0;
let slideInterval;
let heroInitialized = false;

function initHeroSlideshow() {
    if (heroInitialized) return;
    heroInitialized = true;
    const slides = document.querySelectorAll('.hero-slide');
    const dots = document.querySelectorAll('.dot');

    if (slides.length === 0) return;

    // Show a specific slide (with older-browser-friendly loops)
    function showSlide(index) {
        if (index < 0 || index >= slides.length) {
            index = 0;
        }

        for (let i = 0; i < slides.length; i++) {
            slides[i].classList.remove('active');
        }

        for (let i = 0; i < dots.length; i++) {
            dots[i].classList.remove('active');
        }

        slides[index].classList.add('active');
        if (dots[index]) {
            dots[index].classList.add('active');
        }

        currentSlideIndex = index;
    }

    // Auto-advance slides
    function nextSlide() {
        const nextIndex = (currentSlideIndex + 1) % slides.length;
        showSlide(nextIndex);
    }

    // Start auto-play
    function startSlideshow() {
        if (slideInterval) {
            clearInterval(slideInterval);
        }
        if (slides.length > 1) {
            slideInterval = setInterval(nextSlide, 5000); // Change slide every 5 seconds
        }
    }

    // Stop auto-play
    function stopSlideshow() {
        if (slideInterval) {
            clearInterval(slideInterval);
        }
    }

    // Restart auto-play
    function restartSlideshow() {
        stopSlideshow();
        startSlideshow();
    }

    // Initialize first slide
    showSlide(0);
    startSlideshow();

    // Pause on hover
    const heroSection = document.querySelector('.hero');
    if (heroSection) {
        heroSection.addEventListener('mouseenter', stopSlideshow);
        heroSection.addEventListener('mouseleave', startSlideshow);
    }

    // Make functions globally available
    window.changeSlide = function (direction) {
        const newIndex = (currentSlideIndex + direction + slides.length) % slides.length;
        showSlide(newIndex);
        restartSlideshow();
    };

    window.currentSlide = function (index) {
        showSlide(index - 1); // Convert to 0-based index
        restartSlideshow();
    };
}

// Initialize slideshow when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initHeroSlideshow);
} else {
    initHeroSlideshow();
}

function scrollToProducts() {
    document.getElementById('products').scrollIntoView({
        behavior: 'smooth'
    });
}

// Proceed to checkout
function proceedToCheckout() {
    if (cart.length === 0) {
        showNotification('Your cart is empty!', 'error');
        return;
    }

    // Sync auth state first
    syncAuthState();

    // Check if user is authenticated - check both currentUser and Firebase auth
    let user = currentUser || (typeof getCurrentUser === 'function' ? getCurrentUser() : null);

    // If still no user, wait a moment and check again (for auth state propagation)
    if (!user) {
        // Wait 500ms and check again
        setTimeout(() => {
            syncAuthState();
            user = currentUser || (typeof getCurrentUser === 'function' ? getCurrentUser() : null);

            if (!user) {
                showNotification('Please login or signup to proceed with checkout', 'info');
                openLoginModal();
                return;
            }

            // User is authenticated, proceed to checkout
            // Mark user as having proceeded to checkout
            if (user && typeof markUserProceededToCheckout === 'function') {
                markUserProceededToCheckout(user.uid).catch(err => {
                    console.error('Error marking user checkout:', err);
                });
            }

            cartModal.style.display = 'none';
            const paymentSection = document.getElementById('payment');
            if (paymentSection) {
                paymentSection.style.display = 'block';
                paymentSection.scrollIntoView({
                    behavior: 'smooth'
                });
            }
        }, 500);
        return;
    }

    // Ensure currentUser is set
    if (!currentUser && user) {
        currentUser = user;
        updateNavigationAuth(user);
    }

    // Mark user as having proceeded to checkout
    if (user && typeof markUserProceededToCheckout === 'function') {
        markUserProceededToCheckout(user.uid).catch(err => {
            console.error('Error marking user checkout:', err);
        });
    }

    cartModal.style.display = 'none';
    const paymentSection = document.getElementById('payment');
    if (paymentSection) {
        paymentSection.style.display = 'block';
        paymentSection.scrollIntoView({
            behavior: 'smooth'
        });
    }
}

function initPaymentSection() {
    const paymentOption = document.getElementById('paymentOption');
    if (paymentOption) {
        // Ensure the verify button has the correct onclick if not set in HTML
        const verifyBtn = paymentOption.querySelector('.verify-btn');
        if (verifyBtn && !verifyBtn.getAttribute('onclick')) {
            verifyBtn.setAttribute('onclick', 'verifyPayment()');
        }
    }

    const nayapayForm = document.getElementById('nayapayContactForm');
    if (nayapayForm) {
        nayapayForm.removeEventListener('submit', submitNayapayForm);
        nayapayForm.addEventListener('submit', submitNayapayForm);
    }
}

// Verify payment via WhatsApp - Show contact form instead
window.verifyPayment = function() {
    if (cart.length === 0) {
        showNotification('Your cart is empty!', 'error');
        return;
    }

    fillNayapayFormWithUserInfo();

    // Set guard flag to prevent the window click handler (which checks for
    // clicks outside the modal) from firing on the same event that opened it.
    isOpeningNayapayModal = true;

    const nayapayModal = document.getElementById('nayapayContactModal');
    if (nayapayModal) {
        nayapayModal.style.display = 'block';
        nayapayModal.style.visibility = 'visible';
    }

    // Reset guard flag after a safe window to allow normal click-outside-to-close
    setTimeout(() => {
        isOpeningNayapayModal = false;
    }, 200);
}

function fillNayapayFormWithUserInfo() {
    const user = currentUser || (typeof getCurrentUser === 'function' ? getCurrentUser() : null);
    if (!user) return;

    const nameInput = document.getElementById('nayapayName');
    const emailInput = document.getElementById('nayapayEmail');

    if (nameInput) {
        let name = '';
        const profileNameEl = document.getElementById('profileName');
        if (profileNameEl && profileNameEl.textContent) {
            const text = profileNameEl.textContent.trim();
            if (text && text !== 'Loading...') {
                name = text;
            }
        }
        nameInput.value = name || user.displayName || nameInput.value || '';
    }

    if (emailInput && user.email) {
        emailInput.value = user.email;
    }
}

// Handle Nayapay contact form submission
function submitNayapayForm(e) {
    e.preventDefault();

    // Check if cart is empty
    if (cart.length === 0) {
        showNotification('Your cart is empty!', 'error');
        closeNayapayModal();
        return;
    }

    // Throttling check
    const now = Date.now();
    if (now - lastWhatsAppCall < WHATSAPP_THROTTLE_TIME) {
        showNotification('Please wait a moment before trying again', 'info');
        return;
    }
    lastWhatsAppCall = now;

    // Get form values
    const name = document.getElementById('nayapayName').value.trim();
    const email = document.getElementById('nayapayEmail').value.trim();
    const phone = document.getElementById('nayapayPhone').value.trim();
    const address = document.getElementById('nayapayAddress').value.trim();
    const transactionId = document.getElementById('nayapayTransactionId').value.trim();

    // Validate form fields
    if (!name || !email || !phone || !address || !transactionId) {
        showNotification('Please fill in all required fields!', 'error');
        return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        showNotification('Please enter a valid email address!', 'error');
        return;
    }

    // Calculate totals
    const productsTotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const subtotal = productsTotal + SHIPPING_FEE;
    const total = subtotal;

    const orderDetails = cart.map(item =>
        `${item.name} x${item.quantity} = $${(item.price * item.quantity).toLocaleString()}`
    ).join('\n');

    const message = `Hi! I want to verify my Zelle payment for the following order:

📦 ORDER DETAILS:
${orderDetails}

💰 PRICING:
Products: $${productsTotal.toLocaleString()}
Shipping: $${SHIPPING_FEE.toLocaleString()}
Subtotal: $${subtotal.toLocaleString()}
Total Amount: $${total.toLocaleString()}

💳 PAYMENT DETAILS:
Payment Method: Zelle
Account Number: 732-789-7999
Transaction ID: ${transactionId}

👤 CUSTOMER DETAILS:
Name: ${name}
Email: ${email}
Phone: ${phone}
Address: ${address}

Please confirm my payment and process my order. Thank you!`;

    const whatsappUrl = `https://wa.me/923241126260?text=${encodeURIComponent(message)}`;

    // Always save order first, then open WhatsApp
    try {
        // Save order - get user ID from currentUser or Firebase auth
        const user = currentUser || (typeof getCurrentUser === 'function' ? getCurrentUser() : null);
        const now = Date.now();
        const orderData = {
            id: now.toString(),
            date: new Date(now).toISOString(),
            createdAt: now, // Add timestamp for immediate display
            userId: user ? user.uid : null,
            customer: { name, email, phone, address },
            items: [...cart],
            paymentMethod: 'Zelle',
            transactionId: transactionId,
            productsTotal,
            shipping: SHIPPING_FEE,
            total,
            status: 'pending',
            paymentSent: true // Mark that payment has been sent
        };
        // Update currentUser if we just got it
        if (!currentUser && user) {
            currentUser = user;
        }
        // Mark user as having proceeded to checkout
        if (user && typeof markUserProceededToCheckout === 'function') {
            markUserProceededToCheckout(user.uid).catch(err => {
                console.error('Error marking user checkout:', err);
            });
        }

        // Always save and clear regardless of WhatsApp success
        saveOrder(orderData);
        clearCartAfterPayment();
        document.getElementById('nayapayContactForm').reset();
        closeNayapayModal();
        showNotification('Payment verification sent to WhatsApp!', 'success');

        // Open WhatsApp - use location.href on mobile to bypass popup blockers
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        if (isMobile) {
            // Direct redirect works reliably on mobile without popup blocker issues
            window.location.href = whatsappUrl;
        } else {
            const newWindow = window.open(whatsappUrl, '_blank');
            if (!newWindow) {
                // Fallback for desktop popup blockers
                window.location.href = whatsappUrl;
            }
        }
    } catch (error) {
        console.error('Error processing order/opening WhatsApp:', error);
        showNotification('Error processing order. Please try again.', 'error');
        createWhatsAppFallback(whatsappUrl);
    }
}

// Close Nayapay contact modal
function closeNayapayModal() {
    const nayapayModal = document.getElementById('nayapayContactModal');
    if (nayapayModal) {
        nayapayModal.style.display = 'none';
        nayapayModal.style.visibility = 'hidden';
    }
}


// Handle contact form submission
function handleContactForm(e) {
    e.preventDefault();

    // Throttling check
    const now = Date.now();
    if (now - lastWhatsAppCall < WHATSAPP_THROTTLE_TIME) {
        showNotification('Please wait a moment before trying again', 'info');
        return;
    }
    lastWhatsAppCall = now;

    // Validate form fields
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const address = document.getElementById('address').value.trim();
    const hoodie = document.getElementById('hoodie').value;
    const message = document.getElementById('message').value.trim() || 'No additional message';

    // Check if required fields are filled
    if (!name || !email || !phone || !address || !hoodie) {
        showNotification('Please fill in all required fields!', 'error');
        return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        showNotification('Please enter a valid email address!', 'error');
        return;
    }

    const whatsappMessage = `Hi! I'm interested in your clothing.

👤 Name: ${name}
📧 Email: ${email}
📱 Phone: ${phone}
📍 Address: ${address}
👕 Interested in: ${hoodie}
💬 Message: ${message}

Please provide more details about this product. Thank you!`;

    const whatsappUrl = `https://wa.me/923241126260?text=${encodeURIComponent(whatsappMessage)}`;

    // Try to open WhatsApp with better error handling
    try {
        const newWindow = window.open(whatsappUrl, '_blank');
        if (newWindow) {
            // Reset form only if WhatsApp opened successfully
            contactForm.reset();
            showNotification('Message sent to WhatsApp!', 'success');
        } else {
            // Fallback if popup was blocked
            showNotification('Please allow popups or click the link manually', 'error');
            // Create a clickable link as fallback
            createWhatsAppFallback(whatsappUrl);
        }
    } catch (error) {
        console.error('Error opening WhatsApp:', error);
        showNotification('Error opening WhatsApp. Please try again.', 'error');
        createWhatsAppFallback(whatsappUrl);
    }
}

// Create WhatsApp fallback link when popup is blocked
function createWhatsAppFallback(whatsappUrl) {
    // Remove existing fallback if any
    const existingFallback = document.querySelector('.whatsapp-fallback');
    if (existingFallback) {
        existingFallback.remove();
    }

    const fallback = document.createElement('div');
    fallback.className = 'whatsapp-fallback';
    fallback.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: white;
        padding: 2rem;
        border-radius: 15px;
        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        z-index: 3000;
        text-align: center;
        max-width: 400px;
        width: 90%;
    `;

    fallback.innerHTML = `
        <h3 style="margin-bottom: 1rem; color: #2c3e50;">Open WhatsApp</h3>
        <p style="margin-bottom: 1.5rem; color: #666;">Click the button below to open WhatsApp:</p>
        <a href="${whatsappUrl}" target="_blank" style="
            display: inline-block;
            background: #25d366;
            color: white;
            padding: 1rem 2rem;
            text-decoration: none;
            border-radius: 50px;
            font-weight: 600;
            margin-bottom: 1rem;
        ">
            <i class="fab fa-whatsapp"></i> Open WhatsApp
        </a>
        <br>
        <button onclick="this.parentElement.remove()" style="
            background: #e74c3c;
            color: white;
            border: none;
            padding: 0.5rem 1rem;
            border-radius: 5px;
            cursor: pointer;
        ">Close</button>
    `;

    document.body.appendChild(fallback);

    // Auto-remove after 10 seconds
    setTimeout(() => {
        if (fallback.parentElement) {
            fallback.remove();
        }
    }, 10000);
}

// Show notification
function showNotification(message, type = 'info') {
    // Remove existing notifications
    const existingNotification = document.querySelector('.notification');
    if (existingNotification) {
        existingNotification.remove();
    }

    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: ${type === 'success' ? '#27ae60' : type === 'error' ? '#e74c3c' : '#3498db'};
        color: white;
        padding: 1rem 2rem;
        border-radius: 8px;
        box-shadow: 0 4px 15px rgba(0,0,0,0.2);
        z-index: 3000;
        animation: slideIn 0.3s ease;
        font-weight: 500;
    `;

    notification.textContent = message;
    document.body.appendChild(notification);

    // Add slide in animation
    const style = document.createElement('style');
    style.textContent = `
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
    `;
    document.head.appendChild(style);

    // Remove notification after 3 seconds
    setTimeout(() => {
        notification.style.animation = 'slideIn 0.3s ease reverse';
        setTimeout(() => {
            notification.remove();
            style.remove();
        }, 300);
    }, 3000);
}

// Navbar scroll effect
window.addEventListener('scroll', function () {
    const navbar = document.querySelector('.navbar');
    if (window.scrollY > 100) {
        navbar.style.background = 'rgba(255, 255, 255, 0.98)';
        navbar.style.boxShadow = '0 2px 30px rgba(0, 0, 0, 0.15)';
    } else {
        navbar.style.background = 'rgba(255, 255, 255, 0.95)';
        navbar.style.boxShadow = '0 2px 20px rgba(0, 0, 0, 0.1)';
    }
});

// Add loading animation for images
document.addEventListener('DOMContentLoaded', function () {
    const productImages = document.querySelectorAll('.product-image');
    productImages.forEach((img, index) => {
        img.style.animationDelay = `${index * 0.1}s`;
        img.classList.add('fade-in');
    });
});

// Add CSS for fade-in animation
const fadeInStyle = document.createElement('style');
fadeInStyle.textContent = `
    .fade-in {
        animation: fadeInUp 0.6s ease forwards;
        opacity: 0;
        transform: translateY(30px);
    }
    
    @keyframes fadeInUp {
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
`;
document.head.appendChild(fadeInStyle);

// Add intersection observer for scroll animations
const observerOptions = {
    threshold: 0.1,
    rootMargin: '0px 0px -50px 0px'
};

const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            entry.target.classList.add('animate-in');
        }
    });
}, observerOptions);

// ============================================
// AUTH LOADING OVERLAY HELPERS
// ============================================
function showAuthLoader(message) {
    const overlay = document.getElementById('authLoadingOverlay');
    const text = document.getElementById('authLoadingText');
    if (!overlay) return;
    if (text) text.textContent = message || 'Signing you in\u2026';
    overlay.classList.remove('hiding');
    overlay.style.display = 'flex';
}

function hideAuthLoader() {
    const overlay = document.getElementById('authLoadingOverlay');
    if (!overlay) return;
    overlay.classList.add('hiding');
    // Wait for fade-out animation (0.4s), then fully hide
    setTimeout(() => {
        overlay.style.display = 'none';
        overlay.classList.remove('hiding');
    }, 420);
}

// ============================================
// AUTHENTICATION HANDLERS
// ============================================

// Helper function to ensure currentUser is synced with Firebase auth
function syncAuthState(forceSync = false) {
    if (typeof getCurrentUser === 'function') {
        const user = getCurrentUser();
        if (user) {
            // Only update if user changed or forced sync
            const userChanged = !currentUser || currentUser.uid !== user.uid;

            // Always load profile/orders on initial load (when currentUser is null) or when user changed
            if (userChanged || forceSync || !currentUser) {
                // Update currentUser to the fresh user object from Firebase
                currentUser = user;

                // Log for debugging
                console.log('Auth state synced - User:', user.email, 'UID:', user.uid);

                // Ensure user exists in database
                if (typeof ensureUserInDatabase === 'function') {
                    ensureUserInDatabase(user).catch(err => {
                        console.error('Error ensuring user in database:', err);
                    });
                }

                updateNavigationAuth(user);

                // Check if admin - use cached result to avoid repeated Firestore reads
                checkAdminRoleCached(user.uid, (isAdmin) => {
                    if (isAdmin) {
                        hideProfile();
                    } else {
                        loadUserProfile(user);
                        loadUserOrders(user.uid);
                    }
                });
            }
        } else if (!user && currentUser) {
            // User logged out - clear cache and state
            adminRoleCache = null; // Reset so next login re-checks role
            currentUser = null;
            updateNavigationAuth(null);
            hideProfile();

            // Clear profile loading states
            const profileName = document.getElementById('profileName');
            const profileEmail = document.getElementById('profileEmail');
            const ordersList = document.getElementById('userOrdersList');

            if (profileName) profileName.textContent = 'Loading...';
            if (profileEmail) profileEmail.textContent = 'Loading...';
            if (ordersList) {
                ordersList.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading orders...</div>';
            }
        } else if (!user && !currentUser) {
            // Ensure navigation is updated even when both are null
            // This ensures login/signup buttons are shown on initial load
            updateNavigationAuth(null);
            hideProfile();
        }
    } else {
        // If getCurrentUser is not available, ensure default state shows login/signup
        if (!currentUser) {
            updateNavigationAuth(null);
        }
    }
}

// Initialize authentication state listener
function initAuth() {
    // Check for Google redirect result first (handles redirect flow)
    // This must run before onAuthStateChanged to prevent race conditions
    if (typeof getGoogleSignInResult === 'function') {
        getGoogleSignInResult()
            .then((result) => {
                if (result && result.user) {
                    // User signed in via redirect
                    console.log('✅ Google sign-in via redirect successful, user:', result.user.email);
                    // Mark login time to prevent sync from interfering
                    lastLoginTime = Date.now();

                    // Set currentUser immediately
                    currentUser = result.user;
                    updateNavigationAuth(currentUser);

                    // Close any open modals
                    const loginModal = document.getElementById('loginModal');
                    const signupModal = document.getElementById('signupModal');
                    if (loginModal) loginModal.style.display = 'none';
                    if (signupModal) signupModal.style.display = 'none';

                    // Use cached admin check — no extra Firestore reads after first login
                    checkAdminRoleCached(currentUser.uid, (isAdmin) => {
                        if (isAdmin) {
                            hideProfile();
                        } else {
                            loadUserProfile(currentUser);
                            loadUserOrders(currentUser.uid);
                            setTimeout(() => {
                                showNotification('Google sign-in successful!', 'success');
                            }, 300);
                        }
                    });
                } else {
                    // No redirect result - normal if no Google sign-in happened
                    console.log('ℹ️ No Google redirect result (normal if no sign-in occurred)');
                }
            })
            .catch((error) => {
                // Log all errors for debugging
                console.error('❌ Error in Google redirect result handler:', error);
                if (error.code === 'auth/operation-not-allowed') {
                    showNotification('Google sign-in is not enabled. Please contact administrator.', 'error');
                } else if (error.code === 'auth/unauthorized-domain') {
                    showNotification('Google sign-in is not authorized for this domain.', 'error');
                } else {
                    // Only show error for real problems, not "no redirect happened"
                    if (error && error.code !== 'auth/no-redirect') {
                        console.error('Google redirect sign-in error:', error);
                        showNotification('Error signing in with Google. Please try again.', 'error');
                    }
                }
            });
    }

    // Listen for auth state changes FIRST - this ensures profile loads on page refresh
    if (typeof onAuthStateChanged === 'function') {
        onAuthStateChanged((user) => {
            console.log('Auth state changed - User:', user ? user.email : 'null', 'UID:', user ? user.uid : 'null');

            if (user) {
                // User is logged in - ensure user exists in database
                if (typeof ensureUserInDatabase === 'function') {
                    ensureUserInDatabase(user).catch(err => {
                        console.error('Error ensuring user in database:', err);
                    });
                }

                // User is logged in - check if admin (cached)
                currentUser = user;
                updateNavigationAuth(user);

                checkAdminRoleCached(user.uid, (isAdmin) => {
                    if (isAdmin) {
                        hideProfile();
                    } else {
                        loadUserProfile(user);
                        loadUserOrders(user.uid);
                    }
                });
            } else {
                // User is logged out - clear cache and everything
                adminRoleCache = null;
                currentUser = null;
                updateNavigationAuth(null);
                hideProfile();

                // Clear profile data but keep it hidden (no loading state visible)
                const profileName = document.getElementById('profileName');
                const profileEmail = document.getElementById('profileEmail');
                const ordersList = document.getElementById('userOrdersList');

                // Reset to default state (but profile is hidden, so user won't see it)
                if (profileName) profileName.textContent = 'Loading...';
                if (profileEmail) profileEmail.textContent = 'Loading...';
                if (ordersList) {
                    ordersList.innerHTML = '';
                }
            }
        });
    }

    // Also call syncAuthState to handle initial load (if user is already logged in on page refresh)
    // This ensures profile loads even if onAuthStateChanged hasn't fired yet or fires later
    // Use a delay to let onAuthStateChanged fire first, then sync if needed
    setTimeout(() => {
        // Always check current user state and sync if needed (even if currentUser is set)
        // This ensures profile loads correctly on page refresh
        if (typeof getCurrentUser === 'function') {
            const user = getCurrentUser();
            if (user) {
                // If user exists but currentUser is not set, or user changed, sync
                if (!currentUser || (currentUser && currentUser.uid !== user.uid)) {
                    syncAuthState(true);
                }
            } else if (!user && currentUser) {
                // User logged out - clear state
                currentUser = null;
                updateNavigationAuth(null);
                hideProfile();
            }
        }
    }, 800);

    // Ensure navigation is updated on initial load (show login/signup if no user)
    setTimeout(() => {
        if (!currentUser) {
            updateNavigationAuth(null);
            hideProfile();
        }
    }, 1000);

    // NOTE: The periodic setInterval sync has been removed.
    // Firebase's onAuthStateChanged listener above already handles ALL auth state
    // changes in real-time — polling is redundant and wastes Firestore reads.
}

// Update navigation based on auth state
function updateNavigationAuth(user) {
    const navProfile = document.getElementById('navProfile');
    const navLogin = document.getElementById('navLogin');
    const navSignup = document.getElementById('navSignup');
    const navLogout = document.getElementById('navLogout');

    if (user) {
        // User is logged in
        if (navProfile) navProfile.style.display = 'block';
        if (navLogout) navLogout.style.display = 'block';
        if (navLogin) navLogin.style.display = 'none';
        if (navSignup) navSignup.style.display = 'none';
    } else {
        // User is not logged in
        if (navProfile) navProfile.style.display = 'none';
        if (navLogout) navLogout.style.display = 'none';
        if (navLogin) navLogin.style.display = 'block';
        if (navSignup) navSignup.style.display = 'block';
    }
}

// Helper: close mobile nav menu if open (used when opening modals/profile)
function closeMobileNavIfOpen() {
    const navMenu = document.getElementById('navMenu');
    const navToggle = document.getElementById('navToggle');
    const navOverlay = document.getElementById('navOverlay');

    if (navMenu && navMenu.classList.contains('active')) {
        navMenu.classList.remove('active');
        document.body.classList.remove('nav-open');
        if (navToggle) {
            navToggle.classList.remove('is-active');
            navToggle.setAttribute('aria-expanded', 'false');
        }
        if (navOverlay) {
            navOverlay.classList.remove('visible');
        }

        // Fix accessibility: remove focus from any focused element inside the menu before hiding
        const focusedElement = navMenu.querySelector(':focus');
        if (focusedElement) {
            focusedElement.blur();
        }

        // Use inert to prevent focus and hide from AT
        navMenu.setAttribute('inert', '');
        navMenu.setAttribute('aria-hidden', 'true');
    }
}

// Open login modal
function openLoginModal() {
    closeSignupModal();
    closeMobileNavIfOpen();
    const loginModal = document.getElementById('loginModal');
    if (loginModal) {
        loginModal.style.display = 'block';
        loginModal.style.visibility = 'visible';
    }
    const loginError = document.getElementById('loginError');
    if (loginError) {
        loginError.style.display = 'none';
        loginError.textContent = '';
    }
}

// Close login modal
function closeLoginModal() {
    const loginModal = document.getElementById('loginModal');
    if (loginModal) {
        loginModal.style.display = 'none';
        loginModal.style.visibility = 'hidden';
    }
    const loginForm = document.getElementById('loginForm');
    if (loginForm) loginForm.reset();
    // Ensure body is not blocked
    document.body.classList.remove('nav-open');
    document.body.style.overflow = '';
}

// Open signup modal
function openSignupModal() {
    closeLoginModal();
    closeMobileNavIfOpen();
    const signupModal = document.getElementById('signupModal');
    if (signupModal) {
        signupModal.style.display = 'block';
        signupModal.style.visibility = 'visible';
    }
    const signupError = document.getElementById('signupError');
    if (signupError) {
        signupError.style.display = 'none';
        signupError.textContent = '';
    }
}

// Close signup modal
function closeSignupModal() {
    const signupModal = document.getElementById('signupModal');
    if (signupModal) {
        signupModal.style.display = 'none';
        signupModal.style.visibility = 'hidden';
    }
    const signupForm = document.getElementById('signupForm');
    if (signupForm) signupForm.reset();
    // Ensure body is not blocked
    document.body.classList.remove('nav-open');
    document.body.style.overflow = '';
}

// Switch to signup
function switchToSignup() {
    const loginModal = document.getElementById('loginModal');
    if (loginModal) {
        loginModal.style.display = 'none';
        loginModal.style.visibility = 'hidden';
    }
    // Small delay to ensure smooth transition
    setTimeout(() => {
        openSignupModal();
    }, 50);
}

// Switch to login
function switchToLogin() {
    const signupModal = document.getElementById('signupModal');
    if (signupModal) {
        signupModal.style.display = 'none';
        signupModal.style.visibility = 'hidden';
    }
    // Small delay to ensure smooth transition
    setTimeout(() => {
        openLoginModal();
    }, 50);
}

// Handle login form submission
document.getElementById('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const errorDiv = document.getElementById('loginError');

    errorDiv.textContent = '';
    errorDiv.style.display = 'none';

    // Show branded loading overlay immediately
    showAuthLoader('Signing you in\u2026');

    try {
        if (typeof signInUser === 'function') {
            const userCredential = await signInUser(email, password);
            // Update currentUser immediately after login
            if (userCredential && userCredential.user) {
                // Mark login time to prevent sync from interfering
                lastLoginTime = Date.now();

                currentUser = userCredential.user;
                updateNavigationAuth(currentUser);

                // Use cached admin check — no extra Firestore reads after first login
                checkAdminRoleCached(currentUser.uid, (isAdmin) => {
                    if (isAdmin) {
                        hideProfile();
                        closeLoginModal();
                        hideAuthLoader();
                    } else {
                        loadUserProfile(currentUser);
                        loadUserOrders(currentUser.uid);
                        setTimeout(() => {
                            closeLoginModal();
                            hideAuthLoader();
                            showNotification('Login successful!', 'success');
                        }, 200);
                    }
                });
            } else {
                hideAuthLoader();
                throw new Error('Login failed. Please try again.');
            }
        } else {
            hideAuthLoader();
            throw new Error('Authentication not available');
        }
    } catch (error) {
        hideAuthLoader();
        console.error('Login error:', error);
        errorDiv.textContent = error.message || 'Invalid email or password!';
        errorDiv.style.display = 'block';
    }
});

// Handle signup form submission
document.getElementById('signupForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const name = document.getElementById('signupName').value.trim();
    const email = document.getElementById('signupEmail').value.trim();
    const password = document.getElementById('signupPassword').value;
    const confirmPassword = document.getElementById('signupConfirmPassword').value;
    const errorDiv = document.getElementById('signupError');

    errorDiv.textContent = '';
    errorDiv.style.display = 'none';

    // Validate passwords match
    if (password !== confirmPassword) {
        errorDiv.textContent = 'Passwords do not match!';
        errorDiv.style.display = 'block';
        return;
    }

    // Validate password length
    if (password.length < 6) {
        errorDiv.textContent = 'Password must be at least 6 characters!';
        errorDiv.style.display = 'block';
        return;
    }

    // Show branded loading overlay
    showAuthLoader('Creating your account…');

    try {
        if (typeof signUpUser === 'function') {
            const userCredential = await signUpUser(email, password, name);
            // After signup, sign out user and redirect to login
            if (userCredential && userCredential.user) {
                // Sign out the user immediately after signup
                if (typeof signOutUser === 'function') {
                    await signOutUser();
                }

                // Clear currentUser and update navigation
                currentUser = null;
                updateNavigationAuth(null);

                // Hide profile
                hideProfile();

                // Close signup modal and open login modal
                closeSignupModal();
                hideAuthLoader();
                setTimeout(() => {
                    openLoginModal();
                    showNotification('Account created successfully! Please login to continue.', 'success');
                }, 200);
            } else {
                hideAuthLoader();
                throw new Error('Failed to create account. Please try again.');
            }
        } else {
            hideAuthLoader();
            throw new Error('Authentication not available');
        }
    } catch (error) {
        hideAuthLoader();
        console.error('Signup error:', error);
        errorDiv.textContent = error.message || 'Error creating account. Please try again.';
        errorDiv.style.display = 'block';
    }
});

// Handle Forgot Password
async function handleForgotPassword() {
    // Get email from login form if available, otherwise prompt the user
    const loginEmailInput = document.getElementById('loginEmail');
    let email = loginEmailInput ? loginEmailInput.value : '';

    if (!email) {
        email = prompt("Please enter your email address to reset your password:");
    }

    if (!email) {
        return; // User cancelled or didn't enter an email
    }

    showAuthLoader('Sending reset link\u2026');

    try {
        if (typeof window.auth !== 'undefined') {
            await window.auth.sendPasswordResetEmail(email);
            hideAuthLoader();
            showNotification(`Password reset link sent to ${email}`, 'success');
            closeLoginModal();
            closeSignupModal();
        } else {
            hideAuthLoader();
            throw new Error('Authentication not available');
        }
    } catch (error) {
        hideAuthLoader();
        console.error('Password reset error:', error);

        // Show error depending on which modal is open
        const loginErrorDiv = document.getElementById('loginError');
        const signupErrorDiv = document.getElementById('signupError');

        if (document.getElementById('loginModal').style.display === 'block' && loginErrorDiv) {
            loginErrorDiv.textContent = error.message || 'Error sending password reset email.';
            loginErrorDiv.style.display = 'block';
        } else if (document.getElementById('signupModal').style.display === 'block' && signupErrorDiv) {
            signupErrorDiv.textContent = error.message || 'Error sending password reset email.';
            signupErrorDiv.style.display = 'block';
        } else {
            showNotification(error.message || 'Error sending password reset email.', 'error');
        }
    }
}

// Handle Google sign-in
async function handleGoogleSignIn() {
    // Show branded loading overlay immediately
    showAuthLoader('Connecting to Google\u2026');

    try {
        if (typeof signInWithGoogle === 'function') {
            const userCredential = await signInWithGoogle();

            // If redirect was used, the page will reload and getGoogleSignInResult will handle it
            if (userCredential === undefined) {
                // Redirect was triggered, page will reload - keep loader showing
                return;
            }

            // Popup method succeeded
            if (userCredential && userCredential.user) {
                // Mark login time to prevent sync from interfering
                lastLoginTime = Date.now();

                currentUser = userCredential.user;
                updateNavigationAuth(currentUser);

                // Use cached admin check — no extra Firestore reads after first login
                checkAdminRoleCached(currentUser.uid, (isAdmin) => {
                    if (isAdmin) {
                        hideProfile();
                        closeLoginModal();
                        closeSignupModal();
                        hideAuthLoader();
                    } else {
                        loadUserProfile(currentUser);
                        loadUserOrders(currentUser.uid);
                        setTimeout(() => {
                            closeLoginModal();
                            closeSignupModal();
                            hideAuthLoader();
                            showNotification('Google sign-in successful!', 'success');
                        }, 200);
                    }
                });
            } else {
                hideAuthLoader();
                throw new Error('Google sign-in failed. Please try again.');
            }
        } else {
            hideAuthLoader();
            throw new Error('Google sign-in not available');
        }
    } catch (error) {
        hideAuthLoader();
        console.error('Google sign-in error:', error);
        let errorMessage = error.message || 'Error signing in with Google';

        // Check if error is about redirect (which is normal and handled automatically)
        if (error.code === 'auth/web-storage-unsupported' ||
            (error.message && (error.message.includes('storage') || error.message.includes('cookie')))) {
            // Storage/cookie error - redirect method should be used automatically
            // Don't show error if redirect is happening
            if (typeof signInWithGoogle === 'function') {
                // Redirect should be triggered automatically, just show info message
                showNotification('Redirecting to Google for sign-in...', 'info');
                return; // Exit early - redirect will handle the rest
            }
        }

        // Provide helpful error messages for other errors
        if (error.code === 'auth/popup-blocked') {
            errorMessage = 'Popup blocked. Please allow popups for this site or try again. The page will redirect automatically.';
        } else if (error.code === 'auth/popup-closed-by-user') {
            errorMessage = 'Sign-in cancelled. Please try again.';
        } else if (error.code === 'auth/web-storage-unsupported') {
            // This error should trigger redirect automatically, but show message just in case
            errorMessage = 'Please enable cookies and localStorage in your browser settings, or the page will redirect automatically.';
        }

        showNotification(errorMessage, 'error');
    }
}

// Handle logout
async function handleLogout() {
    // Store current user before checking (to avoid race conditions)
    const userToCheck = currentUser;

    if (!userToCheck) {
        // Already logged out
        hideProfile();
        return;
    }

    // Show the overlay first, then yield to the browser via rAF so it
    // actually paints before any JS work begins. Without this, the browser
    // skips the repaint because the synchronous checkAdminRole call
    // blocks the rendering thread.
    showAuthLoader('Signing you out\u2026');

    requestAnimationFrame(() => {
        // Second rAF ensures the overlay frame is fully committed to the screen
        requestAnimationFrame(() => {
            // Check if user is admin - prevent logout from main website if admin
            if (typeof checkAdminRole === 'function') {
                checkAdminRole(userToCheck.uid, (isAdmin) => {
                    if (isAdmin) {
                        // Admin user - just hide profile on main website, don't logout
                        hideAuthLoader();
                        hideProfile();
                        updateNavigationAuth(null);

                        const profileName = document.getElementById('profileName');
                        const profileEmail = document.getElementById('profileEmail');
                        const ordersList = document.getElementById('userOrdersList');

                        if (profileName) profileName.textContent = 'Loading...';
                        if (profileEmail) profileEmail.textContent = 'Loading...';
                        if (ordersList) {
                            ordersList.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading orders...</div>';
                        }
                        return;
                    } else {
                        // Regular user - proceed with logout
                        performLogout();
                    }
                });
            } else {
                // Fallback
                performLogout();
            }
        });
    });
}

// Perform actual logout (separated function for reuse)
async function performLogout() {
    try {
        // Clear profile data immediately before logout to prevent loading state
        const profileName = document.getElementById('profileName');
        const profileEmail = document.getElementById('profileEmail');
        const ordersList = document.getElementById('userOrdersList');

        // Hide profile immediately
        hideProfile();

        // Clear profile data
        if (profileName) profileName.textContent = 'Loading...';
        if (profileEmail) profileEmail.textContent = 'Loading...';

        if (typeof signOutUser === 'function') {
            // IMPORTANT: Firebase Auth is shared across all browser tabs/windows
            // Signing out here will sign out from ALL tabs, including admin panel
            // This is expected Firebase Auth behavior
            await signOutUser();

            // Clear admin role cache and currentUser
            adminRoleCache = null;
            currentUser = null;
            updateNavigationAuth(null);

            // Clear orders list completely
            if (ordersList) {
                ordersList.innerHTML = '';
            }

            // Ensure profile is hidden
            hideProfile();

            hideAuthLoader();
            showNotification('Logged out successfully', 'info');
        } else {
            hideAuthLoader();
            throw new Error('Logout not available');
        }
    } catch (error) {
        hideAuthLoader();
        console.error('Logout error:', error);
        showNotification('Error logging out', 'error');
    }
}

// Load user profile
function loadUserProfile(user) {
    // Always use the user parameter first, then get fresh from Firebase auth
    // Never use currentUser as fallback as it might be stale or wrong user
    let actualUser = user;

    // If no user passed, get fresh from Firebase auth
    if (!actualUser && typeof getCurrentUser === 'function') {
        actualUser = getCurrentUser();
    }

    if (!actualUser) {
        console.warn('loadUserProfile called with no user');
        return;
    }

    // Show profile immediately while checking admin status
    const profileName = document.getElementById('profileName');
    const profileEmail = document.getElementById('profileEmail');
    const profileAvatar = document.getElementById('profileAvatar');

    // Always use email from the actualUser object passed (most reliable)
    const userEmail = actualUser.email || '';
    const userName = actualUser.displayName || userEmail || 'User';

    // Set email immediately from the user object (never from database profile or currentUser)
    if (profileEmail) {
        profileEmail.textContent = userEmail;
        console.log('Profile email set to:', userEmail);
    }
    if (profileName) {
        profileName.textContent = userName;
    }

    // Set profile avatar image
    if (profileAvatar) {
        const avatarImg = profileAvatar.querySelector('.profile-avatar-img');
        if (actualUser.photoURL && avatarImg) {
            // Use user's photo if available
            avatarImg.src = actualUser.photoURL;
            avatarImg.style.display = 'block';
        } else if (avatarImg) {
            // Use default users icon
            avatarImg.src = 'https://res.cloudinary.com/djxycuebj/image/upload/v1771862671/users_icon_r24eut.png';
            avatarImg.style.display = 'block';
        } else {
            // Fallback: create img element if it doesn't exist
            profileAvatar.innerHTML = `<img src="https://res.cloudinary.com/djxycuebj/image/upload/v1771862671/users_icon_r24eut.png" alt="Profile" class="profile-avatar-img" id="profileAvatarImg">`;
        }
    }

    // Log for debugging
    console.log('Loading profile for user:', actualUser.email, 'UID:', actualUser.uid);

    // Load additional profile data from database (only for name, never for email)
    // This is optional - profile already shows basic info from Firebase Auth immediately
    if (typeof getUserProfile === 'function') {
        getUserProfile(actualUser.uid, (profile) => {
            if (profile && profileName) {
                // Only update name from database, keep email from Firebase auth user object
                const dbName = profile.name || actualUser.displayName || userEmail;
                profileName.textContent = dbName;
            }

            // CRITICAL: Always ensure email is from the actualUser object, never from database
            if (profileEmail) {
                profileEmail.textContent = actualUser.email || userEmail;
                console.log('Profile email confirmed as:', actualUser.email || userEmail);
            }
        });
    }

    // Load user favorites
    loadUserFavorites(actualUser.uid);
}

// Load user orders with real-time status updates
function loadUserOrders(userId) {
    if (!userId) return;

    const ordersList = document.getElementById('userOrdersList');
    if (!ordersList) return;

    // Load orders immediately without admin check
    loadUserOrdersInternal(userId);
}

// Internal function to load user orders with real-time updates
function loadUserOrdersInternal(userId) {
    const ordersList = document.getElementById('userOrdersList');
    if (!ordersList) return;

    ordersList.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Loading orders...</div>';

    let userOrders = [];
    let allOrders = [];
    let userOrdersLoaded = false;
    let allOrdersLoaded = false;

    // Function to merge and display orders with real-time status updates
    function mergeAndDisplayOrders() {
        // Always display - don't wait for both to load
        // This ensures orders show immediately when available

        // Create a map of all orders for quick lookup
        const allOrdersMap = new Map();
        allOrders.forEach(order => {
            if (order && order.id) {
                allOrdersMap.set(order.id, order);
            }
        });

        // Prefer userOrders from userOrders/{userId}/orders
        let sourceOrders = Array.isArray(userOrders) ? userOrders : [];

        // Fallback: if userOrders is empty, derive orders from main orders by userId
        // This makes profile work even if userOrders documents were not created
        if ((!sourceOrders || sourceOrders.length === 0) && Array.isArray(allOrders) && allOrders.length > 0 && userId) {
            sourceOrders = allOrders.filter(order => order && order.userId === userId);
        }

        // Update source orders with status from main orders (real-time status from admin)
        const updatedOrders = sourceOrders.map(userOrder => {
            if (!userOrder || !userOrder.id) return null;

            const mainOrder = allOrdersMap.get(userOrder.id);
            if (mainOrder && mainOrder.status) {
                // Use status from main orders (updated by admin) - this ensures real-time updates
                // Normalize status to lowercase for consistency
                const updatedOrder = {
                    ...userOrder,
                    status: (mainOrder.status || userOrder.status || 'pending').toLowerCase()
                };
                return updatedOrder;
            }
            // If no main order found, use user order status (normalize to lowercase)
            return {
                ...userOrder,
                status: (userOrder.status || 'pending').toLowerCase()
            };
        }).filter(order => order !== null); // Remove any null entries

        // Show ALL orders including cancelled, completed, pending, and processing
        // Filter only invalid/empty statuses
        const validOrders = updatedOrders.filter(order =>
            order &&
            order.status &&
            typeof order.status === 'string' &&
            order.status.trim() !== ''
        );

        // Display orders with real-time status updates
        displayUserOrders(validOrders);
    }

    // Set up real-time listeners for orders
    if (typeof listenToUserOrders === 'function') {
        console.log('Setting up real-time listeners for user orders:', userId);

        // Listen to user-specific orders
        listenToUserOrders(userId, (orders) => {
            console.log('User orders updated:', orders?.length || 0, 'orders');
            userOrders = Array.isArray(orders) ? orders : [];
            userOrdersLoaded = true;
            mergeAndDisplayOrders();
        });

        // ONLY listen to all orders if user is admin (to avoid permission errors)
        checkAdminRoleCached(userId, (isAdmin) => {
            if (isAdmin && typeof listenToOrders === 'function') {
                console.log('Admin detected: Setting up listener for all orders');
                listenToOrders((orders) => {
                    allOrders = Array.isArray(orders) ? orders : [];
                    allOrdersLoaded = true;
                    mergeAndDisplayOrders();
                });
            } else {
                // Not an admin or function missing - skip global listener
                allOrdersLoaded = true;
                allOrders = [];
                mergeAndDisplayOrders();
            }
        });

        // Timeout fallback
        setTimeout(() => {
            if (!userOrdersLoaded) {
                userOrdersLoaded = true;
                userOrders = [];
                allOrdersLoaded = true;
                allOrders = [];
                mergeAndDisplayOrders();
            }
        }, 3000);
    } else {
        console.error('listenToUserOrders function not available');
        ordersList.innerHTML = '<div class="empty-state"><i class="fas fa-exclamation-triangle"></i><p>Unable to load orders. Please refresh the page.</p></div>';
    }
}

// Display user orders with real-time status
function displayUserOrders(orders) {
    const ordersList = document.getElementById('userOrdersList');
    const ordersSection = document.querySelector('.orders-section');

    if (!ordersList) return;

    // Always show orders section
    if (ordersSection) {
        ordersSection.style.display = 'block';
    }

    // Show ALL orders (cancelled, completed, pending, processing)
    // Don't filter - show all statuses so users can see real-time updates

    if (orders.length === 0) {
        ordersList.innerHTML = '<div class="empty-state"><i class="fas fa-shopping-bag"></i><p>No orders yet</p></div>';
        return;
    }

    // Helper function to safely convert date to Date object
    function parseOrderDate(dateValue) {
        if (!dateValue) return new Date(); // Return current date if no date provided

        // If it's a Firestore Timestamp object
        if (dateValue && typeof dateValue.toDate === 'function') {
            return dateValue.toDate();
        }

        // If it's a Firestore Timestamp with seconds/nanoseconds
        if (dateValue && typeof dateValue === 'object' && dateValue.seconds) {
            return new Date(dateValue.seconds * 1000 + (dateValue.nanoseconds || 0) / 1000000);
        }

        // If it's a number (timestamp in milliseconds)
        if (typeof dateValue === 'number') {
            return new Date(dateValue);
        }

        // If it's a string (ISO string or other format)
        if (typeof dateValue === 'string') {
            const parsed = new Date(dateValue);
            if (!isNaN(parsed.getTime())) {
                return parsed;
            }
        }

        // Fallback to current date if all else fails
        return new Date();
    }

    // Sort orders by date (newest first)
    const sortedOrders = orders.sort((a, b) => {
        const dateA = parseOrderDate(a.createdAt || a.date);
        const dateB = parseOrderDate(b.createdAt || b.date);
        return dateB.getTime() - dateA.getTime();
    });

    ordersList.innerHTML = sortedOrders.map(order => {
        const orderDate = parseOrderDate(order.createdAt || order.date);
        const formattedDate = orderDate.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        // Normalize status to lowercase for consistent display
        const normalizedStatus = (order.status || 'pending').toLowerCase();

        const statusColors = {
            pending: '#f59e0b',
            payment_verified: '#3b82f6',
            completed: '#10b981',
            cancelled: '#ef4444',
            processing: '#3b82f6'
        };

        const paymentSent = order.paymentSent === true ||
            (order.transactionId && order.transactionId.trim() !== '') ||
            (order.paymentMethod && order.paymentMethod.toUpperCase() !== 'COD');

        const baseColor = statusColors[normalizedStatus] || '#6b7280';

        // Status icons and labels
        const statusConfig = {
            pending: { icon: 'fa-clock', label: 'Pending' },
            payment_verified: { icon: 'fa-check-circle', label: 'Payment Verified' },
            completed: { icon: 'fa-check-double', label: 'Completed' },
            cancelled: { icon: 'fa-times-circle', label: 'Cancelled' },
            processing: { icon: 'fa-spinner fa-spin', label: 'Processing' }
        };

        const baseStatusInfo = statusConfig[normalizedStatus] || { icon: 'fa-circle', label: normalizedStatus.charAt(0).toUpperCase() + normalizedStatus.slice(1) };

        let displayColor = baseColor;
        let displayStatusInfo = baseStatusInfo;

        if (normalizedStatus === 'pending' && paymentSent) {
            displayColor = statusColors.payment_verified || '#3b82f6';
            displayStatusInfo = {
                icon: 'fa-clock',
                label: 'Payment Verification Pending'
            };
        }

        const itemsList = order.items.map(item => {
            const sizeDisplay = item.size ? `<span class="order-item-size-badge">${item.size}</span>` : '';
            return `<div class="order-item">
                <span>${item.name} ${sizeDisplay} x${item.quantity}</span>
                <span>$${(item.price * item.quantity).toLocaleString()}</span>
            </div>`;
        }).join('');

        return `
            <div class="order-card" data-order-id="${order.id}" data-order-status="${normalizedStatus}">
                <div class="order-header">
                    <div>
                        <h4>Order #${order.id}</h4>
                        <p class="order-date">${formattedDate}</p>
                    </div>
                    <div class="order-header-right">
                        <span class="order-status" style="background: ${displayColor}20; color: ${displayColor}; border: 2px solid ${displayColor}; padding: 0.5rem 1rem; border-radius: 6px; font-weight: 600; display: inline-flex; align-items: center; gap: 0.5rem;">
                            <i class="fas ${displayStatusInfo.icon}"></i>
                            ${displayStatusInfo.label}
                        </span>
                    </div>
                </div>
                <div class="order-details">
                    <div class="order-items">
                        ${itemsList}
                    </div>
                    <div class="order-footer">
                        <div class="order-totals">
                            <p>Products: $${order.productsTotal.toLocaleString()}</p>
                            <p>Shipping: $${order.shipping.toLocaleString()}</p>
                            <p class="order-total">Total: $${order.total.toLocaleString()}</p>
                        </div>
                        <div class="order-payment">
                            <p><strong>Payment:</strong> ${order.paymentMethod}</p>
                            ${order.transactionId ? `<p><strong>Transaction ID:</strong> ${order.transactionId}</p>` : ''}
                        </div>
                    </div>
                </div>
            </div >
            `;
    }).join('');

    // Set up event delegation for order card toggles
    // Remove any existing listener first to prevent duplicates
    const existingListener = ordersList._orderClickListener;
    if (existingListener) {
        ordersList.removeEventListener('click', existingListener);
    }

    // Create new listener
    const clickListener = function (e) {
        const header = e.target.closest('[data-action="toggle-order"]');
        if (!header) return;

        const orderCard = header.closest('.order-card');
        if (!orderCard) return;

        // Toggle expanded state
        orderCard.classList.toggle('expanded');
    };

    // Store listener reference and add it
    ordersList._orderClickListener = clickListener;
    ordersList.addEventListener('click', clickListener);
}

// Show profile section
function showProfile(scrollToProfile = true) {
    const profileSection = document.getElementById('profile');
    if (profileSection) {
        // Close mobile menu if open
        const navMenu = document.getElementById('navMenu');
        const navToggle = document.getElementById('navToggle');
        const navOverlay = document.getElementById('navOverlay');

        if (navMenu && navMenu.classList.contains('active')) {
            navMenu.classList.remove('active');
            if (navToggle) navToggle.classList.remove('is-active');
            if (navOverlay) navOverlay.classList.remove('visible');
        }

        // Ensure body is not blocked
        document.body.classList.remove('nav-open');
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.height = '';

        // Close any open modals
        const loginModal = document.getElementById('loginModal');
        const signupModal = document.getElementById('signupModal');
        if (loginModal) loginModal.style.display = 'none';
        if (signupModal) signupModal.style.display = 'none';

        // Reset all styles to default
        profileSection.style.display = 'block';
        profileSection.style.visibility = 'visible';
        profileSection.style.height = '';
        profileSection.style.minHeight = '';
        profileSection.style.padding = '';
        profileSection.style.margin = '';
        profileSection.style.overflow = '';
        profileSection.style.position = 'relative';
        profileSection.style.zIndex = '1';
        profileSection.style.pointerEvents = 'auto';

        // Only scroll to profile if explicitly requested (not on page load)
        if (scrollToProfile) {
            // Wait a moment for display to take effect, then scroll
            setTimeout(() => {
                if (profileSection) {
                    // Scroll to section with offset for navbar
                    const navbar = document.querySelector('.navbar');
                    const navHeight = navbar ? navbar.offsetHeight : 80;
                    const elementPosition = profileSection.getBoundingClientRect().top;
                    const offsetPosition = elementPosition + window.pageYOffset - navHeight - 20;

                    window.scrollTo({
                        top: Math.max(offsetPosition, 0),
                        behavior: "smooth"
                    });
                }
            }, 150);
        }
    }
}

// Hide profile section
function hideProfile() {
    const profileSection = document.getElementById('profile');
    if (profileSection) {
        profileSection.style.display = 'none';
        profileSection.style.visibility = 'hidden';
        profileSection.style.height = '0';
        profileSection.style.minHeight = '0';
        profileSection.style.padding = '0';
        profileSection.style.margin = '0';
        profileSection.style.overflow = 'hidden';
    }
}

// Handle profile link click
document.addEventListener('click', function (e) {
    const profileLink = e.target.closest('#navProfile') || e.target.closest('a[href="#profile"]');
    if (profileLink) {
        e.preventDefault();
        if (currentUser) {
            // User clicked profile link - scroll to profile
            showProfile(true);
        } else {
            openLoginModal();
            showNotification('Please login to view your profile', 'info');
        }
    }
});

// Handle anchor links with smooth scroll
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener('click', function (e) {
        const href = this.getAttribute('href');
        if (href === '#profile') {
            // Profile link is handled above
            return;
        }
        if (href !== '#' && href !== '#home' && document.querySelector(href)) {
            e.preventDefault();
            const target = document.querySelector(href);
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        }
    });
});

// Observe elements for animation (excluding product-card which is now always visible)
document.addEventListener('DOMContentLoaded', function () {
    const animateElements = document.querySelectorAll('.payment-option, .contact-info, .contact-form');
    animateElements.forEach(el => observer.observe(el));

    // Re-observe product cards after they're loaded from Firebase
    // This is handled in displayProducts() by adding animate-in class directly

    // Scroll to home on page load (unless there's a specific hash)
    const hash = window.location.hash;
    if (!hash || hash === '#home' || hash === '') {
        // Scroll to home section
        setTimeout(() => {
            const homeSection = document.getElementById('home');
            if (homeSection) {
                window.scrollTo({
                    top: 0,
                    behavior: 'instant'
                });
            }
        }, 100);
    }

    // Initialize authentication
    initAuth();
});

// Add animation styles
const animationStyle = document.createElement('style');
animationStyle.textContent = `
                .product - card {
            opacity: 1;
            transform: translateY(0);
            transition: all 0.6s ease;
        }
    
    .payment - option,
    .contact - info,
    .contact - form {
            opacity: 0;
            transform: translateY(50px);
            transition: all 0.6s ease;
        }
    
    .animate -in {
            opacity: 1!important;
            transform: translateY(0)!important;
        }
            `;
document.head.appendChild(animationStyle);

