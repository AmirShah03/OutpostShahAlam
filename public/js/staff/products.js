// ============================================
// PRODUCTS.JS - Complete Staff Products Management
// ============================================

const API_URL = window.location.origin;
let token = null;
let currentUser = null;

// Size & Image state
let sizes = [];
let editSizes = [];
let selectedImage = '';
let uploadedFile = null;
let uploadedImageData = null;

// ============================================
// INIT
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');
    
    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }
    
    // Add Boots and Tshirt to category filter if missing
    const catFilter = document.getElementById('productCategoryFilter');
    if (catFilter) {
        const existing = Array.from(catFilter.options).map(o => o.value);
        if (!existing.includes('Boots')) {
            const opt1 = document.createElement('option'); opt1.value = 'Boots'; opt1.textContent = 'Boots'; catFilter.appendChild(opt1);
        }
        if (!existing.includes('Tshirt')) {
            const opt2 = document.createElement('option'); opt2.value = 'Tshirt'; opt2.textContent = 'T-Shirt'; catFilter.appendChild(opt2);
        }
    }
    
    loadProducts();
    setupUpload();
    setupFormValidation();
    setupEditSizeOptions();
    
    document.getElementById('addProductForm').addEventListener('submit', handleAddProduct);
    document.getElementById('editProductForm').addEventListener('submit', handleEditProduct);
});

// ============================================
// LOGOUT
// ============================================
function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

// ============================================
// FORM VALIDATION
// ============================================
function setupFormValidation() {
    document.getElementById('prodPrice').addEventListener('input', function() {
        if (this.value < 0) this.value = 0;
    });
    document.getElementById('sizeStock').addEventListener('input', function() {
        if (this.value < 0) this.value = 0;
    });
}

// ============================================
// LOAD PRODUCTS - SHOWS STOCK FROM SIZES
// ============================================
async function loadProducts() {
    try {
        const search = document.getElementById('productSearch').value;
        const category = document.getElementById('productCategoryFilter').value;
        let url = `${API_URL}/api/products?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (category) url += `&category=${encodeURIComponent(category)}`;
        
        const response = await fetch(url);
        const data = await response.json();
        const products = data.items || [];
        const container = document.getElementById('productsList');
        
        if (products.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-box-open"></i>
                    <p>No products found</p>
                    <span>Click "Add Product" to create your first product</span>
                </div>
            `;
            return;
        }
        
        container.innerHTML = `
            <div class="staff-table-wrap">
                <table class="staff-table">
                    <thead>
                        <tr>
                            <th style="width:50px;">Image</th>
                            <th>Name</th>
                            <th>Category</th>
                            <th>Price</th>
                            <th>Sizes / Stock</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${products.map(product => {
                            let totalStock = 0;
                            let sizesHtml = '<span class="tbl-sub">—</span>';
                            if (product.sizes && product.sizes.length > 0) {
                                sizesHtml = product.sizes.map(s => {
                                    totalStock += parseInt(s.stock_quantity) || 0;
                                    return `<span class="size-tag">${s.size}: ${s.stock_quantity}</span>`;
                                }).join('');
                            }
                            const imgHtml = product.image_url
                                ? `<img src="${product.image_url}" alt="${product.name}" onerror="this.style.display='none'" style="width:40px;height:40px;object-fit:cover;border-radius:6px;">`
                                : `<span style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:#f0f0f0;border-radius:6px;color:#bbb;"><i class="fas fa-tshirt"></i></span>`;
                            const reserved = parseInt(product.reserved_stock, 10) || 0;
                            return `<tr>
                                <td style="text-align:center;">${imgHtml}</td>
                                <td><strong>${escapeHtml(product.name)}</strong><br><span class="tbl-sub">Stock: ${totalStock}${reserved > 0 ? ` · Reserved: ${reserved}` : ''}</span></td>
                                <td><span class="status-badge badge-warning" style="font-size:10px;">${product.category || 'Uncategorized'}</span></td>
                                <td><strong>RM ${parseFloat(product.price).toFixed(2)}</strong></td>
                                <td><div style="display:flex;gap:4px;flex-wrap:wrap;">${sizesHtml}</div></td>
                                <td class="tbl-actions">
                                    <button class="btn btn-edit" onclick="editProduct('${product.id}')"><i class="fas fa-edit"></i></button>
                                    <button class="btn btn-delete" onclick="deleteProduct('${product.id}')"><i class="fas fa-trash"></i></button>
                                </td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>`;
        
    } catch (error) {
        console.error('Error loading products:', error);
        document.getElementById('productsList').innerHTML = `
            <div class="empty-state" style="border-color:#e17055;">
                <i class="fas fa-exclamation-circle" style="color:#e17055;"></i>
                <p>Failed to load products</p>
                <span>Please refresh the page</span>
            </div>
        `;
    }
}

// ============================================
// SHOW / CLOSE MODAL
// ============================================
function showAddProductModal() {
    document.getElementById('addProductForm').reset();
    sizes = [];
    renderSizes();
    selectedImage = '';
    uploadedFile = null;
    uploadedImageData = null;
    document.getElementById('uploadPreview').style.display = 'none';
    document.getElementById('uploadArea').style.display = 'block';
    document.getElementById('imagePreviewContainer').style.display = 'none';
    document.getElementById('prodImageUrl').value = '';
    document.getElementById('imageFileInput').value = '';
    switchImageTab('url');
    document.getElementById('addProductModal').classList.add('active');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

// ============================================
// SIZE MANAGEMENT
// ============================================
function addSize() {
    const sizeSelect = document.getElementById('sizeSelect');
    const size = sizeSelect.value;
    const stock = parseInt(document.getElementById('sizeStock').value) || 0;
    const priceAdj = parseFloat(document.getElementById('sizePriceAdj').value) || 0;
    
    if (!size) {
        showNotification('Please select a size', 'error');
        return;
    }
    if (sizes.find(s => s.size === size)) {
        showNotification(`Size "${size}" already added!`, 'error');
        return;
    }
    sizes.push({ size, stock, priceAdj });
    renderSizes();
    document.getElementById('sizeStock').value = '';
    document.getElementById('sizePriceAdj').value = '';
    sizeSelect.value = 'M';
    showNotification(`Added ${size} with ${stock} stock`);
}

function removeSize(index) {
    const size = sizes[index].size;
    sizes.splice(index, 1);
    renderSizes();
    showNotification(`Removed ${size}`);
}

function renderSizes() {
    const container = document.getElementById('sizeList');
    if (sizes.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-boxes"></i>
                <p>No sizes added yet</p>
                <span>Add sizes below</span>
            </div>
        `;
        return;
    }
    let html = `
        <table class="size-table">
            <thead>
                <tr><th>Size</th><th>Stock</th><th>Extra Price</th><th style="text-align:center;">Action</th></tr>
            </thead>
            <tbody>
    `;
    sizes.forEach((s, index) => {
        html += `
            <tr>
                <td><strong>${s.size}</strong></td>
                <td>${s.stock}</td>
                <td>${s.priceAdj > 0 ? `RM ${s.priceAdj.toFixed(2)}` : '-'}</td>
                <td style="text-align:center;">
                    <button class="btn-remove-size" onclick="removeSize(${index})" title="Remove size">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    html += `</tbody></table>`;
    container.innerHTML = html;
}

// ============================================
// EDIT SIZE MANAGEMENT (stock can be changed per size)
// ============================================
function setupEditSizeOptions() {
    const source = document.getElementById('sizeSelect');
    const target = document.getElementById('editSizeSelect');
    if (!source || !target) return;
    target.innerHTML = source.innerHTML;
    target.value = 'M';
}

function renderEditSizes() {
    const container = document.getElementById('editSizeList');
    if (!container) return;

    if (editSizes.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-boxes"></i>
                <p>No sizes added yet</p>
                <span>Add sizes below</span>
            </div>
        `;
        return;
    }

    let html = `
        <table class="size-table">
            <thead>
                <tr><th>Size</th><th>Stock</th><th>Extra Price</th><th style="text-align:center;">Action</th></tr>
            </thead>
            <tbody>
    `;
    editSizes.forEach((s, index) => {
        html += `
            <tr>
                <td><strong>${escapeHtml(s.size)}</strong></td>
                <td><input type="number" min="0" value="${parseInt(s.stock, 10) || 0}" oninput="updateEditSize(${index}, 'stock', this.value)"></td>
                <td><input type="number" min="0" step="0.01" value="${parseFloat(s.priceAdj) || 0}" oninput="updateEditSize(${index}, 'priceAdj', this.value)"></td>
                <td style="text-align:center;">
                    <button type="button" class="btn-remove-size" onclick="removeEditSize(${index})" title="Remove size">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    html += `</tbody></table>`;
    container.innerHTML = html;
}

function updateEditSize(index, field, value) {
    if (!editSizes[index]) return;
    const number = field === 'stock' ? parseInt(value, 10) : parseFloat(value);
    editSizes[index][field] = isNaN(number) || number < 0 ? 0 : number;
}

function addEditSize() {
    const sizeSelect = document.getElementById('editSizeSelect');
    const size = sizeSelect.value;
    const stock = parseInt(document.getElementById('editSizeStock').value, 10) || 0;
    const priceAdj = parseFloat(document.getElementById('editSizePriceAdj').value) || 0;

    if (!size) {
        showNotification('Please select a size', 'error');
        return;
    }
    if (editSizes.find(s => s.size === size)) {
        showNotification(`Size "${size}" already added!`, 'error');
        return;
    }

    // No id = brand new size row; existing rows keep their id from the API
    editSizes.push({ size, stock: Math.max(stock, 0), priceAdj: Math.max(priceAdj, 0) });
    renderEditSizes();
    document.getElementById('editSizeStock').value = '';
    document.getElementById('editSizePriceAdj').value = '';
    sizeSelect.value = 'M';
    showNotification(`Added ${size} with ${Math.max(stock, 0)} stock`);
}

function removeEditSize(index) {
    const size = editSizes[index].size;
    editSizes.splice(index, 1);
    renderEditSizes();
    showNotification(`Removed ${size}`);
}

// ============================================
// IMAGE MANAGEMENT
// ============================================
function switchImageTab(tab) {
    document.querySelectorAll('.image-tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`.image-tab[data-tab="${tab}"]`).classList.add('active');
    document.querySelectorAll('.image-panel').forEach(p => p.style.display = 'none');
    document.getElementById(`imagePanel${tab.charAt(0).toUpperCase() + tab.slice(1)}`).style.display = 'block';
}

function previewImage() {
    const url = document.getElementById('prodImageUrl').value.trim();
    if (!url) {
        showNotification('Please enter an image URL first', 'error');
        return;
    }
    try { new URL(url); } catch {
        showNotification('Please enter a valid URL', 'error');
        return;
    }
    showImagePreview(url);
    selectedImage = url;
    showNotification('Image preview loaded!');
}

function showImagePreview(url) {
    const container = document.getElementById('imagePreviewContainer');
    const img = document.getElementById('productImagePreview');
    img.src = '';
    container.style.display = 'block';
    img.onload = function() { container.style.display = 'block'; };
    img.onerror = function() {
        showNotification('Failed to load image. Please check the URL.', 'error');
        container.style.display = 'none';
    };
    img.src = url;
}

function setupUpload() {
    const uploadArea = document.getElementById('uploadArea');
    const fileInput = document.getElementById('imageFileInput');
    uploadArea.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', function() {
        if (this.files.length > 0) handleFile(this.files[0]);
    });
    uploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadArea.classList.add('dragover');
    });
    uploadArea.addEventListener('dragleave', () => {
        uploadArea.classList.remove('dragover');
    });
    uploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadArea.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) handleFile(e.dataTransfer.files[0]);
    });
}

function handleFile(file) {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'];
    if (!allowedTypes.includes(file.type)) {
        showNotification('Please upload an image file (JPEG, PNG, GIF, WEBP, SVG)', 'error');
        return;
    }
    if (file.size > 5 * 1024 * 1024) {
        showNotification('Image too large. Maximum size is 5MB.', 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = function(e) {
        const dataUrl = e.target.result;
        uploadedFile = file;
        uploadedImageData = dataUrl;
        document.getElementById('uploadPreviewImg').src = dataUrl;
        document.getElementById('uploadPreview').style.display = 'block';
        document.getElementById('uploadArea').style.display = 'none';
        document.getElementById('prodImageUrl').value = dataUrl;
        showImagePreview(dataUrl);
        document.getElementById('uploadFileName').textContent = file.name;
        document.getElementById('uploadFileSize').textContent = (file.size / 1024).toFixed(1) + ' KB';
        showNotification(`Uploaded: ${file.name}`);
    };
    reader.readAsDataURL(file);
}

function removeUpload() {
    uploadedFile = null;
    uploadedImageData = null;
    document.getElementById('uploadPreview').style.display = 'none';
    document.getElementById('uploadArea').style.display = 'block';
    document.getElementById('uploadPreviewImg').src = '';
    document.getElementById('imageFileInput').value = '';
    document.getElementById('prodImageUrl').value = '';
    document.getElementById('imagePreviewContainer').style.display = 'none';
    showNotification('Upload removed');
}

// ============================================
// ADD PRODUCT - FIXED
// ============================================
async function handleAddProduct(e) {
    e.preventDefault();
    
    const name = document.getElementById('prodName').value.trim();
    const price = parseFloat(document.getElementById('prodPrice').value);
    const category = document.getElementById('prodCategory').value;
    const color = document.getElementById('prodColor').value.trim();
    const image_url = document.getElementById('prodImageUrl').value.trim();
    
    if (!name) {
        showNotification('Product name is required', 'error');
        return;
    }
    if (!price || price <= 0) {
        showNotification('Valid price is required', 'error');
        return;
    }

    // Auto-add size if staff entered stock into input field but forgot to click '+ Add'
    const pendingStockVal = parseInt(document.getElementById('sizeStock').value, 10);
    if (sizes.length === 0 && !isNaN(pendingStockVal) && pendingStockVal > 0) {
        addSize();
    }

    if (sizes.length === 0) {
        showNotification('At least one size with stock is required', 'error');
        return;
    }

    const calculatedStock = sizes.reduce((sum, s) => sum + (parseInt(s.stock, 10) || 0), 0);

    const productData = {
        name: name,
        description: document.getElementById('prodDesc').value.trim(),
        price: price,
        category: category,
        color: color,
        image_url: image_url,
        stock_quantity: calculatedStock,
        stock: calculatedStock,
        sizes: sizes.map(s => ({
            size: s.size,
            stock: s.stock,
            stock_quantity: s.stock,
            priceAdj: s.priceAdj
        }))
    };

    try {
        const response = await fetch(`${API_URL}/api/products`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(productData)
        });

        const data = await response.json();

        if (response.ok) {
            showNotification('Product added successfully! 🎉');
            sizes = [];
            renderSizes();
            closeModal('addProductModal');
            document.getElementById('addProductForm').reset();
            document.getElementById('uploadPreview').style.display = 'none';
            document.getElementById('uploadArea').style.display = 'block';
            document.getElementById('imagePreviewContainer').style.display = 'none';
            document.getElementById('prodImageUrl').value = '';
            uploadedFile = null;
            uploadedImageData = null;
            loadProducts();
        } else {
            showNotification(data.message || 'Failed to add product', 'error');
        }
    } catch (error) {
        console.error('Error:', error);
        showNotification('Failed to add product', 'error');
    }
}

// ============================================
// EDIT PRODUCT
// ============================================
function editProduct(productId) {
    fetch(`${API_URL}/api/products/${productId}`)
        .then(res => res.json())
        .then(product => {
            if (!product || !product.id) {
                showNotification('Failed to load product details', 'error');
                return;
            }
            document.getElementById('editProdId').value = product.id;
            document.getElementById('editProdName').value = product.name;
            document.getElementById('editProdDesc').value = product.description || '';
            document.getElementById('editProdPrice').value = product.price;
            document.getElementById('editProdCategory').value = product.category || 'Uniform';
            document.getElementById('editProdImage').value = product.image_url || '';

            editSizes = (product.sizes || []).map(s => ({
                id: s.id,
                size: s.size,
                stock: parseInt(s.stock_quantity, 10) || 0,
                priceAdj: parseFloat(s.price_adjustment) || 0
            }));
            renderEditSizes();
            document.getElementById('editSizeStock').value = '';
            document.getElementById('editSizePriceAdj').value = '';
            document.getElementById('editSizeSelect').value = 'M';

            document.getElementById('editProductModal').classList.add('active');
        })
        .catch(() => showNotification('Failed to load product details', 'error'));
}

async function handleEditProduct(e) {
    e.preventDefault();
    const id = document.getElementById('editProdId').value;

    // Auto-add a size if staff typed stock but forgot to click 'Add'
    const pendingStockVal = parseInt(document.getElementById('editSizeStock').value, 10);
    if (editSizes.length === 0 && !isNaN(pendingStockVal) && pendingStockVal > 0) {
        addEditSize();
    }
    if (editSizes.length === 0) {
        showNotification('At least one size with stock is required', 'error');
        return;
    }

    const calculatedStock = editSizes.reduce((sum, s) => sum + (parseInt(s.stock, 10) || 0), 0);
    const product = {
        name: document.getElementById('editProdName').value,
        description: document.getElementById('editProdDesc').value,
        price: parseFloat(document.getElementById('editProdPrice').value),
        category: document.getElementById('editProdCategory').value,
        image_url: document.getElementById('editProdImage').value,
        stock_quantity: calculatedStock,
        stock: calculatedStock,
        sizes: editSizes.map(s => ({
            id: s.id,
            size: s.size,
            stock: s.stock,
            stock_quantity: s.stock,
            priceAdj: s.priceAdj
        }))
    };
    try {
        const response = await fetch(`${API_URL}/api/products/${id}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(product)
        });
        if (response.ok) {
            showNotification('Product updated successfully!');
            closeModal('editProductModal');
            loadProducts();
        } else {
            const data = await response.json();
            showNotification(data.message || 'Failed to update', 'error');
        }
    } catch (error) {
        showNotification('Failed to update product', 'error');
    }
}

// ============================================
// DELETE PRODUCT
// ============================================
async function deleteProduct(productId) {
    if (!confirm('Delete this product? This action cannot be undone.')) return;
    try {
        const response = await fetch(`${API_URL}/api/products/${productId}`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (response.ok) {
            showNotification('Product deleted successfully!');
            loadProducts();
        } else {
            const data = await response.json();
            showNotification(data.message || 'Failed to delete', 'error');
        }
    } catch (error) {
        showNotification('Failed to delete product', 'error');
    }
}

// ============================================
// NOTIFICATION
// ============================================
let notificationTimeout = null;

function showNotification(message, type = 'success') {
    const notification = document.getElementById('notification');
    const messageEl = document.getElementById('notificationMessage');
    if (notificationTimeout) {
        clearTimeout(notificationTimeout);
        notification.classList.remove('show');
    }
    messageEl.textContent = message;
    notification.className = 'notification';
    if (type === 'error') notification.classList.add('error');
    notification.classList.add('show');
    notificationTimeout = setTimeout(() => {
        notification.classList.remove('show');
    }, 3000);
}

// ============================================
// UTILITY
// ============================================
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ============================================
// EXPOSE FUNCTIONS TO GLOBAL
// ============================================
window.showAddProductModal = showAddProductModal;
window.closeModal = closeModal;
window.addSize = addSize;
window.removeSize = removeSize;
window.addEditSize = addEditSize;
window.removeEditSize = removeEditSize;
window.updateEditSize = updateEditSize;
window.deleteProduct = deleteProduct;
window.logout = logout;
window.switchImageTab = switchImageTab;
window.previewImage = previewImage;
window.loadProducts = loadProducts;
window.editProduct = editProduct;
window.showNotification = showNotification;