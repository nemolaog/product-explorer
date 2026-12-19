/* global db */
// This script runs only while initializing a new MongoDB volume.
const uri = new URL(
  require('node:fs').readFileSync('/run/secrets/mongo_url', 'utf8').trim(),
);
if (
  uri.username !== 'explorer_api' ||
  !uri.password ||
  uri.pathname !== '/explorer' ||
  uri.hostname !== 'mongo'
)
  throw Error('Invalid application database configuration');
db.getSiblingDB('explorer').createUser({
  user: uri.username,
  pwd: decodeURIComponent(uri.password),
  roles: [{ role: 'readWrite', db: 'explorer' }],
});
