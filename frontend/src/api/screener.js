import client from './client';

export const screenStocks   = (filters) => client.get('/api/screener', { params: filters }).then(r => r.data);
export const screenEtfs     = (filters) => client.get('/api/screener/etf', { params: filters }).then(r => r.data);
export const getEtfTaxonomy = () => client.get('/api/screener/etf-taxonomy').then(r => r.data);
