import client from './client';

export const getWatchlist         = () => client.get('/api/portfolio/watchlist').then(r => r.data);
export const addToWatchlist       = (data) => client.post('/api/portfolio/watchlist', data).then(r => r.data);
export const removeFromWatchlist  = (id) => client.delete(`/api/portfolio/watchlist/${id}`).then(r => r.data);

export const getWatchlistGroups   = () => client.get('/api/portfolio/watchlist/groups').then(r => r.data);
export const createWatchlistGroup = (name) =>
  client.post('/api/portfolio/watchlist/groups', { name }).then(r => r.data);
export const deleteWatchlistGroup = (id) =>
  client.delete(`/api/portfolio/watchlist/groups/${id}`).then(r => r.data);
export const getGroupItems        = (groupId) =>
  client.get(`/api/portfolio/watchlist/groups/${groupId}/items`).then(r => r.data);
export const addItemToGroup       = (groupId, data) =>
  client.post(`/api/portfolio/watchlist/groups/${groupId}/items`, data).then(r => r.data);
export const removeItemFromGroup  = (groupId, itemId) =>
  client.delete(`/api/portfolio/watchlist/groups/${groupId}/items/${itemId}`).then(r => r.data);

export const getPeaList      = () => client.get('/api/pea/list').then(r => r.data);
export const checkPeaTicker  = (ticker, country, assetType) =>
  client.get(`/api/pea/check/${ticker}`, { params: { country, asset_type: assetType } }).then(r => r.data);
export const addToPeaList    = (data) => client.post('/api/pea/list', data).then(r => r.data);
