const API_URL = window.location.origin;
let token = null;
let currentUser = null;

document.addEventListener('DOMContentLoaded', function () {
    token = localStorage.getItem('token');
    currentUser = JSON.parse(localStorage.getItem('user') || 'null');

    if (!token || !currentUser || !['staff', 'manager'].includes(currentUser.role)) {
        window.location.href = '/';
        return;
    }

    loadConfig();
    setupDragDrop();
});

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/';
}

let notificationTimeout = null;

function showNotification(message, type) {
    const el = document.getElementById('notification');
    const msg = document.getElementById('notificationMessage');
    if (!el || !msg) { alert(message); return; }
    if (notificationTimeout) clearTimeout(notificationTimeout);
    msg.textContent = message;
    el.className = 'notification';
    if (type === 'error') el.classList.add('error');
    el.classList.add('show');
    notificationTimeout = setTimeout(() => el.classList.remove('show'), 3000);
}

// ===== LOAD CONFIG =====
async function loadConfig() {
    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/config`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!resp.ok) throw new Error('Failed to load config');
        const config = await resp.json();
        renderHeroBanners(config.hero || []);
        updateCounts(config);
    } catch (e) {
        showNotification('Failed to load banner config', 'error');
    }
}

function updateCounts(config) {
    const hero = config.hero || [];
    const heroEl = document.getElementById('heroCount');
    const totalEl = document.getElementById('totalBannerCount');
    if (heroEl) heroEl.textContent = hero.length;
    if (totalEl) totalEl.textContent = hero.length + ' total';
}

// ===== RENDER BANNER GRIDS =====
function bannerCardHtml(url, sectionClass) {
    const isExternal = url.startsWith('http');
    return `<div class="banner-card ${sectionClass}">
        <img class="banner-card-img" src="${url}" alt="Banner" loading="lazy" onerror="this.parentElement.style.display='none'">
        <div class="banner-card-body">
            <span class="banner-card-url"><i class="fas fa-link"></i>${url.substring(0, 42)}${url.length > 42 ? '...' : ''}</span>
            <button class="btn-banner-remove" title="Remove" onclick="removeBanner(this, '${sectionClass}', '${url.replace(/'/g, "\\'")}')"><i class="fas fa-times"></i></button>
        </div>
    </div>`;
}

function renderHeroBanners(images) {
    const grid = document.getElementById('heroGrid');
    const empty = document.getElementById('heroEmpty');
    if (!grid) return;
    if (images.length === 0) {
        grid.innerHTML = '';
        if (empty) empty.style.display = 'block';
        return;
    }
    grid.innerHTML = images.map(u => bannerCardHtml(u, 'hero')).join('');
    if (empty) empty.style.display = 'none';
}

// ===== FILE SELECTION =====
function handleFileSelect(input, section) {
    const file = input.files[0];
    if (!file) return;
    const info = document.getElementById(section + 'FileInfo');
    if (info) {
        info.textContent = file.name + ' (' + (file.size / 1024 / 1024).toFixed(1) + ' MB)';
        info.style.display = 'block';
    }
    uploadFile(section, file, input);
}

function handleCategoryFileSelect(input, category) {
    const file = input.files[0];
    if (!file) return;
    const info = document.getElementById(`cat${category}FileInfo`);
    if (info) {
        info.textContent = file.name + ' (' + (file.size / 1024 / 1024).toFixed(1) + ' MB)';
        info.style.display = 'block';
    }
    uploadCategoryFile(category, file, input);
}

// ===== UPLOAD FILE =====
async function uploadFile(section, file, input) {
    const formData = new FormData();
    formData.append('image', file);

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/${section}/upload`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification(`Hero banner uploaded`);
            renderHeroBanners(data.config.hero);
            updateCounts(data.config);
        } else {
            showNotification(data.message || 'Upload failed', 'error');
        }
    } catch (e) {
        showNotification('Upload failed', 'error');
    }
    if (input) input.value = '';
    const info = document.getElementById(section + 'FileInfo');
    if (info) { info.style.display = 'none'; info.textContent = ''; }
}

async function uploadCategoryFile(category, file, input) {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('category', category);

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/category/upload`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification(`Banner added to ${category}`);
            updateCounts(data.config);
        } else {
            showNotification(data.message || 'Upload failed', 'error');
        }
    } catch (e) {
        showNotification('Upload failed', 'error');
    }
    if (input) input.value = '';
    const info = document.getElementById(`cat${category}FileInfo`);
    if (info) { info.style.display = 'none'; info.textContent = ''; }
}

// ===== ADD URL =====
async function addUrlBanner(section) {
    const input = document.getElementById(section + 'UrlInput');
    const url = input.value.trim();
    if (!url) { showNotification('Please enter a URL', 'error'); return; }

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/${section}/url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ url })
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification('Banner URL added');
            renderHeroBanners(data.config.hero);
            updateCounts(data.config);
            input.value = '';
            const preview = document.getElementById(section + 'UrlPreview');
            if (preview) preview.style.display = 'none';
        } else {
            showNotification(data.message || 'Failed to add URL', 'error');
        }
    } catch (e) {
        showNotification('Failed to add URL', 'error');
    }
}

async function addCategoryUrl(category) {
    const input = document.getElementById(`cat${category}Url`);
    const url = input.value.trim();
    if (!url) { showNotification('Please enter a URL', 'error'); return; }

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/category/url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ url, category })
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification(`Banner added to ${category}`);
            updateCounts(data.config);
            input.value = '';
        } else {
            showNotification(data.message || 'Failed to add URL', 'error');
        }
    } catch (e) {
        showNotification('Failed to add URL', 'error');
    }
}

// ===== REMOVE BANNER =====
async function removeBanner(btn, sectionClass, url) {
    if (!confirm('Remove this banner image?')) return;
    btn.disabled = true;

    try {
        const resp = await fetch(`${API_URL}/api/upload/banners/${sectionClass}/remove`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
            body: JSON.stringify({ url })
        });
        const data = await resp.json();
        if (resp.ok) {
            showNotification('Banner removed');
            renderHeroBanners(data.config.hero);
            updateCounts(data.config);
        } else {
            showNotification('Failed to remove', 'error');
        }
    } catch (e) {
        showNotification('Failed to remove', 'error');
    }
}

// ===== DRAG & DROP SUPPORT =====
function setupDragDrop() {
    document.querySelectorAll('.upload-zone, .upload-zone-sm').forEach(zone => {
        zone.addEventListener('dragover', e => {
            e.preventDefault();
            zone.style.borderColor = 'var(--red)';
            zone.style.background = 'var(--red-soft)';
        });
        zone.addEventListener('dragleave', () => {
            zone.style.borderColor = '';
            zone.style.background = '';
        });
        zone.addEventListener('drop', e => {
            e.preventDefault();
            zone.style.borderColor = '';
            zone.style.background = '';
            const files = e.dataTransfer.files;
            if (files.length === 0) return;
            const input = zone.querySelector('.upload-input');
            if (input) {
                input.files = files;
                input.dispatchEvent(new Event('change'));
            }
        });
    });

    // URL input preview
    document.querySelectorAll('input[type="url"]').forEach(inp => {
        inp.addEventListener('input', function () {
            const previewId = this.id.replace('UrlInput', 'UrlPreview').replace('Url', 'UrlPreview');
            const preview = document.getElementById(previewId);
            if (!preview) return;
            const url = this.value.trim();
            if (url && (url.startsWith('http://') || url.startsWith('https://'))) {
                const img = preview.querySelector('img');
                if (img) { img.src = url; preview.style.display = 'block'; }
            } else {
                preview.style.display = 'none';
            }
        });
    });
}

// Expose globals
window.logout = logout;
window.handleFileSelect = handleFileSelect;
window.handleCategoryFileSelect = handleCategoryFileSelect;
window.addUrlBanner = addUrlBanner;
window.addCategoryUrl = addCategoryUrl;
window.removeBanner = removeBanner;
window.showNotification = showNotification;
