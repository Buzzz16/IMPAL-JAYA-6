/**
 * ============================================================================
 * FRONTEND API CLIENT KHUSUS FITUR ADMIN (/api/admin/*)
 * File: src/features/admin/adminApi.js
 * ============================================================================
 */

import { apiRequest } from '../../services/apiClient';

function toQueryString(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      qs.set(key, String(val).trim());
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

// 1. Dashboard Overview
export function fetchAdminDashboard() {
  return apiRequest('/admin/dashboard');
}

// 2. UC-12 / FR-12: Monitoring & Data AQI
export function fetchAdminAqiList(params = {}) {
  return apiRequest(`/admin/aqi${toQueryString(params)}`);
}

export function fetchAdminLiveAqi(lokasi = 'Samarinda', { refresh = false } = {}) {
  return apiRequest(
    `/admin/aqi/live${toQueryString({ lokasi, refresh: refresh ? 'true' : '' })}`
  );
}

export function fetchAdminAqiDetail(id) {
  return apiRequest(`/admin/aqi/${encodeURIComponent(id)}`);
}

export function createAdminAqi(payload) {
  return apiRequest('/admin/aqi', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminAqi(id, payload) {
  return apiRequest(`/admin/aqi/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminAqi(id) {
  return apiRequest(`/admin/aqi/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// 3. UC-13 / FR-13: Kelola Rekomendasi Kesehatan
export function fetchAdminRekomendasi(search = '') {
  return apiRequest(`/admin/rekomendasi${toQueryString({ search })}`);
}

export function fetchAdminRekomendasiDetail(id) {
  return apiRequest(`/admin/rekomendasi/${encodeURIComponent(id)}`);
}

export function createAdminRekomendasi(payload) {
  return apiRequest('/admin/rekomendasi', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminRekomendasi(id, payload) {
  return apiRequest(`/admin/rekomendasi/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteAdminRekomendasi(id) {
  return apiRequest(`/admin/rekomendasi/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// 4. UC-14 / FR-14 Bagian 1: Moderasi Postingan Komunitas
export function fetchAdminPosts(params = {}) {
  return apiRequest(`/admin/komunitas/posts${toQueryString(params)}`);
}

export function fetchAdminPostDetail(id) {
  return apiRequest(`/admin/komunitas/posts/${encodeURIComponent(id)}`);
}

export function moderateAdminPost(id, payload) {
  return apiRequest(`/admin/komunitas/posts/${encodeURIComponent(id)}/moderasi`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// 5. UC-14 / FR-14 Bagian 2: Verifikasi Laporan Polusi
export function fetchAdminLaporan(params = {}) {
  return apiRequest(`/admin/laporan${toQueryString(params)}`);
}

export function fetchAdminLaporanDetail(id) {
  return apiRequest(`/admin/laporan/${encodeURIComponent(id)}`);
}

export function verifyAdminLaporan(id, payload) {
  return apiRequest(`/admin/laporan/${encodeURIComponent(id)}/verifikasi`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// 6. UC-15 / FR-15: Kelola & Publikasi Konten Edukasi
export function fetchAdminEdukasi(params = {}) {
  return apiRequest(`/admin/edukasi${toQueryString(params)}`);
}

export function fetchAdminEdukasiDetail(id) {
  return apiRequest(`/admin/edukasi/${encodeURIComponent(id)}`);
}

export function createAdminEdukasi(payload) {
  return apiRequest('/admin/edukasi', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateAdminEdukasi(id, payload) {
  return apiRequest(`/admin/edukasi/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function changeAdminEdukasiStatus(id, status_publikasi) {
  return apiRequest(`/admin/edukasi/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status_publikasi }),
  });
}

export function deleteAdminEdukasi(id) {
  return apiRequest(`/admin/edukasi/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// 7. Profil Admin & Audit Log
export function fetchAdminProfil() {
  return apiRequest('/admin/profil');
}

export function updateAdminProfil(payload) {
  return apiRequest('/admin/profil', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchAdminAuditLogs(params = {}) {
  return apiRequest(`/admin/audit-logs${toQueryString(params)}`);
}

