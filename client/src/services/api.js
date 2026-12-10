
const API_URL = 'https://dealdesk-backend-4bdy.onrender.com' || 'http://localhost:4000';

export function setAuthToken(token) {
    if (token) {
        localStorage.setItem('dealdesk_token', token);
    } else {
        localStorage.removeItem('dealdesk_token');
    }
}

export function getAuthToken() {
    return localStorage.getItem('dealdesk_token');
}

export async function apiRequest(path, options = {}) {
    const token = getAuthToken();

    const headers = {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers
    };

    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            data.error || data.message || `Request failed (${response.status})`
        );
    }

    return data;
}

export function setAuthUser(user) {
    if (user) {
        localStorage.setItem('dealdesk_user', JSON.stringify(user));
    } else {
        localStorage.removeItem('dealdesk_user');
    }
}

export function getAuthUser() {
    const savedUser = localStorage.getItem('dealdesk_user');

    if (!savedUser) return null;

    try {
        return JSON.parse(savedUser);
    } catch {
        return null;
    }
}

export { API_URL };
