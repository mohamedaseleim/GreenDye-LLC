import apiClient from './apiClient';

const extract = response => response.data;

export const listPublicConsultationServices = () =>
  apiClient.get('/consulting/services').then(extract);

export const listAdminConsultationServices = params =>
  apiClient
    .get('/consulting/admin/services', { params })
    .then(extract);

export const getAdminConsultationService = id =>
  apiClient
    .get(`/consulting/admin/services/${id}`)
    .then(extract);

export const createConsultationService = data =>
  apiClient
    .post('/consulting/admin/services', data)
    .then(extract);

export const updateConsultationService = (id, data) =>
  apiClient
    .put(`/consulting/admin/services/${id}`, data)
    .then(extract);

export const deleteConsultationService = id =>
  apiClient
    .delete(`/consulting/admin/services/${id}`)
    .then(extract);

const consultationService = {
  listPublicConsultationServices,
  listAdminConsultationServices,
  getAdminConsultationService,
  createConsultationService,
  updateConsultationService,
  deleteConsultationService
};

export default consultationService;
